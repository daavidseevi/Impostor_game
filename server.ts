import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import type {
  CategoryId,
  GamePhase,
  MeetingVoteSummary,
  OnlineRoomSnapshot,
  PlayerCardSecret,
  RevealedPlayerResult,
  RoomSettings,
  VoteBreakdownEntry,
} from './src/types/game.ts';
import { MAX_PLAYERS, MIN_PLAYERS } from './src/types/game.ts';
import { ALL_LOCAL_FACTS, getFactsPool } from './src/data/factsVault.ts';
import { dealRoundCards, secureRandomInt } from './src/utils/gameLogic.ts';
import { getCachedWikiFacts, harvestWikiFacts } from './server/wikiArchive.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ServerPlayer {
  id: string;
  name: string;
  secretToken: string;
  connected: boolean;
  hasViewedCard: boolean;
  voteTargetId: string | null; // playerId or 'SKIP'
  alive: boolean;
  eliminatedAtMeeting: number | null;
  socket: WebSocket | null;
}

interface ServerRoom {
  code: string;
  phase: GamePhase;
  roundNumber: number;
  meetingNumber: number;
  hostId: string;
  settings: RoomSettings;
  players: ServerPlayer[];
  seenFactIds: Set<string>;
  currentCards: Record<string, PlayerCardSecret>;
  currentImpostorCount: number;
  starterPlayerName: string | null;
  roundCategorySummary: string;
  discussionEndsAt: number | null;
  lastVoteSummary: MeetingVoteSummary | null;
  results: OnlineRoomSnapshot['results'];
  lastActivityAt: number;
}

const rooms = new Map<string, ServerRoom>();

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

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[secureRandomInt(chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Jugador';
  const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 22);
  return trimmed.length > 0 ? trimmed : 'Jugador';
}

function sanitizeSettings(
  current: RoomSettings,
  patch: Partial<RoomSettings>,
  playerCount: number
): RoomSettings {
  const validCategories: CategoryId[] = [
    'historia',
    'humor_negro',
    'humor',
    'curiosidades',
  ];
  let categories = current.categories;
  if (Array.isArray(patch.categories)) {
    const filtered = patch.categories.filter((c): c is CategoryId =>
      validCategories.includes(c)
    );
    if (filtered.length > 0) {
      categories = Array.from(new Set(filtered));
    }
  }

  const impostorMode =
    patch.impostorMode === 'fixed' || patch.impostorMode === 'random'
      ? patch.impostorMode
      : current.impostorMode;

  const maxAllowed = Math.max(1, playerCount);
  const fixedImpostorCount =
    typeof patch.fixedImpostorCount === 'number'
      ? Math.max(0, Math.min(maxAllowed, Math.floor(patch.fixedImpostorCount)))
      : Math.min(maxAllowed, current.fixedImpostorCount);

  const factMode =
    patch.factMode === 'individual' || patch.factMode === 'shared'
      ? patch.factMode
      : current.factMode;

  const discussionMinutes =
    typeof patch.discussionMinutes === 'number'
      ? Math.max(0, Math.min(15, Math.floor(patch.discussionMinutes)))
      : current.discussionMinutes;

  return {
    categories,
    impostorMode,
    fixedImpostorCount,
    includeZeroImpostors:
      typeof patch.includeZeroImpostors === 'boolean'
        ? patch.includeZeroImpostors
        : current.includeZeroImpostors,
    includeAllImpostors:
      typeof patch.includeAllImpostors === 'boolean'
        ? patch.includeAllImpostors
        : current.includeAllImpostors,
    factMode,
    discussionMinutes,
    useWikiArchive:
      typeof patch.useWikiArchive === 'boolean'
        ? patch.useWikiArchive
        : current.useWikiArchive,
    shortOnly:
      typeof patch.shortOnly === 'boolean'
        ? patch.shortOnly
        : current.shortOnly,
  };
}

