import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Eye,
  LogOut,
  Plus,
  SkipForward,
  Skull,
  Trash2,
  Users,
  Vote,
} from 'lucide-react';
import type { OnlineRoomSnapshot, RoomSettings } from '../types/game.ts';
import { CATEGORY_META, MAX_PLAYERS, MIN_PLAYERS } from '../types/game.ts';
import { playCardFlip, playPassNext, playRevealChord } from '../utils/soundFx.ts';
import { FlipCard } from './FlipCard.tsx';
import { RoomSettingsPanel } from './RoomSettingsPanel.tsx';

interface OnlineGameFlowProps {
  muted: boolean;
  initialRoomCode: string;
}

const SESSION_KEY = 'el_impostor_online_session';
const ONLINE_PREFS_KEY = 'el_impostor_online_prefs_v1';

interface OnlinePrefs {
  playerName?: string;
  settings?: Partial<RoomSettings>;
}

function loadOnlinePrefs(): OnlinePrefs {
  try {
    const raw = window.localStorage.getItem(ONLINE_PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as OnlinePrefs;
  } catch {
    return {};
  }
}

function saveOnlinePrefs(patch: OnlinePrefs) {
  try {
    const current = loadOnlinePrefs();
    window.localStorage.setItem(
      ONLINE_PREFS_KEY,
      JSON.stringify({ ...current, ...patch })
    );
  } catch {
    // ignore storage errors
  }
}

export function OnlineGameFlow({ muted, initialRoomCode }: OnlineGameFlowProps) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const [wsConnected, setWsConnected] = useState(false);
  const [room, setRoom] = useState<OnlineRoomSnapshot | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Entry forms (restored from previous visit)
  const [hostName, setHostName] = useState(() => loadOnlinePrefs().playerName ?? '');
  const [joinCode, setJoinCode] = useState(initialRoomCode.toUpperCase());
  const [joinName, setJoinName] = useState(() => loadOnlinePrefs().playerName ?? '');
  const [copiedLink, setCopiedLink] = useState(false);

  // Card flip on personal device
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [selectedVote, setSelectedVote] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const prevPhaseRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialRoomCode) {
      setJoinCode(initialRoomCode.toUpperCase());
    }
  }, [initialRoomCode]);

  // Countdown tick during DISCUSSION
  useEffect(() => {
    if (room?.phase !== 'DISCUSSION' || !room.discussionEndsAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [room?.phase, room?.discussionEndsAt]);

  // Reset local card flip & vote state when round or phase transitions
  useEffect(() => {
    if (!room) {
      prevPhaseRef.current = null;
      return;
    }
    if (prevPhaseRef.current !== room.phase) {
      if (room.phase === 'REVEAL') {
        setIsCardFlipped(false);
        playPassNext(muted);
      } else if (room.phase === 'VOTING') {
        setSelectedVote(null);
      } else if (room.phase === 'VOTE_RESULTS') {
        playRevealChord(
          muted,
          Boolean(room.lastVoteSummary?.ejectedWasImpostor)
        );
      } else if (room.phase === 'RESULTS') {
        playRevealChord(muted, room.results?.winner === 'impostors');
      }
      prevPhaseRef.current = room.phase;
    }
  }, [room, muted]);

  const sendEvent = useCallback(
    (type: string, payload: Record<string, unknown> = {}) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type, payload }));
      }
    },
    []
  );

  useEffect(() => {
    let disposed = false;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) return;
        setWsConnected(true);
        setErrorMsg('');

        // Try auto-reconnect if a session exists for this tab
        try {
          const raw = sessionStorage.getItem(SESSION_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as {
              code?: string;
              secretToken?: string;
            };
            if (parsed.code && parsed.secretToken) {
              socket.send(
                JSON.stringify({
                  type: 'room:reconnect',
                  payload: {
                    code: parsed.code,
                    secretToken: parsed.secretToken,
                  },
                })
              );
            }
          }
        } catch {
          // ignore storage errors
        }
      };

      socket.onmessage = (event) => {
        let msg: { type?: string; payload?: unknown };
        try {
          msg = JSON.parse(event.data as string);
        } catch {
          return;
        }

        if (msg.type === 'session:joined') {
          const p = msg.payload as {
            code: string;
            playerId: string;
            secretToken: string;
          };
          try {
            sessionStorage.setItem(SESSION_KEY, JSON.stringify(p));
          } catch {
            // ignore
          }
          setErrorMsg('');
        } else if (msg.type === 'room:state') {
          setRoom(msg.payload as OnlineRoomSnapshot);
        } else if (msg.type === 'room:error') {
          const p = msg.payload as { message?: string };
          setErrorMsg(p.message || 'No se pudo completar la acción.');
        } else if (msg.type === 'room:kicked') {
          const p = msg.payload as { message?: string };
          sessionStorage.removeItem(SESSION_KEY);
          setRoom(null);
          setErrorMsg(p.message || 'Has salido de la sala.');
        }
      };

      socket.onclose = () => {
        if (disposed) return;
        setWsConnected(false);
        reconnectTimerRef.current = window.setTimeout(connect, 1800);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, []);

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = hostName.trim();
    if (!trimmed) return;
    setErrorMsg('');
    const prefs = loadOnlinePrefs();
    saveOnlinePrefs({ playerName: trimmed });
    sendEvent('room:create', {
      name: trimmed,
      settings: prefs.settings,
    });
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = joinName.trim();
    if (!joinCode.trim() || !trimmedName) return;
    setErrorMsg('');
    saveOnlinePrefs({ playerName: trimmedName });
    sendEvent('room:join', {
      code: joinCode.trim().toUpperCase(),
      name: trimmedName,
    });
  };

  const handleLeaveRoom = () => {
    sessionStorage.removeItem(SESSION_KEY);
    sendEvent('room:leave');
    setRoom(null);
    setErrorMsg('');
  };

  const handleCopyInvite = async () => {
    if (!room) return;
    const url = `${window.location.origin}/?sala=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Fallback
    }
  };

  // --- ENTRY SCREEN (CREATE / JOIN ROOM) ---
  if (!room) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <p className="text-xs font-medium text-[#D4AF37]">
              Multijugador en tiempo real
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold text-[#F7F3E8]">
              Jugar en sala online
            </h1>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#9C968A]">
            <span
              className={`h-2 w-2 rounded-full ${
                wsConnected ? 'bg-[#2D9D78]' : 'bg-[#D4AF37]'
              }`}
            />
            <span>
              {wsConnected ? 'Servidor en línea conectado' : 'Conectando...'}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-6 rounded-xl border border-[#C93B3B]/50 bg-[#C93B3B]/10 px-4 py-3 text-sm text-[#F4B4B4]">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Create Room */}
          <form
            onSubmit={handleCreateRoom}
            className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#14161B] p-6"
          >
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#F7F3E8]">
                  Crear sala nueva
                </h2>
                <p className="mt-1 text-sm text-[#A8A296]">
                  Genera un código de 4 letras y comparte el enlace con hasta 10
                  amigos para que cada uno vea su carta en su propio dispositivo.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D5CFC2]">
                  Tu nombre en la mesa
                </label>
                <input
                  type="text"
                  required
                  maxLength={22}
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder="Ej. David"
                  className="w-full rounded-xl border border-white/15 bg-[#0C0D10] px-4 py-3 text-sm text-[#F7F3E8] placeholder:text-[#746E63] focus:border-[#D4AF37]/60 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!wsConnected || !hostName.trim()}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-3.5 text-sm font-bold text-[#111216] transition-colors hover:bg-[#E2BF4C] disabled:opacity-45 cursor-pointer"
            >
              <span>Crear sala</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Join Room */}
          <form
            onSubmit={handleJoinRoom}
            className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#14161B] p-6"
          >
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#F7F3E8]">
                  Unirse con código
                </h2>
                <p className="mt-1 text-sm text-[#A8A296]">
                  Introduce el código de la sala que te haya pasado el anfitrión.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#D5CFC2]">
                    Código de sala
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="K7M2"
                    className="font-mono-tabular w-full rounded-xl border border-white/15 bg-[#0C0D10] px-4 py-3 text-sm font-semibold uppercase tracking-widest text-[#D4AF37] placeholder:text-[#746E63] focus:border-[#D4AF37]/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#D5CFC2]">
                    Tu nombre
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={22}
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    placeholder="Ej. Laura"
                    className="w-full rounded-xl border border-white/15 bg-[#0C0D10] px-4 py-3 text-sm text-[#F7F3E8] placeholder:text-[#746E63] focus:border-[#D4AF37]/60 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={!wsConnected || !joinCode.trim() || !joinName.trim()}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-5 py-3.5 text-sm font-bold text-[#F7F3E8] transition-colors hover:bg-white/15 disabled:opacity-45 cursor-pointer"
            >
              <span>Entrar en la sala</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isHost = room.hostId === room.myPlayerId;
  const me = room.players.find((p) => p.id === room.myPlayerId);
  const alivePlayers = room.players.filter((p) => p.alive);
  const eliminatedPlayers = room.players.filter((p) => !p.alive);
  const viewedCount = room.players.filter((p) => p.hasViewedCard).length;
  const votedAliveCount = alivePlayers.filter((p) => p.hasVoted).length;

  const remainingSeconds = room.discussionEndsAt
    ? Math.max(0, Math.ceil((room.discussionEndsAt - nowMs) / 1000))
    : 0;
  const formatClock = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Compact Room Header Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#14161B] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <span className="text-xs text-[#9C968A]">Sala online</span>
            <p className="font-mono-tabular text-xl font-bold tracking-widest text-[#D4AF37]">
              {room.code}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-[#E8E2D5] transition-colors hover:bg-white/10 cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#2D9D78]" />
                <span>Enlace copiado</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span>Copiar enlace</span>
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-4">
          <span className="font-mono-tabular text-xs text-[#B8B2A6]">
            {room.players.length} / {MAX_PLAYERS} jugadores
          </span>
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#C9C1B2] hover:bg-white/10 hover:text-white cursor-pointer whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Salir</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-6 rounded-xl border border-[#C93B3B]/50 bg-[#C93B3B]/10 px-4 py-3 text-sm text-[#F4B4B4]">
          {errorMsg}
        </div>
      )}

      {/* PHASE: LOBBY */}
      {room.phase === 'LOBBY' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          <div className="space-y-5 rounded-2xl border border-white/10 bg-[#14161B] p-6 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Users className="h-5 w-5 text-[#D4AF37]" />
                <h2 className="font-display text-xl font-semibold text-[#F7F3E8]">
                  Participantes
                </h2>
              </div>
              <span className="font-mono-tabular text-xs text-[#9C968A]">
                Máx. {MAX_PLAYERS}
              </span>
            </div>

            <ul className="divide-y divide-white/8 rounded-xl border border-white/10 bg-[#0E1014]">
              {room.players.map((p, idx) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-tabular text-xs text-[#8E887C] w-5">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="truncate text-sm font-medium text-[#F7F3E8]">
                      {p.name}
                      {p.id === room.myPlayerId ? ' (tú)' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs text-[#9C968A]">
                      {p.isHost ? 'Anfitrión' : p.connected ? 'Conectado' : 'Desconectado'}
                    </span>
                    {isHost && !p.isHost && (
                      <button
                        type="button"
                        onClick={() =>
                          sendEvent('room:kick', { targetPlayerId: p.id })
                        }
                        aria-label={`Expulsar a ${p.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8E887C] hover:bg-white/10 hover:text-[#E56B6B] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {isHost ? (
              <button
                type="button"
                disabled={room.players.length < MIN_PLAYERS}
                onClick={() => sendEvent('room:start_round')}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3.5 text-base font-bold text-[#111216] transition-colors hover:bg-[#E2BF4C] disabled:opacity-45 cursor-pointer"
              >
                <span>
                  {room.players.length < MIN_PLAYERS
                    ? `Esperando jugadores (mín. ${MIN_PLAYERS})`
                    : 'Repartir cartas a todos'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <div className="rounded-xl border border-white/10 bg-[#0C0D10] p-4 text-center text-sm text-[#B8B2A6]">
                Esperando a que el anfitrión inicie la partida...
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            <RoomSettingsPanel
              settings={room.settings}
              playerCount={room.players.length}
              readOnly={!isHost}
              onChange={(patch: Partial<RoomSettings>) => {
                if (isHost) {
                  saveOnlinePrefs({
                    settings: { ...room.settings, ...patch },
                  });
                }
                sendEvent('room:update_settings', patch);
              }}
            />
          </div>
        </div>
      )}

      {/* PHASE: REVEAL */}
      {room.phase === 'REVEAL' && room.myCard && me && (
        <div className="mx-auto flex max-w-2xl flex-col items-center py-4">
          <div className="mb-6 text-center">
            <p className="font-mono-tabular text-xs font-medium text-[#D4AF37]">
              Ronda {room.roundNumber} · Tu carta privada
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold text-[#F7F3E8]">
              {me.name}
            </h1>
            <p className="mt-1 text-sm text-[#A8A296]">
              Solo tú puedes ver esta carta en tu pantalla.
            </p>
          </div>

          <FlipCard
            playerName={me.name}
            card={room.myCard}
            isFlipped={isCardFlipped}
            onFlipChange={(next) => {
              playCardFlip(muted);
              setIsCardFlipped(next);
              if (next && !me.hasViewedCard) {
                sendEvent('player:card_viewed');
              }
            }}
          />

          <div className="mt-7 w-full max-w-[380px] space-y-4">
            {!me.hasViewedCard ? (
              <button
                type="button"
                onClick={() => {
                  playCardFlip(muted);
                  setIsCardFlipped(true);
                  sendEvent('player:card_viewed');
                }}
                className="w-full rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-5 py-3.5 text-sm font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/25 cursor-pointer"
              >
                Voltear y confirmar lectura
              </button>
            ) : (
              <div className="rounded-xl border border-[#2D9D78]/40 bg-[#2D9D78]/10 px-4 py-3 text-center text-xs font-medium text-[#9EE2C8]">
                Carta confirmada · Listos: {viewedCount} de {room.players.length}
              </div>
            )}

            {isHost && (
              <button
                type="button"
                onClick={() => sendEvent('room:start_discussion')}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3.5 text-sm font-bold text-[#111216] hover:bg-[#E2BF4C] cursor-pointer"
              >
                <span>Abrir debate ({viewedCount}/{room.players.length} listos)</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* PHASE: DISCUSSION */}
      {room.phase === 'DISCUSSION' && (
        <div className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-[#14161B] p-6 sm:p-8 text-center">
          <p className="text-xs font-medium text-[#D4AF37]">
            Ronda {room.roundNumber} · Reunión #{room.meetingNumber} ·{' '}
            {room.roundCategorySummary}
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#F7F3E8]">
            Debate en curso
          </h1>
          <p className="mt-3 text-sm text-[#C4BDB0]">
            Compartid vuestros datos por orden y detectad quién está improvisando
            su historia antes de pasar a la votación.
          </p>

          <div className="mt-6 rounded-xl border border-[#D4AF37]/30 bg-[#0C0D10] p-4">
            <span className="text-xs text-[#9C968A]">Empieza hablando</span>
            <p className="mt-1 font-display text-2xl font-bold text-[#F7F3E8]">
              {room.starterPlayerName}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {alivePlayers.map((p) => (
              <span
                key={p.id}
                className="rounded-lg border border-white/12 bg-[#0C0D10] px-3 py-1.5 text-xs font-medium text-[#EDE7DA]"
              >
                {p.name}
                {p.id === room.myPlayerId ? ' (tú)' : ''}
              </span>
            ))}
            {eliminatedPlayers.map((p) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C93B3B]/25 bg-[#1B0E11]/70 px-3 py-1.5 text-xs text-[#9C8484] line-through"
              >
                <Skull className="h-3 w-3 text-[#C93B3B]" />
                {p.name}
              </span>
            ))}
          </div>

          {room.discussionEndsAt && (
            <div className="mt-6 flex items-center justify-center gap-2.5 text-3xl font-semibold text-[#F7F3E8] font-mono-tabular">
              <Clock className="h-6 w-6 text-[#D4AF37]" />
              <span>{formatClock(remainingSeconds)}</span>
            </div>
          )}

          {isHost ? (
            <div className="mt-8 space-y-3">
              <button
                type="button"
                onClick={() => sendEvent('room:start_voting')}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-4 text-base font-bold text-[#111216] shadow-lg transition-colors hover:bg-[#E2BF4C] cursor-pointer"
              >
                <Vote className="h-5 w-5" />
                <span>Abrir votación ({alivePlayers.length} jugadores en pie)</span>
              </button>
              <button
                type="button"
                onClick={() => sendEvent('room:reveal_results')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-xs font-semibold text-[#C9C1B2] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <Eye className="h-4 w-4 text-[#D4AF37]" />
                <span>Revelar impostores sin votación</span>
              </button>
            </div>
          ) : (
            <p className="mt-8 text-xs text-[#9C968A]">
              El anfitrión abrirá la votación cuando terminéis de debatir.
            </p>
          )}
        </div>
      )}

      {/* PHASE: VOTING (Among Us style) */}
      {room.phase === 'VOTING' && (
        <div className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-[#14161B] p-6 sm:p-7 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <p className="text-xs font-medium text-[#D4AF37]">
                Ronda {room.roundNumber} · Reunión #{room.meetingNumber}
              </p>
              <h1 className="mt-0.5 font-display text-2xl font-bold text-[#F7F3E8]">
                Votación secreta
              </h1>
            </div>
            <span className="font-mono-tabular rounded-lg border border-[#D4AF37]/30 bg-[#0C0D10] px-3 py-1.5 text-xs font-semibold text-[#D4AF37]">
              {votedAliveCount} / {alivePlayers.length} votos
            </span>
          </div>

          {!me?.alive ? (
            <div className="mt-5 rounded-xl border border-[#C93B3B]/40 bg-[#1B0E11] p-4 text-sm text-[#E7C2C2]">
              Fuiste expulsado en la reunión #{me?.eliminatedAtMeeting}. Puedes
              seguir viendo quién ha votado hasta que termine la votación.
            </div>
          ) : me.hasVoted ? (
            <div className="mt-5 rounded-xl border border-[#2D9D78]/40 bg-[#2D9D78]/10 p-4 text-center text-sm text-[#BCECD9]">
              Tu voto secreto ha sido bloqueado. Esperando al resto de jugadores en
              pie...
            </div>
          ) : (
            <p className="mt-4 text-xs text-[#9C968A]">
              Vota a uno de los participantes en pie o salta el voto si nadie te
              convence. Si expulsáis a todos los impostores ganan los inocentes; si
              los impostores igualan o superan en número a los inocentes, ganan
              ellos.
            </p>
          )}

          {/* Alive candidates grid */}
          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {alivePlayers.map((p) => {
              const canSelect = Boolean(me?.alive && !me.hasVoted);
              const isSelected = selectedVote === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={!canSelect}
                  onClick={() => canSelect && setSelectedVote(p.id)}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F7F3E8]'
                      : 'border-white/10 bg-[#0C0D10] text-[#E8E2D5]'
                  } ${
                    canSelect
                      ? 'hover:border-white/30 cursor-pointer'
                      : 'cursor-default opacity-90'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block truncate text-sm font-semibold">
                      {p.name}
                      {p.id === room.myPlayerId ? ' (tú)' : ''}
                    </span>
                    {!p.connected && (
                      <span className="text-[11px] text-[#8E887C]">
                        Desconectado
                      </span>
                    )}
                  </div>
                  {p.hasVoted && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#2D9D78]/45 bg-[#2D9D78]/15 px-2 py-0.5 text-[11px] font-semibold text-[#84DFBE] shrink-0">
                      <Check className="h-3 w-3" />
                      Votó
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {me?.alive && !me.hasVoted && (
            <>
              <button
                type="button"
                onClick={() => setSelectedVote('SKIP')}
                className={`mt-3 flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-colors cursor-pointer ${
                  selectedVote === 'SKIP'
                    ? 'border-[#2D9D78] bg-[#2D9D78]/15 text-[#F7F3E8]'
                    : 'border-white/10 bg-[#0C0D10] text-[#B8B2A6] hover:border-white/25'
                }`}
              >
                <SkipForward className="h-4 w-4" />
                <span>Saltar voto (Skip)</span>
              </button>

              <button
                type="button"
                disabled={!selectedVote}
                onClick={() => {
                  if (!selectedVote) return;
                  playPassNext(muted);
                  sendEvent('player:vote', { targetId: selectedVote });
                }}
                className="mt-5 w-full rounded-xl bg-[#D4AF37] px-6 py-3.5 text-sm font-bold text-[#111216] transition-colors hover:bg-[#E2BF4C] disabled:opacity-40 cursor-pointer"
              >
                Confirmar voto secreto
              </button>
            </>
          )}

          {eliminatedPlayers.length > 0 && (
            <div className="mt-5 border-t border-white/10 pt-4">
              <p className="text-xs text-[#8E887C]">
                Expulsados (no votan ni reciben votos):{' '}
                {eliminatedPlayers.map((p) => p.name).join(', ')}
              </p>
            </div>
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => sendEvent('room:close_voting')}
              className="mt-4 w-full py-2 text-center text-xs text-[#A8A296] hover:text-[#F7F3E8] cursor-pointer"
            >
              Cerrar votación y contar votos ahora
            </button>
          )}
        </div>
      )}

      {/* PHASE: VOTE_RESULTS (Among Us Ejection & Vote Breakdown) */}
      {room.phase === 'VOTE_RESULTS' && room.lastVoteSummary && (
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="rounded-2xl border border-[#D4AF37]/35 bg-[#14161B] p-6 sm:p-8 text-center shadow-2xl">
            <p className="text-xs font-medium text-[#D4AF37]">
              Resultado de la reunión #{room.lastVoteSummary.meetingNumber}
            </p>

            {room.lastVoteSummary.ejectedPlayerName ? (
              <>
                <h1 className="mt-2 font-display text-3xl font-bold text-[#F7F3E8] text-balance">
                  {room.lastVoteSummary.ejectedPlayerName} fue expulsado
                </h1>
                <div
                  className={`mx-auto mt-4 max-w-md rounded-xl border px-4 py-3 text-sm font-semibold ${
                    room.lastVoteSummary.ejectedWasImpostor
                      ? 'border-[#2D9D78]/45 bg-[#0F241D] text-[#7BE3BD]'
                      : 'border-[#C93B3B]/45 bg-[#1B0E11] text-[#F1A3A3]'
                  }`}
                >
                  {room.lastVoteSummary.ejectedWasImpostor
                    ? `${room.lastVoteSummary.ejectedPlayerName} ERA impostor.`
                    : `${room.lastVoteSummary.ejectedPlayerName} NO era impostor.`}
                </div>
              </>
            ) : (
              <>
                <h1 className="mt-2 font-display text-3xl font-bold text-[#F7F3E8] text-balance">
                  Nadie fue expulsado
                </h1>
                <p className="mt-2 text-sm text-[#B8B2A6]">
                  {room.lastVoteSummary.outcomeReason === 'TIE'
                    ? 'Hubo empate en los votos y nadie salió expulsado.'
                    : 'La mayoría decidió saltar el voto.'}
                </p>
              </>
            )}

            <p className="mt-4 text-xs text-[#9C968A]">
              Quedan{' '}
              <span className="font-mono-tabular font-semibold text-[#F7F3E8]">
                {room.lastVoteSummary.aliveCountAfter}
              </span>{' '}
              jugadores en pie. La partida continúa hasta que caigan todos los
              impostores o igualen en número a los inocentes.
            </p>
          </div>

          {/* Who voted for whom */}
          <div className="rounded-2xl border border-white/10 bg-[#14161B] p-6">
            <h2 className="font-display text-lg font-semibold text-[#F7F3E8]">
              Recuento de votos
            </h2>
            <div className="mt-4 space-y-2.5">
              {room.lastVoteSummary.breakdown
                .filter((entry) => entry.count > 0)
                .map((entry) => {
                  const isEjected =
                    entry.targetId === room.lastVoteSummary?.ejectedPlayerId;
                  return (
                    <div
                      key={entry.targetId}
                      className={`rounded-xl border px-4 py-3 ${
                        isEjected
                          ? 'border-[#D4AF37]/50 bg-[#D4AF37]/10'
                          : 'border-white/10 bg-[#0C0D10]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-[#F7F3E8]">
                          {entry.targetName}
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-[#D4AF37]">
                          {entry.count}{' '}
                          {entry.count === 1 ? 'voto' : 'votos'}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {entry.voterNames.map((voter) => (
                          <span
                            key={voter}
                            className="rounded-md border border-white/10 bg-[#14161B] px-2.5 py-0.5 text-xs text-[#C4BDB0]"
                          >
                            {voter}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
            </div>

            {isHost ? (
              <div className="mt-6 space-y-2.5">
                <button
                  type="button"
                  onClick={() => sendEvent('room:next_discussion')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3.5 text-sm font-bold text-[#111216] hover:bg-[#E2BF4C] cursor-pointer"
                >
                  <span>Siguiente debate</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => sendEvent('room:reveal_results')}
                  className="w-full py-2 text-center text-xs text-[#9C968A] hover:text-[#F7F3E8] cursor-pointer"
                >
                  Terminar ronda y revelar todas las cartas
                </button>
              </div>
            ) : (
              <p className="mt-6 text-center text-xs text-[#9C968A]">
                Esperando a que el anfitrión inicie el siguiente debate...
              </p>
            )}
          </div>
        </div>
      )}

      {/* PHASE: RESULTS */}
      {room.phase === 'RESULTS' && room.results && (
        <div>
          <div
            className={`rounded-2xl border p-6 sm:p-8 text-center ${
              room.results.winner === 'impostors'
                ? 'border-[#C93B3B]/45 bg-[#1B0E11]'
                : room.results.winner === 'innocents'
                  ? 'border-[#2D9D78]/45 bg-[#0E1E19]'
                  : 'border-[#D4AF37]/35 bg-[#14161B]'
            }`}
          >
            <p className="text-xs font-medium text-[#D4AF37]">
              Ronda {room.roundNumber} finalizada
            </p>
            <h1 className="mt-1.5 font-display text-3xl font-bold text-[#F7F3E8] text-balance">
              {room.results.outcomeLabel}
            </h1>

            {room.results.winner === 'impostors' && (
              <p className="mt-2 text-sm text-[#E5B8B8]">
                Quedaron{' '}
                <span className="font-mono-tabular font-semibold text-white">
                  {room.results.aliveImpostorsRemaining}
                </span>{' '}
                impostor(es) frente a{' '}
                <span className="font-mono-tabular font-semibold text-white">
                  {room.results.aliveInnocentsRemaining}
                </span>{' '}
                inocente(s).
              </p>
            )}

            {room.results.impostorCount === 0 ? (
              <div className="mx-auto mt-5 max-w-md rounded-xl border border-[#2D9D78]/40 bg-[#0C0D10]/70 px-5 py-4">
                <p className="font-display text-xl font-bold text-[#F7F3E8]">
                  0 impostores en esta ronda
                </p>
                <p className="mt-1 text-xs text-[#B8B2A6]">
                  Todos tenían datos reales.
                </p>
              </div>
            ) : (
              <div className="mx-auto mt-5 max-w-lg rounded-xl border border-[#C93B3B]/40 bg-[#0C0D10]/70 px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#E56B6B]">
                  {room.results.impostorCount === 1
                    ? 'El impostor era'
                    : `Los ${room.results.impostorCount} impostores eran`}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2.5">
                  {room.results.impostorNames.map((name) => (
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

          {room.lastVoteSummary &&
            room.lastVoteSummary.breakdown.some((b) => b.count > 0) && (
              <div className="mt-6 rounded-2xl border border-white/10 bg-[#14161B] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold text-[#F7F3E8]">
                    Última votación (Reunión #{room.lastVoteSummary.meetingNumber})
                  </h2>
                  {room.lastVoteSummary.ejectedPlayerName && (
                    <span className="text-xs font-medium text-[#D4AF37]">
                      Expulsado: {room.lastVoteSummary.ejectedPlayerName}
                    </span>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {room.lastVoteSummary.breakdown
                    .filter((entry) => entry.count > 0)
                    .map((entry) => (
                      <div
                        key={entry.targetId}
                        className="rounded-xl border border-white/10 bg-[#0C0D10] px-3.5 py-2.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#F7F3E8]">
                            {entry.targetName}
                          </span>
                          <span className="font-mono-tabular text-[#D4AF37]">
                            {entry.count}{' '}
                            {entry.count === 1 ? 'voto' : 'votos'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#9C968A]">
                          Votaron: {entry.voterNames.join(', ')}
                        </p>
                      </div>
                    ))}
                </div>
              </div>
            )}

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {room.results.players.map((p) => {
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
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-xl font-bold text-[#F7F3E8]">
                        {p.name}
                      </h2>
                      {p.eliminatedAtMeeting && (
                        <p className="text-[11px] text-[#9C968A]">
                          Expulsado en reunión #{p.eliminatedAtMeeting}
                        </p>
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        isImp ? 'text-[#E56B6B]' : 'text-[#46B88D]'
                      }`}
                    >
                      {isImp ? 'Impostor (mintió)' : 'Inocente (dato real)'}
                    </span>
                  </div>

                  {isImp ? (
                    <p className="mt-3 text-sm leading-relaxed text-[#D8B8B8]">
                      No recibió ningún dato real; tuvo que inventar un dato para
                      engañar al grupo.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-1.5">
                      <p className="text-xs font-medium text-[#D4AF37]">
                        {p.fact ? CATEGORY_META[p.fact.category].label : 'Dato'}{' '}
                        · {p.fact?.context}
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

          {isHost ? (
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => sendEvent('room:start_round')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3.5 text-sm font-bold text-[#111216] hover:bg-[#E2BF4C] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Siguiente ronda</span>
              </button>
              <button
                type="button"
                onClick={() => sendEvent('room:return_lobby')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-semibold text-[#F7F3E8] hover:bg-white/10 cursor-pointer"
              >
                <span>Volver a configurar sala</span>
              </button>
            </div>
          ) : (
            <p className="mt-8 text-center text-sm text-[#9C968A]">
              Esperando a que el anfitrión inicie la siguiente ronda...
            </p>
          )}
        </div>
      )}
    </div>
  );
}
