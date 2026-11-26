import { Volume2, VolumeX } from 'lucide-react';

interface TopBarProps {
  activeView: 'home' | 'local' | 'online';
  muted: boolean;
  onToggleMute: () => void;
  onNavigateHome: () => void;
  onSelectMode: (mode: 'local' | 'online') => void;
  onOpenRules: () => void;
  onOpenArchive: () => void;
}

export function TopBar({
  activeView,
  muted,
  onToggleMute,
  onNavigateHome,
  onSelectMode,
  onOpenRules,
  onOpenArchive,
}: TopBarProps) {
  return (
    <header className="relative z-20 border-b border-white/10 bg-[#0C0D10]/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={onNavigateHome}
          className="font-display text-xl font-bold tracking-tight text-[#F7F3E8] transition-opacity hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer"
        >
          El Impostor
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#B8B2A6]">
          <button
            type="button"
            onClick={() => onSelectMode('local')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'local'
                ? 'text-[#F7F3E8] underline decoration-[#D4AF37] underline-offset-8'
                : 'hover:text-[#F7F3E8]'
            }`}
          >
            Sala Local
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('online')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'online'
                ? 'text-[#F7F3E8] underline decoration-[#D4AF37] underline-offset-8'
                : 'hover:text-[#F7F3E8]'
            }`}
          >
            Sala Online
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="hover:text-[#F7F3E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cómo jugar
          </button>
          <button
            type="button"
            onClick={onOpenArchive}
            className="hover:text-[#F7F3E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Archivo de datos
          </button>
        </nav>

        {/* Zone 3: Single utility/action button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-[#E8E2D5] transition-colors hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-[#9B9589]" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[#D4AF37]" />
            )}
            <span>{muted ? 'Silenciado' : 'Sonido'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
