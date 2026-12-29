import crypto from 'node:crypto';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Express } from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_RE = /^[A-Z0-9_-]{4,24}$/;
const MEMBER_ID_RE = /^[a-zA-Z0-9_.:-]{2,128}$/;

export const MAX_ROOM_SLOTS = 8;
const MAX_ACTIVE_ROOMS = 250;
const MAX_MESSAGES_PER_ROOM = 150;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 5000;
const RATE_MAX_EVENTS = 25;

export type PartyControlLock = 'host_only' | 'everyone';
export type PartyMessageKind = 'text' | 'gif' | 'sticker' | 'system';

export interface ServerWatchRoom {
  roomCode: string;
  hostUid: string;
  hostName: string;
  metaId: string;
  metaType: 'movie' | 'series';
  title: string;
  poster?: string;
  background?: string;
  episodeId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  playbackStatus: 'playing' | 'paused';
  positionSeconds: number;
  playbackRate: number;
  stateUpdatedAtMs: number;
  controlLock: PartyControlLock;
  active: boolean;
}

export interface ServerWatchParticipant {
  roomCode: string;
  uid: string;
  name: string;
  initials: string;
  color: string;
  role: 'host' | 'guest';
  ready: boolean;
  joinedAtMs: number;
  lastSeenMs: number;
}

export interface ServerPartyMessage {
  id: string;
  roomCode: string;
  senderUid: string;
  user: string;
  initials: string;
  color: string;
  kind: PartyMessageKind;
  text: string;
  mediaUrl?: string;
  stickerId?: string;
  replyToId?: string;
  replyToUser?: string;
  replyToPreview?: string;
  reactions: Record<string, string[]>;
  time: string;
  videoTimestampSec?: number;
  createdAtMs: number;
}

interface InternalParticipant extends ServerWatchParticipant {
  memberToken: string;
}

interface InternalRoom {
  doc: ServerWatchRoom;
  participants: Map<string, InternalParticipant>;
  messages: ServerPartyMessage[];
  sockets: Set<PartySocket>;
  lastActivityMs: number;
}

interface PartySocket extends WebSocket {
  isAlive?: boolean;
  roomCode?: string;
  memberUid?: string;
  memberToken?: string;
  rateTimestamps?: number[];
}

const globalPartyStore = globalThis as typeof globalThis & {
  __animixWatchPartyRooms?: Map<string, InternalRoom>;
  __animixWatchPartyCleanupTimer?: ReturnType<typeof setInterval>;
};

const rooms = (globalPartyStore.__animixWatchPartyRooms ??= new Map<string, InternalRoom>());

