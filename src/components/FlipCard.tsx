import { useState } from 'react';
import { Eye, RotateCw, ShieldAlert, CheckCircle2 } from 'lucide-react';
import type { PlayerCardSecret } from '../types/game.ts';
import { CATEGORY_META } from '../types/game.ts';

interface FlipCardProps {
  playerName: string;
  card: PlayerCardSecret;
  isFlipped: boolean;
  onFlipChange: (flipped: boolean) => void;
}

const FRONT_TOP_LEFT = [
  'Carta confidencial',
  'Prohibido mirar de reojo',
  'Alto secreto de mesa',
  'Pacto de silencio',
  'No mires la del vecino',
];

const IMPOSTOR_HEADLINES = [
  'Te toca mentir sin pestañear',
  'A vender humo profesional',
  'Miente con toda tu cara',
  'Improvisa o te cazan',
  'Activa la cara de póker',
];

const IMPOSTOR_TIPS = [
  'Truco: suelta un año concreto y un país al azar. Nadie comprueba las fechas en voz alta.',
  'Truco: cuenta la mentira aburrido y serio; si te ríes tú primero, estás muerto.',
  'Truco: di "me suena muchísimo haberlo visto en un documental" y mira fijamente a otro.',
  'Truco: no des demasiados detalles; cuanto más corta la trola, menos huecos tiene.',
  'Truco: acusa rápido a alguien que dude antes de que empiecen a mirarte a ti.',
];

const INNOCENT_INDIVIDUAL_NOTES = [
  'Pasó de verdad aunque parezca inventado a las tres de la mañana. Cuéntalo convencido y caza al mentiroso.',
  'Es 100 % verídico, por absurdo que suene. No te rías al leerlo o pensarán que te lo estás inventando.',
  'Dato real certificado. Suéltalo con naturalidad de sabelotodo y observa quién empieza a sudar.',
  'Aunque parezca una troleada, es cierto. Cuéntalo sin dudar y busca caras de improvisación.',
];

const INNOCENT_SHARED_NOTES = [
  'Todos los inocentes tenéis este mismo dato. Lanza guiños finos sin regalárselo al impostor.',
  'Mismo dato para los inocentes: demuestra que lo tienes sin explicarlo demasiado claro.',
  'Compartís secreto: atentos a quién asiente tarde o suelta una barbaridad inventada.',
];

function hashPick(seed: string, length: number): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % length;
}

