export type CategoryId = 'historia' | 'humor_negro' | 'humor' | 'curiosidades';

export type ImpostorMode = 'random' | 'fixed';

export type FactDistributionMode = 'individual' | 'shared';

export type GamePhase =
  | 'LOBBY'
  | 'REVEAL'
  | 'DISCUSSION'
  | 'VOTING'
  | 'VOTE_RESULTS'
  | 'RESULTS';

export interface FactItem {
  id: string;
  category: CategoryId;
  text: string;
  context: string;
  source?: string;
}

export interface RoomSettings {
  categories: CategoryId[];
  impostorMode: ImpostorMode;
  fixedImpostorCount: number;
  includeZeroImpostors: boolean;
  includeAllImpostors: boolean;
  factMode: FactDistributionMode;
  discussionMinutes: number; // 0 = sin límite
  useWikiArchive: boolean;
  shortOnly: boolean;
}

export interface PlayerCardSecret {
  role: 'innocent' | 'impostor';
  fact: FactItem | null;
  roundCategoryLabel: string;
  factMode: FactDistributionMode;
}

export interface PublicPlayer {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  hasViewedCard: boolean;
  hasVoted: boolean;
  alive: boolean;
  eliminatedAtMeeting: number | null;
}

export interface VoteBreakdownEntry {
  targetId: string; // playerId or 'SKIP'
  targetName: string;
  voterNames: string[];
  count: number;
}

export interface MeetingVoteSummary {
  meetingNumber: number;
  ejectedPlayerId: string | null;
  ejectedPlayerName: string | null;
  ejectedWasImpostor: boolean | null;
  outcomeReason: 'EJECTED' | 'SKIPPED' | 'TIE';
  skipVoterNames: string[];
  breakdown: VoteBreakdownEntry[];
  aliveCountAfter: number;
  gameEnded: boolean;
  winner: 'innocents' | 'impostors' | null;
}

export interface RevealedPlayerResult {
  id: string;
  name: string;
  role: 'innocent' | 'impostor';
  fact: FactItem | null;
  votesReceived: number;
  votedForId: string | null; // playerId or 'SKIP' or 'NO_IMPOSTOR'
  alive?: boolean;
  eliminatedAtMeeting?: number | null;
}

export interface OnlineRoomSnapshot {
  code: string;
  phase: GamePhase;
  roundNumber: number;
  meetingNumber: number;
  hostId: string;
  myPlayerId: string;
  settings: RoomSettings;
  players: PublicPlayer[];
  myCard: PlayerCardSecret | null;
  starterPlayerName: string | null;
  roundCategorySummary: string;
  discussionEndsAt: number | null;
  lastVoteSummary: MeetingVoteSummary | null;
  results: {
    winner: 'innocents' | 'impostors' | 'none' | null;
    impostorCount: number;
    impostorNames: string[];
    noImpostorVotes: number;
    aliveImpostorsRemaining: number;
    aliveInnocentsRemaining: number;
    players: RevealedPlayerResult[];
    mostVotedId: string | null;
    outcomeLabel: string;
  } | null;
}

export const CATEGORY_META: Record<
  CategoryId,
  { label: string; shortDesc: string; accent: string }
> = {
  historia: {
    label: 'Historia',
    shortDesc: 'Guerras absurdas, monarcas excéntricos e hitos olvidados',
    accent: '#D4AF37',
  },
  humor_negro: {
    label: 'Humor Negro',
    shortDesc: 'Ironías fatales, costumbres macabras y medicina de pesadilla',
    accent: '#C93B3B',
  },
  humor: {
    label: 'Humor',
    shortDesc: 'Leyes ridículas, desastres cómicos y anécdotas inverosímiles',
    accent: '#E09F3E',
  },
  curiosidades: {
    label: 'Curiosidades',
    shortDesc: 'Ciencia extrema, biología rara y enigmas cotidianos',
    accent: '#2D9D78',
  },
};

export const MAX_PLAYERS = 10;
export const MIN_PLAYERS = 2;
