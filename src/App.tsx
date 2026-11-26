import { useEffect, useState } from 'react';
import { ArrowRight, Globe, Smartphone } from 'lucide-react';
import { TopBar } from './components/TopBar.tsx';
import { LocalGameFlow } from './components/LocalGameFlow.tsx';
import { OnlineGameFlow } from './components/OnlineGameFlow.tsx';
import { ArchiveModal, RulesModal } from './components/InfoModals.tsx';
import { FlipCard } from './components/FlipCard.tsx';
import { ALL_LOCAL_FACTS, FACTS_BY_CATEGORY } from './data/factsVault.ts';
import type { PlayerCardSecret } from './types/game.ts';
import { CATEGORY_META } from './types/game.ts';
import { playCardFlip } from './utils/soundFx.ts';

type AppView = 'home' | 'local' | 'online';

const PREVIEW_TRUTH_CARD: PlayerCardSecret = {
  role: 'innocent',
  fact: FACTS_BY_CATEGORY.humor_negro[2],
  roundCategoryLabel: 'Humor Negro',
  factMode: 'individual',
};

const PREVIEW_IMPOSTOR_CARD: PlayerCardSecret = {
  role: 'impostor',
  fact: null,
  roundCategoryLabel: 'Historia · Humor Negro',
  factMode: 'individual',
};

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [initialRoomCode, setInitialRoomCode] = useState('');
  const [muted, setMuted] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  // Interactive landing preview card state
  const [previewFlipped, setPreviewFlipped] = useState(false);
  const [previewAsImpostor, setPreviewAsImpostor] = useState(false);
  const [bgError, setBgError] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('sala');
    if (code && code.trim().length > 0) {
      setInitialRoomCode(code.trim().toUpperCase());
      setView('online');
    }
  }, []);

  const handleSelectMode = (mode: 'local' | 'online') => {
    setView(mode);
  };

  return (
    <div className="relative min-h-screen bg-[#0C0D10] text-[#F3EFE6] flex flex-col">
      {/* Subtle atmospheric parlor table backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {!bgError && (
          <img
            src="/src/assets/images/parlor_table_surface_1795689482943.jpg"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setBgError(true)}
            className="h-full w-full object-cover opacity-25"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0C0D10]/70 via-[#0C0D10]/90 to-[#0C0D10]" />
      </div>

      <TopBar
        activeView={view}
        muted={muted}
        onToggleMute={() => setMuted((m) => !m)}
        onNavigateHome={() => setView('home')}
        onSelectMode={handleSelectMode}
        onOpenRules={() => setRulesOpen(true)}
        onOpenArchive={() => setArchiveOpen(true)}
      />

      <main className="relative z-10 flex-1">
        {view === 'home' && (
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
            {/* Hero 2-column split */}
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="space-y-6 lg:col-span-7">
                <p className="text-xs font-medium text-[#D4AF37]">
                  Deducción social · Hasta 10 jugadores
                </p>

                <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-[#F7F3E8] sm:text-5xl lg:text-[54px] text-balance">
                  Uno de vosotros miente. Descubre quién se inventa el dato.
                </h1>

                <p className="max-w-xl text-base leading-relaxed text-[#C2BBB0]">
                  Cada jugador voltea su carta en secreto: los inocentes reciben un
                  dato real de historia, humor negro, comedia o curiosidades; el
                  impostor debe inventarse uno creíble sobre la marcha. Configura
                  impostores fijos o sorteo equiprobable de cero a todos.
                </p>

                {/* Primary Mode Selection */}
                <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setView('local')}
                    className="group flex flex-col justify-between rounded-2xl border border-[#D4AF37]/60 bg-[#D4AF37] p-5 text-left text-[#111216] transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <Smartphone className="h-5 w-5" />
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </div>
                    <div className="mt-5">
                      <span className="block font-display text-xl font-bold">
                        Jugar en Local
                      </span>
                      <span className="mt-1 block text-xs font-medium opacity-80">
                        Pasando el mismo dispositivo jugador por jugador
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setView('online')}
                    className="group flex flex-col justify-between rounded-2xl border border-white/15 bg-[#14161B] p-5 text-left text-[#F7F3E8] transition-colors hover:border-[#D4AF37]/50 hover:bg-[#191C22] cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[#D4AF37]">
                      <Globe className="h-5 w-5" />
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </div>
                    <div className="mt-5">
                      <span className="block font-display text-xl font-bold">
                        Sala Online
                      </span>
                      <span className="mt-1 block text-xs text-[#A8A296]">
                        Crea una sala con código y juega cada uno en su pantalla
                      </span>
                    </div>
                  </button>
                </div>

                {/* Mobile quick links for Rules / Archive */}
                <div className="flex flex-wrap items-center gap-5 pt-1 text-xs font-medium text-[#A8A296] md:hidden">
                  <button
                    type="button"
                    onClick={() => setRulesOpen(true)}
                    className="underline decoration-white/25 underline-offset-4 hover:text-white cursor-pointer"
                  >
                    Cómo jugar
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveOpen(true)}
                    className="underline decoration-white/25 underline-offset-4 hover:text-white cursor-pointer"
                  >
                    Explorar archivo de datos ({ALL_LOCAL_FACTS.length})
                  </button>
                </div>
              </div>

              {/* Right: Interactive Sample FlipCard */}
              <div className="flex flex-col items-center lg:col-span-5">
                <FlipCard
                  playerName="Ejemplo"
                  card={
                    previewAsImpostor
                      ? PREVIEW_IMPOSTOR_CARD
                      : PREVIEW_TRUTH_CARD
                  }
                  isFlipped={previewFlipped}
                  onFlipChange={(next) => {
                    playCardFlip(muted);
                    setPreviewFlipped(next);
                  }}
                />

                <div className="mt-4 flex items-center gap-1 rounded-xl border border-white/10 bg-[#14161B] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewAsImpostor(false);
                      setPreviewFlipped(true);
                      playCardFlip(muted);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      !previewAsImpostor
                        ? 'bg-white/12 text-[#F7F3E8]'
                        : 'text-[#8E887C] hover:text-[#F7F3E8]'
                    }`}
                  >
                    Ver carta de Dato Real
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewAsImpostor(true);
                      setPreviewFlipped(true);
                      playCardFlip(muted);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      previewAsImpostor
                        ? 'bg-[#C93B3B]/25 text-[#F6BABA]'
                        : 'text-[#8E887C] hover:text-[#F7F3E8]'
                    }`}
                  >
                    Ver carta de Impostor
                  </button>
                </div>
              </div>
            </div>

            {/* 4-Column Category Proof Strip */}
            <div className="mt-14 grid grid-cols-1 gap-6 border-t border-white/10 pt-8 sm:grid-cols-2 lg:grid-cols-4">
              {(
                ['historia', 'humor_negro', 'humor', 'curiosidades'] as const
              ).map((cat) => (
                <div key={cat} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-[#F7F3E8]">
                      {CATEGORY_META[cat].label}
                    </h2>
                    <span className="font-mono-tabular text-xs text-[#D4AF37]">
                      {FACTS_BY_CATEGORY[cat].length} datos
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#9C968A]">
                    {CATEGORY_META[cat].shortDesc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'local' && <LocalGameFlow muted={muted} />}

        {view === 'online' && (
          <OnlineGameFlow muted={muted} initialRoomCode={initialRoomCode} />
        )}
      </main>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <ArchiveModal open={archiveOpen} onClose={() => setArchiveOpen(false)} />
    </div>
  );
}
