import type { CategoryId, RoomSettings } from '../types/game.ts';
import { CATEGORY_META } from '../types/game.ts';
import { getRandomImpostorOutcomes } from '../utils/gameLogic.ts';
import { Minus, Plus } from 'lucide-react';

interface RoomSettingsPanelProps {
  settings: RoomSettings;
  playerCount: number;
  readOnly?: boolean;
  onChange: (patch: Partial<RoomSettings>) => void;
}

const ALL_CATEGORIES: CategoryId[] = [
  'historia',
  'humor_negro',
  'humor',
  'curiosidades',
];

export function RoomSettingsPanel({
  settings,
  playerCount,
  readOnly = false,
  onChange,
}: RoomSettingsPanelProps) {
  const effectivePlayers = Math.max(2, playerCount);

  const toggleCategory = (cat: CategoryId) => {
    if (readOnly) return;
    const exists = settings.categories.includes(cat);
    if (exists && settings.categories.length === 1) return; // keep at least 1
    const next = exists
      ? settings.categories.filter((c) => c !== cat)
      : [...settings.categories, cat];
    onChange({ categories: next });
  };

  const outcomes = getRandomImpostorOutcomes(
    effectivePlayers,
    settings.includeZeroImpostors,
    settings.includeAllImpostors
  );
  const probPct = (100 / outcomes.length).toFixed(1);

  return (
    <div className="space-y-6 rounded-2xl border border-white/10 bg-[#14161B] p-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#F7F3E8]">
          Reglas de la sala
        </h2>
        <p className="mt-1 text-xs text-[#9C968A]">
          {readOnly
            ? 'Solo el anfitrión puede modificar estos ajustes.'
            : 'Ajusta temáticas, modo de datos y probabilidad de impostores.'}
        </p>
      </div>

      {/* Categories */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-[#E8E2D5]">Temáticas</span>
          <span className="text-xs text-[#8E887C]">
            {settings.categories.length} de 4 activas
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {ALL_CATEGORIES.map((catId) => {
            const meta = CATEGORY_META[catId];
            const active = settings.categories.includes(catId);
            return (
              <button
                key={catId}
                type="button"
                disabled={readOnly}
                onClick={() => toggleCategory(catId)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                  readOnly ? 'cursor-default' : 'cursor-pointer'
                } ${
                  active
                    ? 'border-[#D4AF37]/60 bg-[#D4AF37]/10 text-[#F7F3E8]'
                    : 'border-white/10 bg-white/[0.02] text-[#8E887C] hover:border-white/20 hover:text-[#D5CFC2]'
                }`}
              >
                <span className="text-sm font-semibold">{meta.label}</span>
                <span className="mt-0.5 text-xs leading-snug opacity-80">
                  {meta.shortDesc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Impostor Mode */}
      <div className="space-y-3 border-t border-white/10 pt-5">
        <span className="block text-sm font-medium text-[#E8E2D5]">
          Número de impostores
        </span>

        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0C0D10] p-1 border border-white/10">
          <button
            type="button"
            disabled={readOnly}
            onClick={() => onChange({ impostorMode: 'random' })}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              readOnly ? 'cursor-default' : 'cursor-pointer'
            } ${
              settings.impostorMode === 'random'
                ? 'bg-[#D4AF37] text-[#111216]'
                : 'text-[#A8A296] hover:text-[#F7F3E8]'
            }`}
          >
            Aleatorio equiprobable
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => onChange({ impostorMode: 'fixed' })}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              readOnly ? 'cursor-default' : 'cursor-pointer'
            } ${
              settings.impostorMode === 'fixed'
                ? 'bg-[#D4AF37] text-[#111216]'
                : 'text-[#A8A296] hover:text-[#F7F3E8]'
            }`}
          >
            Número fijo
          </button>
        </div>

        {settings.impostorMode === 'random' ? (
          <div className="space-y-3 rounded-xl border border-white/10 bg-[#0F1014] p-4">
            <p className="text-xs leading-relaxed text-[#C9C2B5]">
              Cada ronda sortea entre{' '}
              <span className="font-mono-tabular font-semibold text-[#F7F3E8]">
                {outcomes[0]}
              </span>{' '}
              y{' '}
              <span className="font-mono-tabular font-semibold text-[#F7F3E8]">
                {outcomes[outcomes.length - 1]}
              </span>{' '}
              impostores con exactamente la misma probabilidad para cada caso (
              <span className="font-mono-tabular font-semibold text-[#D4AF37]">
                {probPct}%
              </span>{' '}
              cada opción con {effectivePlayers} jugadores).
            </p>

            <label
              className={`flex items-center gap-2.5 text-xs text-[#D5CFC2] ${
                readOnly ? 'opacity-75' : 'cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                disabled={readOnly}
                checked={settings.includeZeroImpostors}
                onChange={(e) =>
                  onChange({ includeZeroImpostors: e.target.checked })
                }
                className="h-4 w-4 accent-[#D4AF37] rounded"
              />
              <span>Incluir 0 impostores (posible ronda sin mentirosos)</span>
            </label>

            <label
              className={`flex items-center gap-2.5 text-xs text-[#D5CFC2] ${
                readOnly ? 'opacity-75' : 'cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                disabled={readOnly}
                checked={settings.includeAllImpostors}
                onChange={(e) =>
                  onChange({ includeAllImpostors: e.target.checked })
                }
                className="h-4 w-4 accent-[#D4AF37] rounded"
              />
              <span>Incluir todos impostores (todos deben mentir)</span>
            </label>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0F1014] p-4">
            <div>
              <p className="text-sm font-medium text-[#F7F3E8]">
                Impostores en la partida
              </p>
              <p className="text-xs text-[#9C968A]">
                Desde 0 hasta todos ({effectivePlayers})
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={readOnly || settings.fixedImpostorCount <= 0}
                onClick={() =>
                  onChange({
                    fixedImpostorCount: Math.max(
                      0,
                      settings.fixedImpostorCount - 1
                    ),
                  })
                }
                aria-label="Restar impostor"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#F7F3E8] transition-colors hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="font-mono-tabular w-8 text-center text-lg font-semibold text-[#D4AF37]">
                {Math.min(effectivePlayers, settings.fixedImpostorCount)}
              </span>
              <button
                type="button"
                disabled={
                  readOnly || settings.fixedImpostorCount >= effectivePlayers
                }
                onClick={() =>
                  onChange({
                    fixedImpostorCount: Math.min(
                      effectivePlayers,
                      settings.fixedImpostorCount + 1
                    ),
                  })
                }
                aria-label="Sumar impostor"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#F7F3E8] transition-colors hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Fact Distribution Mode */}
      <div className="space-y-2.5 border-t border-white/10 pt-5">
        <span className="block text-sm font-medium text-[#E8E2D5]">
          Dinámica de las cartas
        </span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={readOnly}
            onClick={() => onChange({ factMode: 'individual' })}
            className={`rounded-xl border p-3 text-left transition-colors ${
              readOnly ? 'cursor-default' : 'cursor-pointer'
            } ${
              settings.factMode === 'individual'
                ? 'border-[#D4AF37]/60 bg-[#D4AF37]/10 text-[#F7F3E8]'
                : 'border-white/10 bg-white/[0.02] text-[#8E887C] hover:border-white/20'
            }`}
          >
            <span className="block text-xs font-semibold">
              Cada uno su dato real
            </span>
            <span className="mt-1 block text-xs opacity-80">
              Cada inocente lee un dato distinto; el impostor inventa uno.
            </span>
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => onChange({ factMode: 'shared' })}
            className={`rounded-xl border p-3 text-left transition-colors ${
              readOnly ? 'cursor-default' : 'cursor-pointer'
            } ${
              settings.factMode === 'shared'
                ? 'border-[#D4AF37]/60 bg-[#D4AF37]/10 text-[#F7F3E8]'
                : 'border-white/10 bg-white/[0.02] text-[#8E887C] hover:border-white/20'
            }`}
          >
            <span className="block text-xs font-semibold">
              Mismo dato secreto
            </span>
            <span className="mt-1 block text-xs opacity-80">
              Todos los inocentes ven el mismo dato; el impostor finge saberlo.
            </span>
          </button>
        </div>
      </div>

      {/* Debate Timer & Live Wiki Archive */}
      <div className="space-y-4 border-t border-white/10 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium text-[#E8E2D5]">
            Temporizador de debate
          </span>
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0C0D10] p-1">
            {[0, 2, 3, 5].map((mins) => (
              <button
                key={mins}
                type="button"
                disabled={readOnly}
                onClick={() => onChange({ discussionMinutes: mins })}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  readOnly ? 'cursor-default' : 'cursor-pointer'
                } ${
                  settings.discussionMinutes === mins
                    ? 'bg-white/15 text-[#F7F3E8]'
                    : 'text-[#8E887C] hover:text-[#F7F3E8]'
                }`}
              >
                {mins === 0 ? 'Sin límite' : `${mins} min`}
              </button>
            ))}
          </div>
        </div>

        <label
          className={`flex items-start gap-3 rounded-xl border border-white/10 bg-[#0F1014] p-3.5 text-xs ${
            readOnly ? 'opacity-75' : 'cursor-pointer'
          }`}
        >
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.shortOnly}
            onChange={(e) => onChange({ shortOnly: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-[#D4AF37] rounded"
          />
          <div>
            <span className="block font-medium text-[#F7F3E8]">
              Solo datos cortos y directos (estilo fiesta con amigos)
            </span>
            <span className="mt-0.5 block text-[#9C968A]">
              Prioriza frases breves de 1 línea tipo récord absurdo o curiosidad
              rápida. Desactívalo para mezclar también historias largas.
            </span>
          </div>
        </label>

        <label
          className={`flex items-start gap-3 rounded-xl border border-white/10 bg-[#0F1014] p-3.5 text-xs ${
            readOnly ? 'opacity-75' : 'cursor-pointer'
          }`}
        >
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.useWikiArchive}
            onChange={(e) => onChange({ useWikiArchive: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-[#D4AF37] rounded"
          />
          <div>
            <span className="block font-medium text-[#F7F3E8]">
              Ampliar con efemérides reales de Wikipedia en vivo
            </span>
            <span className="mt-0.5 block text-[#9C968A]">
              Si está activo y tienes conexión, mezcla hechos históricos reales de
              Wikipedia ES además del archivo principal.
            </span>
          </div>
        </label>
      </div>
    </div>
  );
}
