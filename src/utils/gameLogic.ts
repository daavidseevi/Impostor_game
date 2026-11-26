import type {
  CategoryId,
  FactItem,
  PlayerCardSecret,
  RoomSettings,
} from '../types/game.ts';
import { CATEGORY_META } from '../types/game.ts';

export function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let val = 0;
    do {
      globalThis.crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= limit);
    return val % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Computes the list of allowed impostor counts when random mode is enabled.
 * By default: [0, 1, 2, ..., playerCount], each with exact uniform probability 1/(N+1).
 */
export function getRandomImpostorOutcomes(
  playerCount: number,
  includeZero: boolean,
  includeAll: boolean
): number[] {
  const min = includeZero ? 0 : 1;
  const max = includeAll ? playerCount : Math.max(min, playerCount - 1);
  const outcomes: number[] = [];
  for (let k = min; k <= max; k++) {
    outcomes.push(k);
  }
  return outcomes.length > 0 ? outcomes : [1];
}

export function chooseImpostorCount(
  playerCount: number,
  settings: RoomSettings
): number {
  if (settings.impostorMode === 'fixed') {
    return Math.max(0, Math.min(playerCount, settings.fixedImpostorCount));
  }
  const outcomes = getRandomImpostorOutcomes(
    playerCount,
    settings.includeZeroImpostors,
    settings.includeAllImpostors
  );
  return outcomes[secureRandomInt(outcomes.length)];
}

export function formatCategoriesLabel(categories: CategoryId[]): string {
  if (categories.length === 0) return 'Todas las temáticas';
  return categories.map((c) => CATEGORY_META[c].label).join(' · ');
}

export interface AssignedRoundData {
  impostorCount: number;
  cardsByPlayerId: Record<string, PlayerCardSecret>;
  usedFactIds: string[];
  roundCategoryLabel: string;
}

export function dealRoundCards(
  playerIds: string[],
  settings: RoomSettings,
  pool: FactItem[],
  seenFactIds: Set<string>
): AssignedRoundData {
  const count = playerIds.length;
  const impostorCount = chooseImpostorCount(count, settings);

  // Shuffle player IDs to select impostors fairly
  const shuffledIds = shuffleArray(playerIds);
  const impostorSet = new Set(shuffledIds.slice(0, impostorCount));

  // Filter unseen facts first; if exhausted, allow resetting from pool
  let available = pool.filter((f) => !seenFactIds.has(f.id));
  if (available.length < count) {
    available = [...pool];
  }
  const shuffledFacts = shuffleArray(available);

  const usedFactIds: string[] = [];
  const cardsByPlayerId: Record<string, PlayerCardSecret> = {};

  if (settings.factMode === 'shared') {
    const sharedFact = shuffledFacts[0] ?? null;
    if (sharedFact) usedFactIds.push(sharedFact.id);
    const roundCategoryLabel = sharedFact
      ? CATEGORY_META[sharedFact.category].label
      : formatCategoriesLabel(settings.categories);

    for (const pid of playerIds) {
      const isImp = impostorSet.has(pid);
      cardsByPlayerId[pid] = {
        role: isImp ? 'impostor' : 'innocent',
        fact: isImp ? null : sharedFact,
        roundCategoryLabel,
        factMode: 'shared',
      };
    }

    return {
      impostorCount,
      cardsByPlayerId,
      usedFactIds,
      roundCategoryLabel,
    };
  }

  // Default: 'individual' — each innocent player gets a unique real fact,
  // impostors must invent a plausible fact matching the round categories.
  const roundCategoryLabel = formatCategoriesLabel(settings.categories);
  let factCursor = 0;

  for (const pid of playerIds) {
    const isImp = impostorSet.has(pid);
    if (isImp) {
      cardsByPlayerId[pid] = {
        role: 'impostor',
        fact: null,
        roundCategoryLabel,
        factMode: 'individual',
      };
    } else {
      const fact =
        shuffledFacts[factCursor] ??
        shuffledFacts[factCursor % Math.max(1, shuffledFacts.length)] ??
        null;
      factCursor++;
      if (fact) usedFactIds.push(fact.id);
      cardsByPlayerId[pid] = {
        role: 'innocent',
        fact,
        roundCategoryLabel: fact
          ? CATEGORY_META[fact.category].label
          : roundCategoryLabel,
        factMode: 'individual',
      };
    }
  }

  return {
    impostorCount,
    cardsByPlayerId,
    usedFactIds,
    roundCategoryLabel,
  };
}