function buildSnapshotForPlayer(
  room: ServerRoom,
  playerId: string
): OnlineRoomSnapshot {
  return {
    code: room.code,
    phase: room.phase,
    roundNumber: room.roundNumber,
    meetingNumber: room.meetingNumber,
    hostId: room.hostId,
    myPlayerId: playerId,
    settings: room.settings,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === room.hostId,
      connected: p.connected,
      hasViewedCard: p.hasViewedCard,
      hasVoted: p.voteTargetId !== null,
      alive: p.alive,
      eliminatedAtMeeting: p.eliminatedAtMeeting,
    })),
    myCard: room.currentCards[playerId] ?? null,
    starterPlayerName: room.starterPlayerName,
    roundCategorySummary: room.roundCategorySummary,
    discussionEndsAt: room.discussionEndsAt,
    lastVoteSummary:
      room.phase === 'VOTE_RESULTS' || room.phase === 'RESULTS'
        ? room.lastVoteSummary
        : null,
    results: room.phase === 'RESULTS' ? room.results : null,
  };
}

function sendJson(socket: WebSocket | null, payload: unknown) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcastRoomState(room: ServerRoom) {
  room.lastActivityAt = Date.now();
  for (const player of room.players) {
    if (player.socket && player.socket.readyState === WebSocket.OPEN) {
      sendJson(player.socket, {
        type: 'room:state',
        payload: buildSnapshotForPlayer(room, player.id),
      });
    }
  }
}

function finalizeOnlineGameResults(
  room: ServerRoom,
  winner: 'innocents' | 'impostors' | 'none' | null,
  outcomeLabel: string,
  lastVoteCounts: Record<string, number> = {},
  mostVotedId: string | null = null
) {
  const impostorPlayers = room.players.filter(
    (p) => room.currentCards[p.id]?.role === 'impostor'
  );
  const aliveImpostorsRemaining = room.players.filter(
    (p) => p.alive && room.currentCards[p.id]?.role === 'impostor'
  ).length;
  const aliveInnocentsRemaining = room.players.filter(
    (p) => p.alive && room.currentCards[p.id]?.role === 'innocent'
  ).length;

  const revealedPlayers: RevealedPlayerResult[] = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    role: room.currentCards[p.id]?.role ?? 'innocent',
    fact: room.currentCards[p.id]?.fact ?? null,
    votesReceived: lastVoteCounts[p.id] || 0,
    votedForId: p.voteTargetId,
    alive: p.alive,
    eliminatedAtMeeting: p.eliminatedAtMeeting,
  }));

  room.results = {
    winner,
    impostorCount: impostorPlayers.length,
    impostorNames: impostorPlayers.map((p) => p.name),
    noImpostorVotes: 0,
    aliveImpostorsRemaining,
    aliveInnocentsRemaining,
    players: revealedPlayers,
    mostVotedId,
    outcomeLabel,
  };
  room.phase = 'RESULTS';
  room.discussionEndsAt = null;
}

