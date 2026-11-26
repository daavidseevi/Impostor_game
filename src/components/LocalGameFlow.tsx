import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  Users,
  Eye,
} from 'lucide-react';
import type {
  FactItem,
  GamePhase,
  PlayerCardSecret,
  RevealedPlayerResult,
  RoomSettings,
} from '../types/game.ts';
import { CATEGORY_META, MAX_PLAYERS, MIN_PLAYERS } from '../types/game.ts';
import { getFactsPool } from '../data/factsVault.ts';
import { dealRoundCards, secureRandomInt } from '../utils/gameLogic.ts';
import { playCardFlip, playPassNext, playRevealChord } from '../utils/soundFx.ts';
import { FlipCard } from './FlipCard.tsx';
import { RoomSettingsPanel } from './RoomSettingsPanel.tsx';

interface LocalPlayer {
  id: string;
  name: string;
}

interface LocalGameFlowProps {
  muted: boolean;
}

const DEFAULT_SETTINGS: RoomSettings = {
  categories: ['historia', 'humor_negro', 'humor', 'curiosidades'],
  impostorMode: 'random',
  fixedImpostorCount: 1,
  includeZeroImpostors: true,
  includeAllImpostors: true,
  factMode: 'individual',
  discussionMinutes: 3,
  useWikiArchive: false,
  shortOnly: true,
};

const SAMPLE_NAMES = ['Lucía', 'Marcos', 'Elena', 'Hugo', 'Sofía'];
const LOCAL_PLAYERS_KEY = 'el_impostor_local_players_v1';
const LOCAL_SETTINGS_KEY = 'el_impostor_local_settings_v1';

const DEFAULT_PLAYERS: LocalPlayer[] = [
  { id: 'loc-1', name: 'Jugador 1' },
  { id: 'loc-2', name: 'Jugador 2' },
  { id: 'loc-3', name: 'Jugador 3' },
  { id: 'loc-4', name: 'Jugador 4' },
];

function loadSavedPlayers(): LocalPlayer[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_PLAYERS_KEY);
    if (!raw) return DEFAULT_PLAYERS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_PLAYERS;
    const clean = parsed
      .filter(
        (p): p is LocalPlayer =>
          p &&
          typeof p.id === 'string' &&
          typeof p.name === 'string' &&
          p.name.trim().length > 0
      )
      .slice(0, MAX_PLAYERS)
      .map((p) => ({ id: p.id, name: p.name.slice(0, 22) }));
    return clean.length >= MIN_PLAYERS ? clean : DEFAULT_PLAYERS;
  } catch {
    return DEFAULT_PLAYERS;
  }
}

