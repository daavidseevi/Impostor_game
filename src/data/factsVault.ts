import type { CategoryId, FactItem } from '../types/game.ts';
import { FACTS_HISTORIA } from './factsHistoria.ts';
import { FACTS_HUMOR_NEGRO } from './factsHumorNegro.ts';
import { FACTS_HUMOR } from './factsHumor.ts';
import { FACTS_CURIOSIDADES } from './factsCuriosidades.ts';
import { FACTS_HISTORIA_SHORT } from './factsHistoriaShort.ts';
import { FACTS_HUMOR_NEGRO_SHORT } from './factsHumorNegroShort.ts';
import { FACTS_HUMOR_SHORT } from './factsHumorShort.ts';
import { FACTS_CURIOSIDADES_SHORT } from './factsCuriosidadesShort.ts';
import { FACTS_PARTY_MEGA } from './factsPartyMega.ts';
import { FACTS_EXTRA_HUMOR_1 } from './factsExtraHumor1.ts';
import { FACTS_EXTRA_HUMOR_2 } from './factsExtraHumor2.ts';
import { FACTS_EXTRA_CURIO_1 } from './factsExtraCurio1.ts';
import { FACTS_EXTRA_CURIO_2 } from './factsExtraCurio2.ts';
import { FACTS_EXTRA_HIST_1 } from './factsExtraHist1.ts';
import { FACTS_EXTRA_HIST_2 } from './factsExtraHist2.ts';
import { FACTS_EXTRA_NEGRO_1 } from './factsExtraNegro1.ts';
import { FACTS_EXTRA_NEGRO_2 } from './factsExtraNegro2.ts';
import { FACTS_EXTRA_RANDOM_1 } from './factsExtraRandom1.ts';
import { FACTS_EXTRA_RANDOM_2 } from './factsExtraRandom2.ts';

export const ALL_LOCAL_FACTS: FactItem[] = [
  ...FACTS_HISTORIA_SHORT,
  ...FACTS_HUMOR_NEGRO_SHORT,
  ...FACTS_HUMOR_SHORT,
  ...FACTS_CURIOSIDADES_SHORT,
  ...FACTS_PARTY_MEGA,
  ...FACTS_EXTRA_HUMOR_1,
  ...FACTS_EXTRA_HUMOR_2,
  ...FACTS_EXTRA_CURIO_1,
  ...FACTS_EXTRA_CURIO_2,
  ...FACTS_EXTRA_HIST_1,
  ...FACTS_EXTRA_HIST_2,
  ...FACTS_EXTRA_NEGRO_1,
  ...FACTS_EXTRA_NEGRO_2,
  ...FACTS_EXTRA_RANDOM_1,
  ...FACTS_EXTRA_RANDOM_2,
  ...FACTS_HISTORIA,
  ...FACTS_HUMOR_NEGRO,
  ...FACTS_HUMOR,
  ...FACTS_CURIOSIDADES,
];

export const FACTS_BY_CATEGORY: Record<CategoryId, FactItem[]> = {
  historia: ALL_LOCAL_FACTS.filter((f) => f.category === 'historia'),
  humor_negro: ALL_LOCAL_FACTS.filter((f) => f.category === 'humor_negro'),
  humor: ALL_LOCAL_FACTS.filter((f) => f.category === 'humor'),
  curiosidades: ALL_LOCAL_FACTS.filter((f) => f.category === 'curiosidades'),
};

export function getFactsPool(
  categories: CategoryId[],
  extraFacts: FactItem[] = [],
  shortOnly = false
): FactItem[] {
  const allowed = new Set<CategoryId>(
    categories.length > 0
      ? categories
      : ['historia', 'humor_negro', 'humor', 'curiosidades']
  );

  const combined = [...ALL_LOCAL_FACTS, ...extraFacts].filter((f) =>
    allowed.has(f.category)
  );

  if (!shortOnly) return combined;
  const shortFiltered = combined.filter((f) => f.text.length <= 165);
  return shortFiltered.length >= 20 ? shortFiltered : combined;
}