function resolveAmongUsVote(room: ServerRoom) {
  const aliveBefore = room.players.filter((p) => p.alive);
  const aliveIdsBefore = new Set(aliveBefore.map((p) => p.id));

  const voterNamesByTarget: Record<string, string[]> = {};
  const voteCounts: Record<string, number> = {};
  const skipVoterNames: string[] = [];

  for (const candidate of aliveBefore) {
    voterNamesByTarget[candidate.id] = [];
    voteCounts[candidate.id] = 0;
  }

  for (const voter of aliveBefore) {
    if (voter.voteTargetId === 'SKIP') {
      skipVoterNames.push(voter.name);
    } else if (voter.voteTargetId && aliveIdsBefore.has(voter.voteTargetId)) {
      voterNamesByTarget[voter.voteTargetId].push(voter.name);
      voteCounts[voter.voteTargetId] += 1;
    }
  }

  const breakdown: VoteBreakdownEntry[] = aliveBefore
    .map((candidate) => ({
      targetId: candidate.id,
      targetName: candidate.name,
      voterNames: voterNamesByTarget[candidate.id] || [],
      count: voteCounts[candidate.id] || 0,
    }))
    .sort((a, b) => b.count - a.count);

  if (skipVoterNames.length > 0) {
    breakdown.push({
      targetId: 'SKIP',
      targetName: 'Saltar voto',
      voterNames: skipVoterNames,
      count: skipVoterNames.length,
    });
  }

  let topScore = skipVoterNames.length;
  for (const count of Object.values(voteCounts)) {
    if (count > topScore) {
      topScore = count;
    }
  }

  const topWinners: string[] = [];
  if (topScore > 0) {
    for (const [id, count] of Object.entries(voteCounts)) {
      if (count === topScore) topWinners.push(id);
    }
    if (skipVoterNames.length === topScore) {
      topWinners.push('SKIP');
    }
  }

  let outcomeReason: 'EJECTED' | 'SKIPPED' | 'TIE' = 'TIE';
  let ejectedPlayer: ServerPlayer | null = null;

  if (topScore === 0 || topWinners.length !== 1) {
    outcomeReason = 'TIE';
  } else if (topWinners[0] === 'SKIP') {
    outcomeReason = 'SKIPPED';
  } else {
    outcomeReason = 'EJECTED';
    ejectedPlayer =
      room.players.find((p) => p.id === topWinners[0] && p.alive) ?? null;
    if (ejectedPlayer) {
      ejectedPlayer.alive = false;
      ejectedPlayer.eliminatedAtMeeting = room.meetingNumber;
    }
  }

  const aliveAfter = room.players.filter((p) => p.alive);
  const aliveImpostors = aliveAfter.filter(
    (p) => room.currentCards[p.id]?.role === 'impostor'
  );
  const aliveInnocents = aliveAfter.filter(
    (p) => room.currentCards[p.id]?.role === 'innocent'
  );

  let gameEnded = false;
  let winner: 'innocents' | 'impostors' | null = null;
  let outcomeLabel = '';

  if (room.currentImpostorCount === 0) {
    if (!ejectedPlayer) {
      gameEnded = true;
      winner = 'innocents';
      outcomeLabel = '¡No había ningún impostor! Ganan los inocentes';
    } else if (aliveInnocents.length <= 1) {
      gameEnded = true;
      winner = 'innocents';
      outcomeLabel = 'No había impostores, pero cayeron en la paranoia';
    }
  } else {
    if (aliveImpostors.length === 0) {
      gameEnded = true;
      winner = 'innocents';
      outcomeLabel =
        room.currentImpostorCount === 1
          ? '¡Ganan los inocentes! Expulsasteis al impostor'
          : '¡Ganan los inocentes! Todos los impostores fueron expulsados';
    } else if (aliveImpostors.length >= aliveInnocents.length) {
      gameEnded = true;
      winner = 'impostors';
      outcomeLabel =
        '¡Ganan los impostores! Igualan o superan en número a los inocentes';
    }
  }

  const ejectedWasImpostor = ejectedPlayer
    ? room.currentCards[ejectedPlayer.id]?.role === 'impostor'
    : null;

  room.lastVoteSummary = {
    meetingNumber: room.meetingNumber,
    ejectedPlayerId: ejectedPlayer?.id ?? null,
    ejectedPlayerName: ejectedPlayer?.name ?? null,
    ejectedWasImpostor,
    outcomeReason,
    skipVoterNames,
    breakdown,
    aliveCountAfter: aliveAfter.length,
    gameEnded,
    winner,
  };

  if (gameEnded) {
    finalizeOnlineGameResults(
      room,
      winner,
      outcomeLabel,
      voteCounts,
      ejectedPlayer?.id ?? null
    );
  } else {
    room.phase = 'VOTE_RESULTS';
    room.discussionEndsAt = null;
  }
}