function loadSavedSettings(playerCount: number): RoomSettings {
  try {
    const raw = window.localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<RoomSettings>;
    const validCats = ['historia', 'humor_negro', 'humor', 'curiosidades'] as const;
    const categories = Array.isArray(parsed.categories)
      ? parsed.categories.filter((c): c is (typeof validCats)[number] =>
          (validCats as readonly string[]).includes(c)
        )
      : DEFAULT_SETTINGS.categories;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      categories: categories.length > 0 ? categories : DEFAULT_SETTINGS.categories,
      impostorMode:
        parsed.impostorMode === 'fixed' || parsed.impostorMode === 'random'
          ? parsed.impostorMode
          : DEFAULT_SETTINGS.impostorMode,
      fixedImpostorCount:
        typeof parsed.fixedImpostorCount === 'number'
          ? Math.max(0, Math.min(playerCount, Math.floor(parsed.fixedImpostorCount)))
          : Math.min(playerCount, DEFAULT_SETTINGS.fixedImpostorCount),
      factMode:
        parsed.factMode === 'individual' || parsed.factMode === 'shared'
          ? parsed.factMode
          : DEFAULT_SETTINGS.factMode,
      discussionMinutes:
        typeof parsed.discussionMinutes === 'number'
          ? Math.max(0, Math.min(15, Math.floor(parsed.discussionMinutes)))
          : DEFAULT_SETTINGS.discussionMinutes,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function LocalGameFlow({ muted }: LocalGameFlowProps) {
  const [phase, setPhase] = useState<GamePhase>('LOBBY');
  const [players, setPlayers] = useState<LocalPlayer[]>(() => loadSavedPlayers());
  const [newName, setNewName] = useState('');
  const [settings, setSettings] = useState<RoomSettings>(() =>
    loadSavedSettings(loadSavedPlayers().length)
  );
  const [roundNumber, setRoundNumber] = useState(0);

  // Active round state
  const seenFactIdsRef = useRef<Set<string>>(new Set());
  const [cardsByPlayer, setCardsByPlayer] = useState<
    Record<string, PlayerCardSecret>
  >({});
  const [revealIndex, setRevealIndex] = useState(0);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [hasPeekedCurrent, setHasPeekedCurrent] = useState(false);
  const [isAdvancingCard, setIsAdvancingCard] = useState(false);
  const [starterName, setStarterName] = useState('');
  const [roundCategorySummary, setRoundCategorySummary] = useState('');
  const [isDealing, setIsDealing] = useState(false);

  // Discussion timer
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  // Results
  const [results, setResults] = useState<{
    impostorCount: number;
    impostorNames: string[];
    players: RevealedPlayerResult[];
    outcomeLabel: string;
  } | null>(null);

  useEffect(() => {
    if (phase !== 'DISCUSSION' || !timerRunning || secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, timerRunning, secondsLeft]);

  useEffect(() => {
    try {
      const valid = players.filter((p) => p.name.trim().length > 0);
      if (valid.length >= MIN_PLAYERS) {
        window.localStorage.setItem(LOCAL_PLAYERS_KEY, JSON.stringify(valid));
      }
    } catch {
      // ignore storage errors
    }
  }, [players]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  const handleAddPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (players.length >= MAX_PLAYERS) return;
    const trimmed = newName.trim().replace(/\s+/g, ' ').slice(0, 22);
    if (!trimmed) return;
    setPlayers((prev) => [
      ...prev,
      { id: `loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: trimmed },
    ]);
    setNewName('');
  };

  const handleRemovePlayer = (id: string) => {
    if (players.length <= MIN_PLAYERS) return;
    setPlayers((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (settings.fixedImpostorCount > next.length) {
        setSettings((s) => ({ ...s, fixedImpostorCount: next.length }));
      }
      return next;
    });
  };

  const handleLoadSampleGroup = () => {
    setPlayers(
      SAMPLE_NAMES.map((name, i) => ({ id: `sample-${i + 1}`, name }))
    );
  };

  const handleStartRound = async () => {
    if (players.length < MIN_PLAYERS || isDealing) return;
    setIsDealing(true);

    let extraFacts: FactItem[] = [];
    if (settings.useWikiArchive) {
      try {
        const res = await fetch('/api/archive/wiki-facts');
        if (res.ok) {
          const data = (await res.json()) as { facts?: FactItem[] };
          if (Array.isArray(data.facts)) extraFacts = data.facts;
        }
      } catch {
        // Fallback smoothly to local curated vault
      }
    }

    const pool = getFactsPool(
      settings.categories,
      extraFacts,
      settings.shortOnly
    );
    const dealt = dealRoundCards(
      players.map((p) => p.id),
      settings,
      pool,
      seenFactIdsRef.current
    );

    for (const fid of dealt.usedFactIds) {
      seenFactIdsRef.current.add(fid);
    }
    if (seenFactIdsRef.current.size > pool.length - players.length) {
      seenFactIdsRef.current.clear();
    }

    setCardsByPlayer(dealt.cardsByPlayerId);
    setRoundCategorySummary(dealt.roundCategoryLabel);
    setStarterName(players[secureRandomInt(players.length)].name);
    setRoundNumber((r) => r + 1);
    setRevealIndex(0);
    setIsCardFlipped(false);
    setHasPeekedCurrent(false);
    setIsAdvancingCard(false);
    setResults(null);
    setPhase('REVEAL');
    setIsDealing(false);
    playPassNext(muted);
  };

  const handleFlipChange = (flipped: boolean) => {
    if (isAdvancingCard) return;
    playCardFlip(muted);
    setIsCardFlipped(flipped);
    if (flipped) {
      setHasPeekedCurrent(true);
    }
  };

  const handlePassToNext = () => {
    if (isAdvancingCard || !hasPeekedCurrent) return;
    playPassNext(muted);

    const advance = () => {
      if (revealIndex + 1 < players.length) {
        setRevealIndex((i) => i + 1);
        setHasPeekedCurrent(false);
        setIsAdvancingCard(false);
      } else {
        setSecondsLeft(settings.discussionMinutes * 60);
        setTimerRunning(settings.discussionMinutes > 0);
        setPhase('DISCUSSION');
        setIsAdvancingCard(false);
      }
    };

    if (isCardFlipped) {
      // Flip back face-down first so next player never glimpses previous card
      setIsAdvancingCard(true);
      setIsCardFlipped(false);
      window.setTimeout(advance, 340);
    } else {
      advance();
    }
  };

  const finalizeResults = () => {
    const impostorPlayers = players.filter(
      (p) => cardsByPlayer[p.id]?.role === 'impostor'
    );

    const outcomeLabel =
      impostorPlayers.length === 0
        ? 'Ronda sin impostores: todos tenían datos reales'
        : impostorPlayers.length === players.length
          ? 'Todos eran impostores en esta ronda'
          : `Identidad revelada (${impostorPlayers.length} ${impostorPlayers.length === 1 ? 'impostor' : 'impostores'})`;

    const revealed: RevealedPlayerResult[] = players.map((p) => ({
      id: p.id,
      name: p.name,
      role: cardsByPlayer[p.id]?.role ?? 'innocent',
      fact: cardsByPlayer[p.id]?.fact ?? null,
      votesReceived: 0,
      votedForId: null,
    }));

    setResults({
      impostorCount: impostorPlayers.length,
      impostorNames: impostorPlayers.map((p) => p.name),
      players: revealed,
      outcomeLabel,
    });
    setPhase('RESULTS');
    playRevealChord(muted, impostorPlayers.length > 0);
  };

  const formatClock = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // --- RENDER BY PHASE ---

  if (phase === 'LOBBY') {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <p className="text-xs font-medium text-[#D4AF37]">
              Partida en el mismo dispositivo
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold text-[#F7F3E8] text-balance">
              Configura la mesa local
            </h1>
          </div>
          <div className="text-xs text-[#9C968A]">
            <span className="font-mono-tabular text-sm font-semibold text-[#F7F3E8]">
              {players.length} / {MAX_PLAYERS}
            </span>{' '}
            jugadores en mesa
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left: Players Roster */}
          <div className="space-y-6 rounded-2xl border border-white/10 bg-[#14161B] p-6 lg:col-span-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Users className="h-5 w-5 text-[#D4AF37]" />
                <h2 className="font-display text-xl font-semibold text-[#F7F3E8]">
                  Jugadores
                </h2>
              </div>
              <button
                type="button"
                onClick={handleLoadSampleGroup}
                className="text-xs font-medium text-[#D4AF37] hover:underline cursor-pointer whitespace-nowrap"
              >
                Cargar grupo de ejemplo
              </button>
            </div>

            <form onSubmit={handleAddPlayer} className="flex gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={22}
                disabled={players.length >= MAX_PLAYERS}
                placeholder={
                  players.length >= MAX_PLAYERS
                    ? 'Máximo de 10 jugadores alcanzado'
                    : 'Nombre del jugador...'
                }
                className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#0C0D10] px-3.5 py-2.5 text-sm text-[#F7F3E8] placeholder:text-[#746E63] focus:border-[#D4AF37]/60 focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={players.length >= MAX_PLAYERS || !newName.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#111216] transition-colors hover:bg-[#E2BF4C] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                <span>Añadir</span>
              </button>
            </form>

            <ul className="divide-y divide-white/8 rounded-xl border border-white/10 bg-[#0E1014]">
              {players.map((p, idx) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-tabular text-xs text-[#8E887C] w-5">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <input
                      type="text"
                      value={p.name}
                      maxLength={22}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPlayers((prev) =>
                          prev.map((item) =>
                            item.id === p.id ? { ...item, name: val } : item
                          )
                        );
                      }}
                      aria-label={`Editar nombre de ${p.name}`}
                      className="min-w-0 flex-1 bg-transparent text-sm font-medium text-[#F7F3E8] focus:outline-none focus:underline focus:decoration-[#D4AF37]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={players.length <= MIN_PLAYERS}
                    onClick={() => handleRemovePlayer(p.id)}
                    aria-label={`Eliminar a ${p.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8E887C] transition-colors hover:bg-white/10 hover:text-[#E56B6B] disabled:opacity-25 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>

            <p className="text-xs text-[#8E887C]">
              Consejo: toca cualquier nombre en la lista para editarlo rápido.
              Mínimo {MIN_PLAYERS}, máximo {MAX_PLAYERS} personas.
            </p>

            <button
              type="button"
              onClick={handleStartRound}
              disabled={isDealing || players.some((p) => !p.name.trim())}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3.5 text-base font-bold text-[#111216] shadow-lg transition-colors hover:bg-[#E2BF4C] disabled:opacity-50 cursor-pointer"
            >
              <span>
                {isDealing ? 'Preparando baraja...' : 'Repartir cartas'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* Right: Rules */}
          <div className="lg:col-span-7">
            <RoomSettingsPanel
              settings={settings}
              playerCount={players.length}
              onChange={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
            />
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'REVEAL') {
    const currentPlayer = players[revealIndex];
    const currentCard = cardsByPlayer[currentPlayer.id];
    const nextPlayer = players[revealIndex + 1] ?? null;

    return (
      <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-8 sm:px-6">
        {/* Player turn spotlight */}
        <div className="mb-6 w-full text-center">
          <p className="font-mono-tabular text-xs font-medium text-[#D4AF37]">
            Ronda {roundNumber} · Jugador {revealIndex + 1} de {players.length}
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-bold text-[#F7F3E8] sm:text-4xl text-balance">
            Turno de {currentPlayer.name}
          </h1>
          <p className="mt-1.5 text-sm text-[#A8A296]">
            {isCardFlipped
              ? 'Lee tu carta en secreto y memoriza tu dato o papel.'
              : 'Asegúrate de que nadie más mire la pantalla antes de voltear.'}
          </p>
        </div>

        {/* Center 3D Flip Card */}
        {currentCard && (
          <FlipCard
            playerName={currentPlayer.name}
            card={currentCard}
            isFlipped={isCardFlipped}
            onFlipChange={handleFlipChange}
          />
        )}

        {/* Bottom Pass-to-Next Action */}
        <div className="mt-7 w-full max-w-[380px] space-y-3">
          {!hasPeekedCurrent ? (
            <button
              type="button"
              onClick={() => handleFlipChange(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-6 py-3.5 text-sm font-semibold text-[#F3E5AB] transition-colors hover:bg-[#D4AF37]/25 cursor-pointer"
            >
              <Eye className="h-4 w-4 text-[#D4AF37]" />
              <span>Voltear carta de {currentPlayer.name}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isAdvancingCard}
              onClick={handlePassToNext}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-4 text-sm font-bold text-[#111216] shadow-lg transition-colors hover:bg-[#E2BF4C] disabled:opacity-60 cursor-pointer"
            >
              <span>
                {nextPlayer
                  ? `Ocultar y pasar a ${nextPlayer.name}`
                  : 'Ocultar carta y terminar reparto'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setPhase('LOBBY')}
            className="w-full py-2 text-center text-xs text-[#8E887C] hover:text-[#D5CFC2] cursor-pointer"
          >
            Cancelar ronda y volver a la sala
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'DISCUSSION') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-white/10 bg-[#14161B] p-6 sm:p-8 text-center shadow-2xl">
          <p className="text-xs font-medium text-[#D4AF37]">
            Ronda {roundNumber} · Cartas repartidas · {roundCategorySummary}
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#F7F3E8] text-balance">
            ¡Todos tienen su carta!
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#C4BDB0]">
            Cada participante dice su dato en voz alta. Haced preguntas para
            comprobar si alguien duda, improvisa o se lo está inventando.
          </p>

          <div className="mt-6 rounded-xl border border-[#D4AF37]/30 bg-[#0C0D10] p-4">
            <span className="text-xs text-[#9C968A]">Empieza hablando</span>
            <p className="mt-1 font-display text-2xl font-bold text-[#F7F3E8]">
              {starterName}
            </p>
          </div>

          {settings.discussionMinutes > 0 && (
            <div className="mt-6 flex flex-col items-center gap-3">
              <div className="flex items-center gap-2.5 text-3xl font-semibold text-[#F7F3E8] font-mono-tabular">
                <Clock className="h-6 w-6 text-[#D4AF37]" />
                <span>{formatClock(secondsLeft)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTimerRunning((r) => !r)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-[#E8E2D5] hover:bg-white/10 cursor-pointer"
                >
                  {timerRunning ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>Pausar</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>Reanudar</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSecondsLeft(settings.discussionMinutes * 60);
                    setTimerRunning(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-[#E8E2D5] hover:bg-white/10 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reiniciar</span>
                </button>
              </div>
            </div>
          )}

          <div className="mt-8">
            <button
              type="button"
              onClick={finalizeResults}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-4 text-base font-bold text-[#111216] shadow-lg transition-colors hover:bg-[#E2BF4C] cursor-pointer"
            >
              <Eye className="h-5 w-5" />
              <span>Revelar impostores</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // RESULTS
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="rounded-2xl border border-[#D4AF37]/35 bg-[#14161B] p-6 sm:p-8 text-center">
        <p className="text-xs font-medium text-[#D4AF37]">
          Ronda {roundNumber} finalizada
        </p>
        <h1 className="mt-1.5 font-display text-3xl font-bold text-[#F7F3E8] text-balance">
          {results?.outcomeLabel}
        </h1>

        {results && results.impostorCount === 0 ? (
          <div className="mx-auto mt-5 max-w-md rounded-xl border border-[#2D9D78]/45 bg-[#0F241D] px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#62D3AA]">
              0 impostores
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#F7F3E8]">
              ¡Nadie era impostor!
            </p>
            <p className="mt-1 text-xs text-[#BCECD9]">
              Todos recibieron datos reales en esta ronda.
            </p>
          </div>
        ) : (
          <div className="mx-auto mt-5 max-w-lg rounded-xl border border-[#C93B3B]/45 bg-[#1B0E11] px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#E56B6B]">
              {results?.impostorCount === 1
                ? 'El impostor era'
                : `Los ${results?.impostorCount ?? 0} impostores eran`}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2.5">
              {results?.impostorNames.map((name) => (
                <span
                  key={name}
                  className="rounded-lg border border-[#C93B3B]/40 bg-[#2A1216] px-4 py-1.5 font-display text-2xl font-bold text-[#F7F3E8]"
                >
                  {name}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {results?.players.map((p) => {
          const isImp = p.role === 'impostor';
          return (
            <div
              key={p.id}
              className={`rounded-2xl border p-5 ${
                isImp
                  ? 'border-[#C93B3B]/45 bg-[#1B0E11]'
                  : 'border-white/10 bg-[#14161B]'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-[#F7F3E8]">
                  {p.name}
                </h2>
                <span
                  className={`text-xs font-semibold ${
                    isImp ? 'text-[#E56B6B]' : 'text-[#46B88D]'
                  }`}
                >
                  {isImp ? 'Impostor (mintió)' : 'Inocente (dato real)'}
                </span>
              </div>

              {isImp ? (
                <p className="mt-3 text-sm leading-relaxed text-[#D8B8B8]">
                  No recibió ningún dato real; tuvo que improvisar una historia
                  creíble.
                </p>
              ) : (
                <div className="mt-3 space-y-1.5">
                  <p className="text-xs font-medium text-[#D4AF37]">
                    {p.fact ? CATEGORY_META[p.fact.category].label : 'Dato'} ·{' '}
                    {p.fact?.context}
                  </p>
                  <p className="text-sm leading-relaxed text-[#EDE7DA]">
                    “{p.fact?.text}”
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleStartRound}
          className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3.5 text-sm font-bold text-[#111216] hover:bg-[#E2BF4C] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Jugar otra ronda</span>
        </button>
        <button
          type="button"
          onClick={() => setPhase('LOBBY')}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-semibold text-[#F7F3E8] hover:bg-white/10 cursor-pointer"
        >
          <span>Editar jugadores y reglas</span>
        </button>
      </div>
    </div>
  );
}