function formatClockHHMM(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function makeMessageId(prefix = 'msg'): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function makeRoomCode(): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[bytes[i]! % CODE_CHARS.length]!;
    }
    if (!rooms.has(code)) return code;
  }
  return `AMX${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 24);
  return ROOM_CODE_RE.test(clean) ? clean : null;
}

function sanitizeMemberId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().slice(0, 128);
  return MEMBER_ID_RE.test(clean) ? clean : null;
}

function cleanStr(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen);
}

function cleanOptionalStr(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim().slice(0, maxLen);
  return v.length > 0 ? v : undefined;
}

function cleanSafeUrl(raw: unknown, maxLen = 600): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > maxLen) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return trimmed;
  } catch {
    return undefined;
  }
}

function cleanColor(raw: unknown): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.trim())) {
    return raw.trim();
  }
  return '#E52338';
}

function clampPosition(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(86400, n));
}

function clampRate(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0.25, Math.min(3.0, n));
}

function isTokenEqual(expected: string, candidate: unknown): boolean {
  if (typeof candidate !== 'string' || candidate.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(candidate, 'utf8'));
  } catch {
    return false;
  }
}

function publicParticipants(room: InternalRoom): ServerWatchParticipant[] {
  return Array.from(room.participants.values())
    .map(({ memberToken: _secret, ...pub }) => pub)
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === 'host' ? -1 : 1;
      return a.joinedAtMs - b.joinedAtMs;
    });
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // socket closing
    }
  }
}

function broadcast(room: InternalRoom, payload: unknown): void {
  const raw = JSON.stringify(payload);
  for (const sock of room.sockets) {
    if (sock.readyState === WebSocket.OPEN) {
      try {
        sock.send(raw);
      } catch {
        // ignore broken socket
      }
    }
  }
}

function appendSystemMessage(room: InternalRoom, participant: ServerWatchParticipant, text: string): ServerPartyMessage {
  const msg: ServerPartyMessage = {
    id: makeMessageId('sys'),
    roomCode: room.doc.roomCode,
    senderUid: participant.uid,
    user: participant.name,
    initials: participant.initials,
    color: participant.color,
    kind: 'system',
    text: text.slice(0, 300),
    reactions: {},
    time: formatClockHHMM(),
    createdAtMs: Date.now(),
  };
  room.messages.push(msg);
  if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
    room.messages.splice(0, room.messages.length - MAX_MESSAGES_PER_ROOM);
  }
  return msg;
}

function cleanupExpiredRooms(): void {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const expired = now - room.lastActivityMs > ROOM_TTL_MS;
    const closedAndEmpty = !room.doc.active && room.sockets.size === 0 && now - room.lastActivityMs > 10 * 60 * 1000;
    if (expired || closedAndEmpty) {
      for (const sock of room.sockets) {
        try {
          sock.close();
        } catch {
          // ignore
        }
      }
      rooms.delete(code);
    }
  }
}

function enforceRoomCap(): void {
  if (rooms.size < MAX_ACTIVE_ROOMS) return;
  const oldest = Array.from(rooms.entries()).sort((a, b) => a[1].lastActivityMs - b[1].lastActivityMs)[0];
  if (oldest) {
    rooms.delete(oldest[0]);
  }
}

function checkRateLimit(ws: PartySocket): boolean {
  const now = Date.now();
  const list = (ws.rateTimestamps ??= []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (list.length >= RATE_MAX_EVENTS) {
    ws.rateTimestamps = list;
    return false;
  }
  list.push(now);
  ws.rateTimestamps = list;
  return true;
}

interface MediaPayload {
  metaId?: unknown;
  metaType?: unknown;
  title?: unknown;
  poster?: unknown;
  background?: unknown;
  episodeId?: unknown;
  seasonNumber?: unknown;
  episodeNumber?: unknown;
  episodeTitle?: unknown;
}

interface MemberPayload {
  uid?: unknown;
  name?: unknown;
  initials?: unknown;
  color?: unknown;
  memberToken?: unknown;
}

function createRoomInternal(
  member: MemberPayload,
  media: MediaPayload,
  controlLockRaw: unknown,
): { room: InternalRoom; host: InternalParticipant } {
  cleanupExpiredRooms();
  enforceRoomCap();

  const roomCode = makeRoomCode();
  const hostUid = sanitizeMemberId(member.uid) ?? `guest_${crypto.randomBytes(6).toString('hex')}`;
  const hostName = cleanStr(member.name, 60, 'Anfitrião') || 'Anfitrião';
  const initials = (cleanStr(member.initials, 4) || hostName.slice(0, 2)).toUpperCase();
  const color = cleanColor(member.color);
  const controlLock: PartyControlLock = controlLockRaw === 'everyone' ? 'everyone' : 'host_only';
  const nowMs = Date.now();

  const doc: ServerWatchRoom = {
    roomCode,
    hostUid,
    hostName: hostName.slice(0, 80),
    metaId: cleanStr(media.metaId, 128, 'unknown'),
    metaType: media.metaType === 'movie' ? 'movie' : 'series',
    title: cleanStr(media.title, 200, 'Anime'),
    poster: cleanSafeUrl(media.poster, 500),
    background: cleanSafeUrl(media.background, 500),
    episodeId: cleanOptionalStr(media.episodeId, 128),
    seasonNumber:
      typeof media.seasonNumber === 'number' && Number.isFinite(media.seasonNumber)
        ? Math.max(0, Math.min(200, Math.floor(media.seasonNumber)))
        : undefined,
    episodeNumber:
      typeof media.episodeNumber === 'number' && Number.isFinite(media.episodeNumber)
        ? Math.max(0, Math.min(5000, Math.floor(media.episodeNumber)))
        : undefined,
    episodeTitle: cleanOptionalStr(media.episodeTitle, 200),
    playbackStatus: 'paused',
    positionSeconds: 0,
    playbackRate: 1,
    stateUpdatedAtMs: nowMs,
    controlLock,
    active: true,
  };

  const host: InternalParticipant = {
    roomCode,
    uid: hostUid,
    name: hostName,
    initials,
    color,
    role: 'host',
    ready: true,
    joinedAtMs: nowMs,
    lastSeenMs: nowMs,
    memberToken: crypto.randomBytes(16).toString('hex'),
  };

  const room: InternalRoom = {
    doc,
    participants: new Map([[hostUid, host]]),
    messages: [],
    sockets: new Set(),
    lastActivityMs: nowMs,
  };

  appendSystemMessage(room, host, `${hostName} criou a sala para ${doc.title}.`);
  rooms.set(roomCode, room);

  return { room, host };
}

function detachSocketFromRoom(ws: PartySocket): void {
  if (!ws.roomCode) return;
  const room = rooms.get(ws.roomCode);
  if (room) {
    room.sockets.delete(ws);
    if (ws.memberUid) {
      const p = room.participants.get(ws.memberUid);
      if (p) {
        p.lastSeenMs = Date.now();
      }
    }
  }
  ws.roomCode = undefined;
}

function resolveAuthorizedMember(
  ws: PartySocket,
  candidateToken?: unknown,
): { room: InternalRoom; member: InternalParticipant } | null {
  if (!ws.roomCode || !ws.memberUid) return null;
  const room = rooms.get(ws.roomCode);
  if (!room) return null;
  const member = room.participants.get(ws.memberUid);
  if (!member) return null;
  const tok = candidateToken !== undefined ? candidateToken : ws.memberToken;
  if (!isTokenEqual(member.memberToken, tok)) return null;
  return { room, member };
}

export function registerWatchPartyRoutes(app: Express): void {
  app.get('/api/party/health', (_req, res) => {
    cleanupExpiredRooms();
    res.json({
      ok: true,
      engine: 'animix-ws',
      wsPath: '/ws/party',
      activeRooms: Array.from(rooms.values()).filter((r) => r.doc.active).length,
      maxSlots: MAX_ROOM_SLOTS,
    });
  });

  app.get('/api/party/rooms/:code', (req, res) => {
    cleanupExpiredRooms();
    const code = sanitizeRoomCode(req.params['code']);
    if (!code) {
      res.status(400).json({ error: 'Código de sala inválido.' });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: `Sala ${code} não encontrada.` });
      return;
    }
    res.json({
      room: room.doc,
      participantCount: room.participants.size,
      maxSlots: MAX_ROOM_SLOTS,
    });
  });

  app.post('/api/party/rooms', (req, res) => {
    const body = (req.body ?? {}) as {
      member?: MemberPayload;
      media?: MediaPayload;
      controlLock?: unknown;
    };
    const { room, host } = createRoomInternal(body.member ?? {}, body.media ?? {}, body.controlLock);
    res.status(201).json({
      room: room.doc,
      participants: publicParticipants(room),
      messages: room.messages,
      memberUid: host.uid,
      memberToken: host.memberToken,
    });
  });
}

export function attachWatchPartyWebSocket(server: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on('upgrade', (req: IncomingMessage, socket, head) => {
    try {
      const host = req.headers.host || 'localhost:3000';
      const url = new URL(req.url || '/', `http://${host}`);
      if (url.pathname !== '/ws/party') return;

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  if (!globalPartyStore.__animixWatchPartyCleanupTimer) {
    globalPartyStore.__animixWatchPartyCleanupTimer = setInterval(() => {
      cleanupExpiredRooms();
      for (const client of wss.clients) {
        const sock = client as PartySocket;
        if (sock.isAlive === false) {
          sock.terminate();
          continue;
        }
        sock.isAlive = false;
        try {
          sock.ping();
        } catch {
          sock.terminate();
        }
      }
    }, 30_000);
    globalPartyStore.__animixWatchPartyCleanupTimer.unref?.();
  }

  wss.on('connection', (rawWs: WebSocket) => {
    const ws = rawWs as PartySocket;
    ws.isAlive = true;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    sendJson(ws, { type: 'party:connected', serverTimeMs: Date.now() });

    ws.on('message', (data) => {
      if (!checkRateLimit(ws)) {
        sendJson(ws, { type: 'party:error', error: 'Muitas ações seguidas. Aguarde um instante.' });
        return;
      }

      let msg: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(data.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg['type'] === 'string' ? msg['type'] : '';
      const requestId = typeof msg['requestId'] === 'string' ? msg['requestId'].slice(0, 64) : undefined;

      if (type === 'party:ping') {
        sendJson(ws, { type: 'party:pong', serverTimeMs: Date.now(), requestId });
        return;
      }

      if (type === 'party:create') {
        detachSocketFromRoom(ws);
        const { room, host } = createRoomInternal(
          (msg['member'] as MemberPayload) ?? {},
          (msg['media'] as MediaPayload) ?? {},
          msg['controlLock'],
        );
        ws.roomCode = room.doc.roomCode;
        ws.memberUid = host.uid;
        ws.memberToken = host.memberToken;
        room.sockets.add(ws);

        sendJson(ws, {
          type: 'party:init',
          requestId,
          room: room.doc,
          participants: publicParticipants(room),
          messages: room.messages,
          memberUid: host.uid,
          memberToken: host.memberToken,
        });
        return;
      }

      if (type === 'party:join') {
        const code = sanitizeRoomCode(msg['roomCode']);
        if (!code) {
          sendJson(ws, { type: 'party:error', requestId, error: 'Código de sala inválido.' });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'party:error',
            requestId,
            code: 'ROOM_NOT_FOUND',
            error: `Sala ${code} não encontrada. Confira o código e tente novamente.`,
          });
          return;
        }
        if (!room.doc.active) {
          sendJson(ws, {
            type: 'party:error',
            requestId,
            code: 'ROOM_CLOSED',
            error: `A sala ${code} já foi encerrada pelo anfitrião.`,
          });
          return;
        }

        const memberInput = (msg['member'] as MemberPayload) ?? {};
        const reqUid = sanitizeMemberId(memberInput.uid) ?? `guest_${crypto.randomBytes(6).toString('hex')}`;
        const existing = room.participants.get(reqUid);
        const memberName = cleanStr(memberInput.name, 60, 'Amigo') || 'Amigo';
        const initials = (cleanStr(memberInput.initials, 4) || memberName.slice(0, 2)).toUpperCase();
        const color = cleanColor(memberInput.color);
        const nowMs = Date.now();

        let participant: InternalParticipant;
        let isNewMember = false;

        if (existing) {
          if (!isTokenEqual(existing.memberToken, memberInput.memberToken)) {
            const guestUid = `${reqUid}_${crypto.randomBytes(3).toString('hex')}`.slice(0, 128);
            if (room.participants.size >= MAX_ROOM_SLOTS) {
              sendJson(ws, {
                type: 'party:error',
                requestId,
                code: 'ROOM_FULL',
                error: `Esta sala atingiu o limite de ${MAX_ROOM_SLOTS} participantes.`,
              });
              return;
            }
            participant = {
              roomCode: code,
              uid: guestUid,
              name: memberName,
              initials,
              color,
              role: 'guest',
              ready: false,
              joinedAtMs: nowMs,
              lastSeenMs: nowMs,
              memberToken: crypto.randomBytes(16).toString('hex'),
            };
            room.participants.set(guestUid, participant);
            isNewMember = true;
          } else {
            existing.name = memberName;
            existing.initials = initials;
            existing.color = color;
            existing.lastSeenMs = nowMs;
            participant = existing;
          }
        } else {
          if (room.participants.size >= MAX_ROOM_SLOTS) {
            sendJson(ws, {
              type: 'party:error',
              requestId,
              code: 'ROOM_FULL',
              error: `Esta sala atingiu o limite de ${MAX_ROOM_SLOTS} participantes.`,
            });
            return;
          }
          participant = {
            roomCode: code,
            uid: reqUid,
            name: memberName,
            initials,
            color,
            role: 'guest',
            ready: false,
            joinedAtMs: nowMs,
            lastSeenMs: nowMs,
            memberToken: crypto.randomBytes(16).toString('hex'),
          };
          room.participants.set(reqUid, participant);
          isNewMember = true;
        }

        detachSocketFromRoom(ws);
        ws.roomCode = code;
        ws.memberUid = participant.uid;
        ws.memberToken = participant.memberToken;
        room.sockets.add(ws);
        room.lastActivityMs = nowMs;

        const { memberToken: _tok, ...publicMember } = participant;
        let sysMsg: ServerPartyMessage | undefined;
        if (isNewMember) {
          sysMsg = appendSystemMessage(room, publicMember, `${memberName} entrou na sala.`);
        }

        sendJson(ws, {
          type: 'party:init',
          requestId,
          room: room.doc,
          participants: publicParticipants(room),
          messages: room.messages,
          memberUid: participant.uid,
          memberToken: participant.memberToken,
        });

        broadcast(room, {
          type: 'party:participants',
          roomCode: code,
          participants: publicParticipants(room),
        });
        if (sysMsg) {
          broadcast(room, { type: 'party:message', message: sysMsg });
        }
        return;
      }

      const authCtx = resolveAuthorizedMember(ws, msg['memberToken']);
      if (!authCtx) {
        sendJson(ws, { type: 'party:error', requestId, error: 'Sessão da sala inválida ou expirada.' });
        return;
      }
      const { room, member } = authCtx;
      const nowMs = Date.now();
      member.lastSeenMs = nowMs;
      room.lastActivityMs = nowMs;

      if (type === 'party:leave') {
        const wasHost = member.role === 'host';
        room.participants.delete(member.uid);
        const { memberToken: _tok, ...pub } = member;
        const sysMsg = appendSystemMessage(room, pub, `${member.name} saiu da sala.`);
        detachSocketFromRoom(ws);
        ws.memberUid = undefined;
        ws.memberToken = undefined;

        if (wasHost && room.participants.size > 0) {
          const nextHost = Array.from(room.participants.values()).sort((a, b) => a.joinedAtMs - b.joinedAtMs)[0];
          if (nextHost) {
            nextHost.role = 'host';
            room.doc.hostUid = nextHost.uid;
            room.doc.hostName = nextHost.name;
            broadcast(room, { type: 'party:room', room: room.doc });
            const promoMsg = appendSystemMessage(
              room,
              { ...nextHost },
              `${nextHost.name} agora é o anfitrião da sala.`,
            );
            broadcast(room, { type: 'party:message', message: promoMsg });
          }
        }

        broadcast(room, {
          type: 'party:participants',
          roomCode: room.doc.roomCode,
          participants: publicParticipants(room),
        });
        broadcast(room, { type: 'party:message', message: sysMsg });
        return;
      }

      if (type === 'party:close') {
        if (member.role !== 'host') {
          sendJson(ws, { type: 'party:error', requestId, error: 'Apenas o anfitrião pode encerrar a sala.' });
          return;
        }
        room.doc.active = false;
        room.doc.playbackStatus = 'paused';
        room.doc.stateUpdatedAtMs = nowMs;
        broadcast(room, { type: 'party:closed', roomCode: room.doc.roomCode, room: room.doc });
        for (const sock of Array.from(room.sockets)) {
          sock.roomCode = undefined;
        }
        room.sockets.clear();
        return;
      }

      if (type === 'party:playback') {
        if (!room.doc.active) return;
        const canControl = member.role === 'host' || room.doc.controlLock === 'everyone';
        if (!canControl) {
          sendJson(ws, { type: 'party:error', requestId, error: 'Apenas o anfitrião controla a reprodução.' });
          return;
        }
        room.doc.playbackStatus = msg['playbackStatus'] === 'playing' ? 'playing' : 'paused';
        room.doc.positionSeconds = clampPosition(msg['positionSeconds']);
        if (msg['playbackRate'] !== undefined) {
          room.doc.playbackRate = clampRate(msg['playbackRate']);
        }
        room.doc.stateUpdatedAtMs = nowMs;
        broadcast(room, { type: 'party:room', room: room.doc, byUid: member.uid });
        return;
      }

      if (type === 'party:media') {
        if (member.role !== 'host') {
          sendJson(ws, { type: 'party:error', requestId, error: 'Apenas o anfitrião pode trocar o episódio.' });
          return;
        }
        const media = (msg['media'] as MediaPayload) ?? {};
        room.doc.metaId = cleanStr(media.metaId, 128, room.doc.metaId);
        room.doc.metaType = media.metaType === 'movie' ? 'movie' : 'series';
        room.doc.title = cleanStr(media.title, 200, room.doc.title);
        room.doc.poster = cleanSafeUrl(media.poster, 500) ?? room.doc.poster;
        room.doc.background = cleanSafeUrl(media.background, 500) ?? room.doc.background;
        room.doc.episodeId = cleanOptionalStr(media.episodeId, 128);
        room.doc.seasonNumber =
          typeof media.seasonNumber === 'number' && Number.isFinite(media.seasonNumber)
            ? Math.max(0, Math.min(200, Math.floor(media.seasonNumber)))
            : undefined;
        room.doc.episodeNumber =
          typeof media.episodeNumber === 'number' && Number.isFinite(media.episodeNumber)
            ? Math.max(0, Math.min(5000, Math.floor(media.episodeNumber)))
            : undefined;
        room.doc.episodeTitle = cleanOptionalStr(media.episodeTitle, 200);
        room.doc.playbackStatus = 'paused';
        room.doc.positionSeconds = 0;
        room.doc.stateUpdatedAtMs = nowMs;
        broadcast(room, { type: 'party:room', room: room.doc, byUid: member.uid });
        return;
      }

      if (type === 'party:control_lock') {
        if (member.role !== 'host') {
          sendJson(ws, { type: 'party:error', requestId, error: 'Apenas o anfitrião pode alterar permissões.' });
          return;
        }
        room.doc.controlLock = msg['controlLock'] === 'everyone' ? 'everyone' : 'host_only';
        broadcast(room, { type: 'party:room', room: room.doc, byUid: member.uid });
        return;
      }

      if (type === 'party:ready') {
        member.ready = Boolean(msg['ready']);
        broadcast(room, {
          type: 'party:participants',
          roomCode: room.doc.roomCode,
          participants: publicParticipants(room),
        });
        return;
      }

      if (type === 'party:message') {
        const input = (msg['message'] as Record<string, unknown>) ?? {};
        const kindRaw = input['kind'];
        const kind: PartyMessageKind =
          kindRaw === 'gif' || kindRaw === 'sticker' || kindRaw === 'text' ? kindRaw : 'text';
        const text = cleanStr(input['text'], 600);
        if (kind === 'text' && !text) return;

        let mediaUrl: string | undefined;
        if (kind === 'gif') {
          mediaUrl = cleanSafeUrl(input['mediaUrl'], 600);
          if (!mediaUrl) {
            sendJson(ws, { type: 'party:error', requestId, error: 'Link de GIF inválido (use https://).' });
            return;
          }
        }

        const replyRaw = input['replyTo'] as Record<string, unknown> | undefined;
        const msgObj: ServerPartyMessage = {
          id: makeMessageId('msg'),
          roomCode: room.doc.roomCode,
          senderUid: member.uid,
          user: member.name,
          initials: member.initials,
          color: member.color,
          kind,
          text,
          mediaUrl,
          stickerId: cleanOptionalStr(input['stickerId'], 64),
          replyToId: replyRaw ? cleanOptionalStr(replyRaw['id'], 128) : undefined,
          replyToUser: replyRaw ? cleanOptionalStr(replyRaw['user'], 60) : undefined,
          replyToPreview: replyRaw ? cleanOptionalStr(replyRaw['preview'], 120) : undefined,
          reactions: {},
          time: formatClockHHMM(),
          videoTimestampSec:
            typeof input['videoTimestampSec'] === 'number' && Number.isFinite(input['videoTimestampSec'])
              ? Math.max(0, Math.floor(input['videoTimestampSec']))
              : undefined,
          createdAtMs: nowMs,
        };
        room.messages.push(msgObj);
        if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
          room.messages.splice(0, room.messages.length - MAX_MESSAGES_PER_ROOM);
        }
        broadcast(room, { type: 'party:message', message: msgObj });
        return;
      }

      if (type === 'party:react') {
        const messageId = cleanOptionalStr(msg['messageId'], 128);
        const emoji = cleanOptionalStr(msg['emoji'], 16);
        if (!messageId || !emoji) return;
        const target = room.messages.find((m) => m.id === messageId);
        if (!target) return;

        const currentList = target.reactions[emoji] ?? [];
        const has = currentList.includes(member.uid);
        const nextList = has
          ? currentList.filter((uid) => uid !== member.uid)
          : [...currentList, member.uid].slice(0, MAX_ROOM_SLOTS);
        if (nextList.length === 0) {
          delete target.reactions[emoji];
        } else if (Object.keys(target.reactions).length < 12 || emoji in target.reactions) {
          target.reactions[emoji] = nextList;
        }
        broadcast(room, {
          type: 'party:message_updated',
          messageId: target.id,
          reactions: target.reactions,
        });
        return;
      }

      if (type === 'party:delete_message') {
        const messageId = cleanOptionalStr(msg['messageId'], 128);
        if (!messageId) return;
        const idx = room.messages.findIndex((m) => m.id === messageId);
        if (idx === -1) return;
        const target = room.messages[idx]!;
        if (target.senderUid !== member.uid && member.role !== 'host') {
          sendJson(ws, { type: 'party:error', requestId, error: 'Sem permissão para apagar esta mensagem.' });
          return;
        }
        room.messages.splice(idx, 1);
        broadcast(room, { type: 'party:message_deleted', messageId });
        return;
      }

      if (type === 'party:heartbeat') {
        member.lastSeenMs = nowMs;
      }
    });

    ws.on('close', () => {
      detachSocketFromRoom(ws);
    });

    ws.on('error', () => {
      detachSocketFromRoom(ws);
    });
  });
}
