import { useState } from 'react';
import { X, Search } from 'lucide-react';
import { ALL_LOCAL_FACTS } from '../data/factsVault.ts';
import type { CategoryId } from '../types/game.ts';
import { CATEGORY_META } from '../types/game.ts';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ open, onClose }: RulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Cómo jugar a El Impostor"
    >
      <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#14161B] p-6 sm:p-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#F7F3E8]">
              Cómo se juega
            </h2>
            <p className="mt-1 text-xs text-[#9C968A]">
              Hasta 10 jugadores en modo local o sala online
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar instrucciones"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-[#B8B2A6] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="mt-5 space-y-4 text-sm leading-relaxed text-[#D8D1C4]">
          <li>
            <span className="font-semibold text-[#D4AF37]">01. Reparto secreto.</span>{' '}
            Cada participante voltea su carta en secreto. Los inocentes reciben un
            dato real verificado de historia, humor negro, humor o curiosidades. Los
            impostores reciben la orden de mentir.
          </li>
          <li>
            <span className="font-semibold text-[#D4AF37]">02. Inventa o defiende.</span>{' '}
            Por turnos, cada persona cuenta su dato en voz alta con total seguridad.
            Si eres impostor, invéntate un hecho con fechas, lugares o detalles que
            suenen reales dentro de la temática.
          </li>
          <li>
            <span className="font-semibold text-[#D4AF37]">03. Impostores aleatorios o fijos.</span>{' '}
            En modo aleatorio, cualquier cantidad desde 0 (todos inocentes) hasta
            todos los jugadores tiene exactamente la misma probabilidad. ¡A veces no
            hay ningún mentiroso y os acusáis por pura paranoia!
          </li>
          <li>
            <span className="font-semibold text-[#D4AF37]">04. Debate y votación.</span>{' '}
            En modo local, al acabar de repartir las cartas debatís en persona y
            pulsáis el botón de revelar impostores directamente. En sala online
            votáis por rondas al estilo Among Us para expulsar sospechosos: los
            impostores solo ganan si igualan o superan en número a los inocentes
            restantes.
          </li>
        </ol>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#111216] hover:bg-[#E2BF4C] cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}

interface ArchiveModalProps {
  open: boolean;
  onClose: () => void;
}

export function ArchiveModal({ open, onClose }: ArchiveModalProps) {
  const [filter, setFilter] = useState<CategoryId | 'all'>('all');
  const [query, setQuery] = useState('');

  if (!open) return null;

  const filtered = ALL_LOCAL_FACTS.filter((fact) => {
    if (filter !== 'all' && fact.category !== filter) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      fact.text.toLowerCase().includes(q) ||
      fact.context.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Archivo de datos reales"
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-white/15 bg-[#14161B] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 p-6 pb-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#F7F3E8]">
              Archivo de datos reales
            </h2>
            <p className="mt-1 text-xs text-[#9C968A]">
              <span className="font-mono-tabular text-[#D4AF37]">
                {ALL_LOCAL_FACTS.length}
              </span>{' '}
              datos curados integrados · más efemérides históricas en vivo de
              Wikipedia ES
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar archivo"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-[#B8B2A6] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#0C0D10] p-1">
            {(
              ['all', 'historia', 'humor_negro', 'humor', 'curiosidades'] as const
            ).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  filter === key
                    ? 'bg-[#D4AF37] text-[#111216]'
                    : 'text-[#A8A296] hover:text-[#F7F3E8]'
                }`}
              >
                {key === 'all' ? 'Todos' : CATEGORY_META[key].label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E887C]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar tema o palabra..."
              className="w-full rounded-lg border border-white/10 bg-[#0C0D10] py-2 pl-9 pr-3 text-xs text-[#F7F3E8] placeholder:text-[#787268] focus:border-[#D4AF37]/60 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {filtered.slice(0, 60).map((fact) => (
            <div
              key={fact.id}
              className="rounded-xl border border-white/10 bg-[#0F1014] p-4"
            >
              <div className="flex items-center gap-2 text-xs text-[#A8A296]">
                <span className="font-semibold text-[#D4AF37]">
                  {CATEGORY_META[fact.category].label}
                </span>
                <span aria-hidden="true">·</span>
                <span>{fact.context}</span>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-[#EDE7DA]">
                {fact.text}
              </p>
            </div>
          ))}
          {filtered.length > 60 && (
            <p className="pt-2 text-center text-xs text-[#8E887C]">
              Mostrando 60 de {filtered.length} resultados. Usa el buscador para
              filtrar más datos.
            </p>
          )}
          {filtered.length === 0 && (
            <p className="py-8 text-center text-sm text-[#8E887C]">
              No hay datos que coincidan con esa búsqueda.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