// Periodic cleanup for abandoned rooms (2 hours idle)
setInterval(() => {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [code, room] of rooms.entries()) {
    if (room.lastActivityAt < cutoff) {
      rooms.delete(code);
    }
  }
}, 10 * 60 * 1000);

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/archive/stats', (_req, res) => {
    const counts = {
      historia: ALL_LOCAL_FACTS.filter((f) => f.category === 'historia').length,
      humor_negro: ALL_LOCAL_FACTS.filter((f) => f.category === 'humor_negro')
        .length,
      humor: ALL_LOCAL_FACTS.filter((f) => f.category === 'humor').length,
      curiosidades: ALL_LOCAL_FACTS.filter(
        (f) => f.category === 'curiosidades'
      ).length,
      wikiCached: getCachedWikiFacts().length,
    };
    res.json({
      totalLocal: ALL_LOCAL_FACTS.length,
      ...counts,
    });
  });

  app.get('/api/archive/wiki-facts', async (_req, res) => {
    const facts = await harvestWikiFacts(15);
    res.json({ facts });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let attachedRoomCode: string | null = null;
    let attachedPlayerId: string | null = null;

    const detachFromRoom = (removeCompletely: boolean) => {
      if (!attachedRoomCode || !attachedPlayerId) return;
      const room = rooms.get(attachedRoomCode);
      if (!room) return;

      const idx = room.players.findIndex((p) => p.id === attachedPlayerId);
      if (idx === -1) return;

      if (removeCompletely) {
        room.players.splice(idx, 1);
        if (room.players.length === 0) {
          rooms.delete(room.code);
          attachedRoomCode = null;
          attachedPlayerId = null;
          return;
        }
        if (room.hostId === attachedPlayerId) {
          const nextHost =
            room.players.find((p) => p.connected) ?? room.players[0];
          room.hostId = nextHost.id;
        }
        if (room.settings.fixedImpostorCount > room.players.length) {
          room.settings.fixedImpostorCount = room.players.length;
        }
        if (room.phase === 'VOTING') {
          const aliveConnected = room.players.filter((p) => p.alive && p.connected);
          if (
            aliveConnected.length > 0 &&
            aliveConnected.every((p) => p.voteTargetId !== null)
          ) {
            resolveAmongUsVote(room);
          }
        }
      } else {
        room.players[idx].connected = false;
        room.players[idx].socket = null;
      }

      broadcastRoomState(room);
      if (removeCompletely) {
        attachedRoomCode = null;
        attachedPlayerId = null;
      }
    };

    ws.on('message', async (raw) => {
      let msg: { type?: string; payload?: Record<string, unknown> };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const type = msg.type;
      const payload = msg.payload || {};

      if (type === 'room:create') {
        detachFromRoom(true);
        const code = generateRoomCode();
        const playerId = generateId('p');
        const secretToken = generateId('tok');
        const playerName = sanitizeName(payload.name);

        const room: ServerRoom = {
          code,
          phase: 'LOBBY',
          roundNumber: 0,
          meetingNumber: 1,
          hostId: playerId,
          settings: sanitizeSettings(
            DEFAULT_SETTINGS,
            (payload.settings as Partial<RoomSettings>) || {},
            1
          ),
          players: [
            {
              id: playerId,
              name: playerName,
              secretToken,
              connected: true,
              hasViewedCard: false,
              voteTargetId: null,
              alive: true,
              eliminatedAtMeeting: null,
              socket: ws,
            },
          ],
          seenFactIds: new Set<string>(),
          currentCards: {},
          currentImpostorCount: 0,
          starterPlayerName: null,
          roundCategorySummary: '',
          discussionEndsAt: null,
          lastVoteSummary: null,
          results: null,
          lastActivityAt: Date.now(),
        };

        rooms.set(code, room);
        attachedRoomCode = code;
        attachedPlayerId = playerId;

        sendJson(ws, {
          type: 'session:joined',
          payload: { code, playerId, secretToken },
        });
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:join') {
        const code =
          typeof payload.code === 'string'
            ? payload.code.trim().toUpperCase()
            : '';
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'room:error',
            payload: { message: 'No existe ninguna sala con ese código.' },
          });
          return;
        }

        // Check reconnection via secretToken first
        const secretTokenInput =
          typeof payload.secretToken === 'string' ? payload.secretToken : '';
        if (secretTokenInput) {
          const existing = room.players.find(
            (p) => p.secretToken === secretTokenInput
          );
          if (existing) {
            existing.connected = true;
            existing.socket = ws;
            attachedRoomCode = room.code;
            attachedPlayerId = existing.id;
            sendJson(ws, {
              type: 'session:joined',
              payload: {
                code: room.code,
                playerId: existing.id,
                secretToken: existing.secretToken,
              },
            });
            broadcastRoomState(room);
            return;
          }
        }

        if (room.players.length >= MAX_PLAYERS) {
          sendJson(ws, {
            type: 'room:error',
            payload: {
              message: `La sala está llena (máximo ${MAX_PLAYERS} jugadores).`,
            },
          });
          return;
        }

        if (room.phase !== 'LOBBY') {
          sendJson(ws, {
            type: 'room:error',
            payload: {
              message:
                'La partida ya está en curso. Espera a que vuelvan a la sala.',
            },
          });
          return;
        }

        detachFromRoom(true);

        const baseName = sanitizeName(payload.name);
        let finalName = baseName;
        let suffix = 2;
        while (
          room.players.some(
            (p) => p.name.toLowerCase() === finalName.toLowerCase()
          )
        ) {
          finalName = `${baseName} ${suffix++}`;
        }

        const playerId = generateId('p');
        const secretToken = generateId('tok');
        room.players.push({
          id: playerId,
          name: finalName,
          secretToken,
          connected: true,
          hasViewedCard: false,
          voteTargetId: null,
          alive: true,
          eliminatedAtMeeting: null,
          socket: ws,
        });

        attachedRoomCode = room.code;
        attachedPlayerId = playerId;

        sendJson(ws, {
          type: 'session:joined',
          payload: { code: room.code, playerId, secretToken },
        });
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:reconnect') {
        const code =
          typeof payload.code === 'string'
            ? payload.code.trim().toUpperCase()
            : '';
        const token =
          typeof payload.secretToken === 'string' ? payload.secretToken : '';
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'room:error',
            payload: { message: 'La sala ya no está activa.' },
          });
          return;
        }
        const existing = room.players.find((p) => p.secretToken === token);
        if (!existing) {
          sendJson(ws, {
            type: 'room:error',
            payload: { message: 'Tu sesión en esta sala expiró.' },
          });
          return;
        }
        existing.connected = true;
        existing.socket = ws;
        attachedRoomCode = room.code;
        attachedPlayerId = existing.id;
        sendJson(ws, {
          type: 'session:joined',
          payload: {
            code: room.code,
            playerId: existing.id,
            secretToken: existing.secretToken,
          },
        });
        broadcastRoomState(room);
        return;
      }

      // All subsequent events require an attached room and player
      if (!attachedRoomCode || !attachedPlayerId) return;
      const room = rooms.get(attachedRoomCode);
      if (!room) return;

      if (type === 'room:leave') {
        detachFromRoom(true);
        return;
      }

      if (type === 'room:update_settings') {
        if (room.hostId !== attachedPlayerId || room.phase !== 'LOBBY') return;
        room.settings = sanitizeSettings(
          room.settings,
          payload as Partial<RoomSettings>,
          room.players.length
        );
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:kick') {
        if (room.hostId !== attachedPlayerId || room.phase !== 'LOBBY') return;
        const targetId =
          typeof payload.targetPlayerId === 'string'
            ? payload.targetPlayerId
            : '';
        if (!targetId || targetId === room.hostId) return;
        const idx = room.players.findIndex((p) => p.id === targetId);
        if (idx === -1) return;
        const [removed] = room.players.splice(idx, 1);
        sendJson(removed.socket, {
          type: 'room:kicked',
          payload: { message: 'El anfitrión te ha retirado de la sala.' },
        });
        if (room.settings.fixedImpostorCount > room.players.length) {
          room.settings.fixedImpostorCount = room.players.length;
        }
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:start_round') {
        if (room.hostId !== attachedPlayerId) return;
        if (room.players.length < MIN_PLAYERS) {
          sendJson(ws, {
            type: 'room:error',
            payload: {
              message: `Se necesitan al menos ${MIN_PLAYERS} jugadores para empezar.`,
            },
          });
          return;
        }

        const extraFacts = room.settings.useWikiArchive
          ? await harvestWikiFacts(15)
          : [];
        const pool = getFactsPool(
          room.settings.categories,
          extraFacts,
          room.settings.shortOnly
        );

        const dealt = dealRoundCards(
          room.players.map((p) => p.id),
          room.settings,
          pool,
          room.seenFactIds
        );

        for (const fid of dealt.usedFactIds) {
          room.seenFactIds.add(fid);
        }
        // Reset seen cache if nearly exhausted
        if (room.seenFactIds.size > pool.length - room.players.length) {
          room.seenFactIds.clear();
        }

        room.roundNumber += 1;
        room.meetingNumber = 1;
        room.phase = 'REVEAL';
        room.currentCards = dealt.cardsByPlayerId;
        room.currentImpostorCount = dealt.impostorCount;
        room.roundCategorySummary = dealt.roundCategoryLabel;
        room.lastVoteSummary = null;
        room.results = null;
        room.discussionEndsAt = null;
        room.starterPlayerName =
          room.players[secureRandomInt(room.players.length)].name;

        for (const p of room.players) {
          p.hasViewedCard = false;
          p.voteTargetId = null;
          p.alive = true;
          p.eliminatedAtMeeting = null;
        }

        broadcastRoomState(room);
        return;
      }

      if (type === 'player:card_viewed') {
        if (room.phase !== 'REVEAL') return;
        const player = room.players.find((p) => p.id === attachedPlayerId);
        if (!player) return;
        player.hasViewedCard = true;
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:start_discussion') {
        if (room.hostId !== attachedPlayerId || room.phase !== 'REVEAL') return;
        room.phase = 'DISCUSSION';
        room.discussionEndsAt =
          room.settings.discussionMinutes > 0
            ? Date.now() + room.settings.discussionMinutes * 60 * 1000
            : null;
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:start_voting') {
        if (room.hostId !== attachedPlayerId) return;
        if (room.phase !== 'DISCUSSION' && room.phase !== 'REVEAL') return;
        room.phase = 'VOTING';
        room.discussionEndsAt = null;
        for (const p of room.players) {
          p.voteTargetId = null;
        }
        broadcastRoomState(room);
        return;
      }

      if (type === 'player:vote') {
        if (room.phase !== 'VOTING') return;
        const player = room.players.find((p) => p.id === attachedPlayerId);
        if (!player || !player.alive) return;
        const targetId =
          typeof payload.targetId === 'string' ? payload.targetId : '';
        const isValid =
          targetId === 'SKIP' ||
          room.players.some((p) => p.id === targetId && p.alive);
        if (!isValid) return;

        player.voteTargetId = targetId;

        const aliveConnected = room.players.filter((p) => p.alive && p.connected);
        const allConnectedVoted =
          aliveConnected.length > 0 &&
          aliveConnected.every((p) => p.voteTargetId !== null);

        if (allConnectedVoted) {
          resolveAmongUsVote(room);
        }
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:close_voting') {
        if (room.hostId !== attachedPlayerId || room.phase !== 'VOTING') return;
        resolveAmongUsVote(room);
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:next_discussion') {
        if (room.hostId !== attachedPlayerId || room.phase !== 'VOTE_RESULTS') {
          return;
        }
        const alivePlayers = room.players.filter((p) => p.alive);
        if (alivePlayers.length === 0) return;

        room.meetingNumber += 1;
        for (const p of room.players) {
          p.voteTargetId = null;
        }
        room.starterPlayerName =
          alivePlayers[secureRandomInt(alivePlayers.length)].name;
        room.phase = 'DISCUSSION';
        room.discussionEndsAt =
          room.settings.discussionMinutes > 0
            ? Date.now() + room.settings.discussionMinutes * 60 * 1000
            : null;
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:reveal_results') {
        if (room.hostId !== attachedPlayerId) return;
        finalizeOnlineGameResults(
          room,
          null,
          'Identidad revelada por el anfitrión'
        );
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:return_lobby') {
        if (room.hostId !== attachedPlayerId) return;
        room.phase = 'LOBBY';
        room.meetingNumber = 1;
        room.lastVoteSummary = null;
        room.results = null;
        room.discussionEndsAt = null;
        room.currentCards = {};
        for (const p of room.players) {
          p.hasViewedCard = false;
          p.voteTargetId = null;
          p.alive = true;
          p.eliminatedAtMeeting = null;
        }
        broadcastRoomState(room);
      }
    });

    ws.on('close', () => {
      detachFromRoom(false);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    app.use((_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    });
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`El Impostor server running on http://0.0.0.0:${port}`);
  });
}

startServer();