export function FlipCard({
  playerName,
  card,
  isFlipped,
  onFlipChange,
}: FlipCardProps) {
  const [imgError, setImgError] = useState(false);
  const isImpostor = card.role === 'impostor';
  const categoryInfo = card.fact ? CATEGORY_META[card.fact.category] : null;
  const seed = `${playerName}|${card.fact?.id ?? card.roundCategoryLabel}|${card.role}|${card.factMode}`;

  const frontLeftLabel = FRONT_TOP_LEFT[hashPick(seed + 'f', FRONT_TOP_LEFT.length)];
  const impostorHeadline =
    IMPOSTOR_HEADLINES[hashPick(seed + 'ih', IMPOSTOR_HEADLINES.length)];
  const impostorTip = IMPOSTOR_TIPS[hashPick(seed + 'it', IMPOSTOR_TIPS.length)];
  const innocentNote =
    card.factMode === 'shared'
      ? INNOCENT_SHARED_NOTES[hashPick(seed + 'is', INNOCENT_SHARED_NOTES.length)]
      : INNOCENT_INDIVIDUAL_NOTES[
          hashPick(seed + 'ii', INNOCENT_INDIVIDUAL_NOTES.length)
        ];

  return (
    <div className="card-perspective mx-auto w-full max-w-[380px]">
      <button
        type="button"
        onClick={() => onFlipChange(!isFlipped)}
        aria-label={
          isFlipped
            ? 'Ocultar carta'
            : `Voltear carta de ${playerName}`
        }
        className={`card-inner block min-h-[468px] w-full text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37] cursor-pointer ${
          isFlipped ? 'is-flipped' : ''
        }`}
      >
        {/* FRONT (FACE DOWN) */}
        <div className="card-face overflow-hidden rounded-2xl border border-[#D4AF37]/40 bg-[#121318] shadow-2xl">
          {!imgError ? (
            <img
              src="/src/assets/images/card_back_crest_1795689484236.jpg"
              alt="Dorso de carta confidencial"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="absolute inset-0 h-full w-full scale-[1.18] object-cover opacity-85 transition-transform duration-500"
            />
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,#25221B_0%,#111216_75%)]" />
          )}

          {/* Measured contrast scrim */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#090A0D]/95 via-[#090A0D]/35 to-[#090A0D]/70" />

          <div className="relative flex h-full min-h-[468px] flex-col justify-between p-6">
            <div className="flex items-center justify-between text-xs text-[#D6C7A3]">
              <span>{frontLeftLabel}</span>
              <span className="font-mono-tabular text-[#D4AF37]">Solo para tus ojos</span>
            </div>

            <div className="my-auto flex flex-col items-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#D4AF37]/50 bg-[#0C0D10]/80 backdrop-blur-sm">
                <Eye className="h-5 w-5 text-[#D4AF37]" />
              </div>
              <p className="text-xs tracking-wide text-[#C9C1B2]">Turno secreto de</p>
              <h3 className="mt-1 font-display text-3xl font-bold text-[#F7F3E8] text-balance">
                {playerName}
              </h3>
            </div>

            <div className="flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/35 bg-[#0C0D10]/85 px-4 py-3 text-sm font-medium text-[#F3E5AB] backdrop-blur-sm">
              <RotateCw className="h-4 w-4 text-[#D4AF37]" />
              <span>Toca la carta para voltear</span>
            </div>
          </div>
        </div>

        {/* BACK (FACE UP — REVEALED ROLE & FACT) */}
        <div
          className={`card-face card-face-back overflow-hidden rounded-2xl shadow-2xl ${
            isImpostor
              ? 'border border-[#C93B3B]/60 bg-[#1B0D10] text-[#F7F3E8]'
              : 'border border-[#D4AF37]/55 bg-[#F6F1E5] text-[#171512]'
          }`}
        >
          <div className="flex h-full min-h-[468px] flex-col justify-between p-6 sm:p-7">
            {/* Top metadata (unboxed text with dot separator) */}
            <div
              className={`flex items-center justify-between border-b pb-3.5 text-xs font-medium ${
                isImpostor
                  ? 'border-[#C93B3B]/30 text-[#E59898]'
                  : 'border-[#171512]/12 text-[#5C5549]'
              }`}
            >
              <span className="flex items-center gap-1.5">
                {isImpostor ? (
                  <ShieldAlert className="h-3.5 w-3.5 text-[#E55353]" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#1A6B4E]" />
                )}
                <span>{isImpostor ? 'Impostor' : 'Dato real'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {categoryInfo ? categoryInfo.label : card.roundCategoryLabel}
                </span>
              </span>
              <span className="truncate max-w-[120px]">{playerName}</span>
            </div>

            {/* Center Content */}
            {isImpostor ? (
              <div className="my-auto space-y-4 py-4">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-[#E56B6B]">
                    Eres el impostor
                  </p>
                  <h3 className="mt-1 font-display text-3xl font-bold leading-tight text-[#FFF6F6] text-balance">
                    {impostorHeadline}
                  </h3>
                </div>

                <p className="text-[15px] leading-relaxed text-[#E7D5D5]">
                  {card.factMode === 'shared'
                    ? 'Todos los demás tienen exactamente el mismo dato real. Escucha qué dicen, asiente como si lo supieras desde niño o invéntate algo de esta temática.'
                    : 'No tienes dato real. Suelta un dato raro, histórico o absurdo que suene 100 % verídico y defiéndelo a muerte aunque nadie se lo crea.'}
                </p>

                <div className="space-y-1.5 rounded-xl border border-[#C93B3B]/30 bg-black/30 p-3.5 text-xs text-[#DFB8B8]">
                  <p>
                    <span className="font-semibold text-[#F7D7D7]">
                      Temática de la ronda:{' '}
                    </span>
                    {card.roundCategoryLabel}
                  </p>
                  <p className="text-[#D4A7A7]">{impostorTip}</p>
                </div>
              </div>
            ) : (
              <div className="my-auto space-y-4 py-4">
                <p
                  className={`font-display font-semibold leading-snug text-[#171512] ${
                    (card.fact?.text.length ?? 0) <= 145
                      ? 'text-[22px] sm:text-[24px]'
                      : 'text-[18px] sm:text-[20px]'
                  }`}
                >
                  “{card.fact?.text ?? 'Dato real disponible.'}”
                </p>

                {card.fact?.context && (
                  <p className="text-xs font-medium text-[#5E574B]">
                    Referencia · {card.fact.context}
                  </p>
                )}

                <div className="rounded-xl border border-[#171512]/10 bg-[#ECE5D5] p-3 text-xs leading-relaxed text-[#3E3930]">
                  {innocentNote}
                </div>
              </div>
            )}

            {/* Bottom hint */}
            <div
              className={`flex items-center justify-center gap-2 border-t pt-3.5 text-xs ${
                isImpostor
                  ? 'border-[#C93B3B]/25 text-[#CFA6A6]'
                  : 'border-[#171512]/12 text-[#6B6356]'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Toca la carta para esconderla antes de que miren</span>
            </div>
          </div>
        </div>
      </button>
    </div>
  );
}
