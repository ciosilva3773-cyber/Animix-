import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  EpisodeVideo,
  MetaPreview,
  NuvioProfile,
  PartyControlLock,
  PartyMessage,
  PartyMessageKind,
  WatchRoomDoc,
  WatchRoomParticipant,
} from '../types/nuvio';
import { isSafeMediaUrl } from '../data/partyStickers';

const CLIENT_ID_KEY = 'animix_party_client_id_v1';
const CUSTOM_SERVER_URL_KEY = 'animix_party_server_url_v1';

export interface SendMessageInput {
  kind: PartyMessageKind;
  text: string;
  mediaUrl?: string;
  stickerId?: string;
  replyTo?: {
    id: string;
    user: string;
    preview: string;
  };
  videoTimestampSec?: number;
}

export interface WatchPartyMemberIdentity {
  uid: string;
  name: string;
  initials: string;
  color: string;
}

export interface WatchPartyHealth {
  ok: boolean;
  engine: string;
  activeRooms?: number;
  maxSlots?: number;
  endpoint: string;
  error?: string;
}

export function getOrCreateClientId(): string {
  try {
    const existing = window.localStorage.getItem(CLIENT_ID_KEY);
    if (existing && /^[a-zA-Z0-9_.:-]{4,64}$/.test(existing)) return existing;
    const next = `ax_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(CLIENT_ID_KEY, next);
    return next;
  } catch {
    return `ax_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function buildMemberIdentity(
  profile: NuvioProfile,
  cloudUser: User | null,
): WatchPartyMemberIdentity {
  const uid = cloudUser?.uid || getOrCreateClientId();
  const rawName = (
    profile.name && profile.name !== 'Você'
      ? profile.name
      : cloudUser?.displayName || profile.name || 'Otaku'
  ).trim();
  const name = rawName.slice(0, 60) || 'Otaku';
  const initials = (profile.initials || name.slice(0, 2)).slice(0, 2).toUpperCase();
  const color = (profile.avatarColorHex || '#E52338').slice(0, 24);
  return { uid, name, initials, color };
}

export function getCustomPartyServerUrl(): string {
  try {
    return (window.localStorage.getItem(CUSTOM_SERVER_URL_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setCustomPartyServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    try {
      window.localStorage.removeItem(CUSTOM_SERVER_URL_KEY);
    } catch {
      // ignore
    }
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'wss:' &&
      parsed.protocol !== 'ws:'
    ) {
      throw new Error('Use uma URL começando com https:// ou wss://.');
    }
    const clean = parsed.toString().replace(/\/+$/, '');
    window.localStorage.setItem(CUSTOM_SERVER_URL_KEY, clean);
    return clean;
  } catch {
    throw new Error('Endereço de servidor inválido. Use https://servidor.com ou wss://servidor.com/ws/party.');
  }
}

export function resolvePartyEndpoints(): { wsUrl: string; httpBase: string; isCustom: boolean } {
  const custom = getCustomPartyServerUrl();
  if (custom) {
    if (custom.startsWith('ws://') || custom.startsWith('wss://')) {
      const httpBase = custom.replace(/^ws/i, 'http').replace(/\/ws\/party\/?$/i, '');
      const wsUrl = /\/ws\/party\/?$/i.test(custom) ? custom : `${custom}/ws/party`;
      return { wsUrl, httpBase, isCustom: true };
    }
    const wsProto = custom.startsWith('https://') ? 'wss://' : 'ws://';
    const hostPart = custom.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    return {
      wsUrl: `${wsProto}${hostPart}/ws/party`,
      httpBase: custom.replace(/\/+$/, ''),
      isCustom: true,
    };
  }

  if (typeof window === 'undefined') {
    return { wsUrl: 'ws://localhost:3000/ws/party', httpBase: 'http://localhost:3000', isCustom: false };
  }

  const loc = window.location;
  const isHttps = loc.protocol === 'https:';
  const proto = isHttps ? 'wss:' : 'ws:';
  const baseProto = loc.protocol;
  const host = loc.host;
  const origin = loc.origin;

  const httpBase = origin && origin !== 'null' ? origin : `${baseProto}//${host}`;
  const wsUrl = `${proto}//${host}/ws/party`;
  return { wsUrl, httpBase, isCustom: false };
}

export async function checkPartyServerHealth(): Promise<WatchPartyHealth> {
  const custom = getCustomPartyServerUrl();
  if (custom) {
    const { httpBase, wsUrl } = resolvePartyEndpoints();
    try {
      const healthUrl = `${httpBase.replace(/\/+$/, '')}/api/party/health`;
      const resp = await fetch(healthUrl, {
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { ok?: boolean; engine?: string; activeRooms?: number };
        return {
          ok: Boolean(data.ok),
          engine: data.engine || 'custom-ws',
          activeRooms: data.activeRooms,
          endpoint: wsUrl,
        };
      }
    } catch {
      return {
        ok: false,
        engine: 'custom-ws',
        endpoint: wsUrl,
        error: 'Servidor personalizado não respondeu ao teste.',
      };
    }
  }

  // Tenta checar o endpoint local se estiver no navegador web preview
  if (typeof window !== 'undefined' && window.location.port === '3000') {
    try {
      const resp = await fetch('/api/party/health', {
        cache: 'no-store',
        signal: AbortSignal.timeout(2500),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { ok?: boolean; engine?: string; activeRooms?: number };
        return {
          ok: true,
          engine: data.engine || 'animix-ws',
          activeRooms: data.activeRooms,
          endpoint: `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/party`,
        };
      }
    } catch {
      // continua para o Firestore
    }
  }

  // Firestore oficial da nuvem Google (modo padrão com suporte nativo a Android, iOS e Web)
  return {
    ok: true,
    engine: 'Google Cloud Firestore',
    endpoint: 'Nuvem Oficial (Sincronização em Tempo Real)',
  };
}

export interface PartyClientHandlers {
  onConnectionChange: (status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting') => void;
  onRoomInit: (payload: {
    room: WatchRoomDoc;
    participants: WatchRoomParticipant[];
    messages: PartyMessage[];
    memberUid: string;
  }) => void;
  onRoomUpdate: (room: WatchRoomDoc, byUid?: string) => void;
  onRoomClosed: (room: WatchRoomDoc) => void;
  onParticipants: (participants: WatchRoomParticipant[]) => void;
  onMessage: (message: PartyMessage) => void;
  onMessageReactions: (messageId: string, reactions: Record<string, string[]>) => void;
  onMessageDeleted: (messageId: string) => void;
  onError: (error: string) => void;
}

interface PendingRequest {
  resolve: (msg: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: number;
}

function serializeMedia(meta: MetaPreview, episode?: EpisodeVideo) {
  return {
    metaId: meta.id,
    metaType: meta.type === 'movie' ? 'movie' : 'series',
    title: meta.name || 'Anime',
    poster: meta.poster,
    background: meta.background,
    episodeId: episode?.id,
    seasonNumber: episode?.season,
    episodeNumber: episode?.episode,
    episodeTitle: episode?.title,
  };
}

function cleanRoomCode(raw: string): string {
  const upper = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!upper) return '';
  if (upper.length === 6 && !upper.includes('-')) {
    return `${upper.slice(0, 3)}-${upper.slice(3)}`;
  }
  return upper.slice(0, 24);
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let p1 = '';
  let p2 = '';
  for (let i = 0; i < 3; i++) {
    p1 += chars[Math.floor(Math.random() * chars.length)];
    p2 += chars[Math.floor(Math.random() * chars.length)];
  }
  return `AMX-${p1}${p2}`;
}

function parseRoomDoc(data: Record<string, unknown>, code: string): WatchRoomDoc {
  return {
    roomCode: String(data.roomCode || code),
    hostUid: String(data.hostUid || ''),
    hostName: String(data.hostName || 'Anfitrião'),
    metaId: String(data.metaId || ''),
    metaType: data.metaType === 'movie' ? 'movie' : 'series',
    title: String(data.title || 'Anime'),
    poster: typeof data.poster === 'string' ? data.poster : undefined,
    background: typeof data.background === 'string' ? data.background : undefined,
    episodeId: typeof data.episodeId === 'string' ? data.episodeId : undefined,
    seasonNumber: typeof data.seasonNumber === 'number' ? data.seasonNumber : undefined,
    episodeNumber: typeof data.episodeNumber === 'number' ? data.episodeNumber : undefined,
    episodeTitle: typeof data.episodeTitle === 'string' ? data.episodeTitle : undefined,
    playbackStatus: data.playbackStatus === 'playing' ? 'playing' : 'paused',
    positionSeconds: Number(data.positionSeconds) || 0,
    playbackRate: Number(data.playbackRate) || 1,
    stateUpdatedAtMs: Number(data.stateUpdatedAtMs) || Date.now(),
    controlLock: data.controlLock === 'everyone' ? 'everyone' : 'host_only',
    active: data.active !== false,
  };
}

function parseParticipantDoc(data: Record<string, unknown>, uid: string): WatchRoomParticipant {
  return {
    roomCode: String(data.roomCode || ''),
    uid: String(data.uid || uid),
    name: String(data.name || 'Otaku'),
    initials: String(data.initials || 'OT'),
    color: String(data.color || '#E52338'),
    role: data.role === 'host' ? 'host' : 'guest',
    ready: Boolean(data.ready),
    joinedAtMs: Number(data.joinedAtMs) || Date.now(),
    lastSeenMs: Number(data.lastSeenMs) || Date.now(),
  };
}

function parseMessageDoc(data: Record<string, unknown>, id: string): PartyMessage {
  return {
    id: String(data.id || id),
    roomCode: typeof data.roomCode === 'string' ? data.roomCode : undefined,
    senderUid: String(data.senderUid || ''),
    user: String(data.user || 'Otaku'),
    initials: String(data.initials || 'OT'),
    color: String(data.color || '#E52338'),
    kind: (data.kind as PartyMessageKind) || 'text',
    text: String(data.text || ''),
    mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : undefined,
    stickerId: typeof data.stickerId === 'string' ? data.stickerId : undefined,
    replyToId: typeof data.replyToId === 'string' ? data.replyToId : undefined,
    replyToUser: typeof data.replyToUser === 'string' ? data.replyToUser : undefined,
    replyToPreview: typeof data.replyToPreview === 'string' ? data.replyToPreview : undefined,
    reactions: (data.reactions as Record<string, string[]>) || {},
    time: String(data.timeLabel || data.time || '00:00'),
    videoTimestampSec: typeof data.videoTimestampSec === 'number' ? data.videoTimestampSec : undefined,
    createdAtMs: Number(data.createdAtMs) || Date.now(),
  };
}

/**
 * Cliente Universal Watch Party do Animix.
 * Opera via Firebase Firestore por padrão (compatível com Android APK, iOS e Web sem servidor local),
 * ou chaveia para WebSocket se um servidor personalizado for configurado pelo usuário.
 */
export class WatchPartyClient {
  private ws: WebSocket | null = null;
  private connectPromise: Promise<void> | null = null;
  private pending = new Map<string, PendingRequest>();
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectAttempt = 0;
  private intentionallyClosed = false;

  private isFirestoreMode = true;
  private firestoreUnsubs: Unsubscribe[] = [];

  private activeRoomCode: string | null = null;
  private memberIdentity: WatchPartyMemberIdentity | null = null;
  private memberToken: string | null = null;

  constructor(private handlers: PartyClientHandlers) {
    const custom = getCustomPartyServerUrl();
    this.isFirestoreMode = !custom;
  }

  public setHandlers(handlers: PartyClientHandlers): void {
    this.handlers = handlers;
  }

  public getSessionMeta(): { roomCode: string | null; memberUid: string | null } {
    return {
      roomCode: this.activeRoomCode,
      memberUid: this.memberIdentity?.uid ?? null,
    };
  }

  public isConnected(): boolean {
    if (this.isFirestoreMode) return Boolean(this.activeRoomCode);
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  private makeRequestId(): string {
    return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private detachFirestoreListeners(): void {
    this.firestoreUnsubs.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // ignore
      }
    });
    this.firestoreUnsubs = [];
  }

  private attachFirestoreListeners(roomCode: string, _myUid: string): void {
    this.detachFirestoreListeners();

    // 1. Escuta mudanças em tempo real na sala
    const roomRef = doc(db, 'watchRooms', roomCode);
    const unsubRoom = onSnapshot(
      roomRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          this.handlers.onRoomClosed(parseRoomDoc({ roomCode, active: false }, roomCode));
          this.leaveRoom();
          return;
        }
        const data = snapshot.data() as Record<string, unknown>;
        if (data.active === false) {
          this.handlers.onRoomClosed(parseRoomDoc(data, roomCode));
          this.leaveRoom();
          return;
        }
        const updated = parseRoomDoc(data, roomCode);
        this.handlers.onRoomUpdate(updated);
      },
      (err) => {
        console.warn('Erro listener sala:', err);
      },
    );
    this.firestoreUnsubs.push(unsubRoom);

    // 2. Escuta mudanças na lista de participantes
    const participantsCol = collection(db, 'watchRooms', roomCode, 'participants');
    const unsubPart = onSnapshot(
      participantsCol,
      (snapshot) => {
        const list: WatchRoomParticipant[] = [];
        snapshot.forEach((d) => {
          list.push(parseParticipantDoc(d.data() as Record<string, unknown>, d.id));
        });
        this.handlers.onParticipants(list);
      },
      (err) => {
        console.warn('Erro listener participantes:', err);
      },
    );
    this.firestoreUnsubs.push(unsubPart);

    // 3. Escuta novas mensagens em tempo real
    const messagesCol = collection(db, 'watchRooms', roomCode, 'messages');
    const unsubMsg = onSnapshot(
      messagesCol,
      (snapshot) => {
        const msgs: PartyMessage[] = [];
        snapshot.forEach((d) => {
          msgs.push(parseMessageDoc(d.data() as Record<string, unknown>, d.id));
        });
        msgs.sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
        msgs.forEach((m) => {
          this.handlers.onMessage(m);
        });
      },
      (err) => {
        console.warn('Erro listener mensagens:', err);
      },
    );
    this.firestoreUnsubs.push(unsubMsg);
  }

  // ==========================================
  // Implementação WebSocket (Servidores Custom)
  // ==========================================
  private async ensureConnectedWs(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    if (this.connectPromise) return this.connectPromise;

    const { wsUrl } = resolvePartyEndpoints();
    this.handlers.onConnectionChange(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');

    this.connectPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch (err) {
        settled = true;
        this.connectPromise = null;
        reject(err instanceof Error ? err : new Error('Falha ao instanciar WebSocket.'));
        return;
      }

      const timeoutId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.connectPromise = null;
        try {
          socket.close();
        } catch {
          // ignore
        }
        reject(new Error('Tempo esgotado ao conectar com o servidor da sala.'));
      }, 7000);

      socket.onopen = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        this.ws = socket;
        this.connectPromise = null;
        this.reconnectAttempt = 0;
        this.handlers.onConnectionChange('connected');
        resolve();
      };

      socket.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeoutId);
          this.connectPromise = null;
          reject(new Error('Falha ao conectar com o servidor de assistir em grupo.'));
        }
      };

      socket.onclose = () => {
        this.ws = null;
        this.connectPromise = null;
        this.handlers.onConnectionChange('disconnected');
      };

      socket.onmessage = (event) => {
        try {
          const raw = typeof event.data === 'string' ? event.data : '';
          const data = JSON.parse(raw) as Record<string, unknown>;
          this.handleWsMessage(data);
        } catch {
          // ignore malformed frame
        }
      };
    });

    return this.connectPromise;
  }

  private handleWsMessage(data: Record<string, unknown>): void {
    const type = typeof data['type'] === 'string' ? data['type'] : '';
    const requestId = typeof data['requestId'] === 'string' ? data['requestId'] : undefined;

    if (requestId && this.pending.has(requestId)) {
      const entry = this.pending.get(requestId)!;
      this.pending.delete(requestId);
      window.clearTimeout(entry.timer);
      if (type === 'party:error') {
        entry.reject(new Error(String(data['error'] || 'Erro no servidor da sala.')));
      } else {
        entry.resolve(data);
      }
    }

    if (type === 'party:init') {
      const room = data['room'] as WatchRoomDoc;
      const participants = Array.isArray(data['participants'])
        ? (data['participants'] as WatchRoomParticipant[])
        : [];
      const messages = Array.isArray(data['messages']) ? (data['messages'] as PartyMessage[]) : [];
      const memberUid = typeof data['memberUid'] === 'string' ? data['memberUid'] : this.memberIdentity?.uid || '';
      const token = typeof data['memberToken'] === 'string' ? data['memberToken'] : null;

      this.activeRoomCode = room.roomCode;
      if (token) this.memberToken = token;
      this.handlers.onRoomInit({ room, participants, messages, memberUid });
    } else if (type === 'party:room') {
      const room = data['room'] as WatchRoomDoc;
      if (room) this.handlers.onRoomUpdate(room);
    } else if (type === 'party:closed') {
      const room = data['room'] as WatchRoomDoc;
      this.activeRoomCode = null;
      if (room) this.handlers.onRoomClosed(room);
    } else if (type === 'party:participants') {
      const list = Array.isArray(data['participants']) ? (data['participants'] as WatchRoomParticipant[]) : [];
      this.handlers.onParticipants(list);
    } else if (type === 'party:message') {
      const message = data['message'] as PartyMessage | undefined;
      if (message?.id) this.handlers.onMessage(message);
    }
  }

  // ==========================================
  // Ações Públicas do Watch Party
  // ==========================================
  public async createRoom(
    member: WatchPartyMemberIdentity,
    meta: MetaPreview,
    episode?: EpisodeVideo,
    controlLock: PartyControlLock = 'host_only',
  ): Promise<WatchRoomDoc> {
    this.memberIdentity = member;
    const custom = getCustomPartyServerUrl();

    if (custom) {
      this.isFirestoreMode = false;
      await this.ensureConnectedWs();
      const requestId = this.makeRequestId();
      const p = new Promise<Record<string, unknown>>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          this.pending.delete(requestId);
          reject(new Error('Tempo esgotado ao criar sala no servidor WebSocket.'));
        }, 7000);
        this.pending.set(requestId, { resolve, reject, timer });
      });
      this.ws?.send(JSON.stringify({
        type: 'party:create',
        requestId,
        member,
        media: serializeMedia(meta, episode),
        controlLock,
      }));
      const res = await p;
      return res['room'] as WatchRoomDoc;
    }

    // Modo oficial Firebase Firestore
    return this.createRoomFirestore(member, meta, episode, controlLock);
  }

  private async createRoomFirestore(
    member: WatchPartyMemberIdentity,
    meta: MetaPreview,
    episode?: EpisodeVideo,
    controlLock: PartyControlLock = 'host_only',
  ): Promise<WatchRoomDoc> {
    this.handlers.onConnectionChange('connecting');
    const roomCode = generateRoomCode();
    const media = serializeMedia(meta, episode);

    const roomDocData: Record<string, unknown> = {
      roomCode,
      hostUid: member.uid,
      hostName: member.name,
      metaId: media.metaId,
      metaType: media.metaType,
      title: media.title,
      poster: media.poster || '',
      background: media.background || '',
      episodeId: media.episodeId || '',
      seasonNumber: media.seasonNumber ?? 1,
      episodeNumber: media.episodeNumber ?? 1,
      episodeTitle: media.episodeTitle || '',
      playbackStatus: 'paused',
      positionSeconds: 0,
      playbackRate: 1,
      stateUpdatedAtMs: Date.now(),
      controlLock,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const hostParticipant: WatchRoomParticipant = {
      roomCode,
      uid: member.uid,
      name: member.name,
      initials: member.initials,
      color: member.color,
      role: 'host',
      ready: true,
      joinedAtMs: Date.now(),
      lastSeenMs: Date.now(),
    };

    const roomRef = doc(db, 'watchRooms', roomCode);
    const participantRef = doc(db, 'watchRooms', roomCode, 'participants', member.uid);

    await setDoc(roomRef, roomDocData);
    await setDoc(participantRef, {
      ...hostParticipant,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const parsedRoom = parseRoomDoc(roomDocData, roomCode);
    this.activeRoomCode = roomCode;
    this.memberIdentity = member;
    this.isFirestoreMode = true;

    this.attachFirestoreListeners(roomCode, member.uid);
    this.handlers.onRoomInit({
      room: parsedRoom,
      participants: [hostParticipant],
      messages: [],
      memberUid: member.uid,
    });
    this.handlers.onConnectionChange('connected');
    return parsedRoom;
  }

  public async joinRoom(
    rawRoomCode: string,
    member: WatchPartyMemberIdentity,
  ): Promise<WatchRoomDoc> {
    const roomCode = cleanRoomCode(rawRoomCode);
    if (!roomCode || roomCode.length < 4) {
      throw new Error('Código de sala inválido.');
    }
    this.memberIdentity = member;
    const custom = getCustomPartyServerUrl();

    if (custom) {
      this.isFirestoreMode = false;
      await this.ensureConnectedWs();
      const requestId = this.makeRequestId();
      const p = new Promise<Record<string, unknown>>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          this.pending.delete(requestId);
          reject(new Error('Tempo esgotado ao ingressar na sala.'));
        }, 7000);
        this.pending.set(requestId, { resolve, reject, timer });
      });
      this.ws?.send(JSON.stringify({
        type: 'party:join',
        requestId,
        roomCode,
        member,
      }));
      const res = await p;
      return res['room'] as WatchRoomDoc;
    }

    // Modo oficial Firebase Firestore
    return this.joinRoomFirestore(roomCode, member);
  }

  private async joinRoomFirestore(
    roomCode: string,
    member: WatchPartyMemberIdentity,
  ): Promise<WatchRoomDoc> {
    this.handlers.onConnectionChange('connecting');
    const roomRef = doc(db, 'watchRooms', roomCode);
    const snap = await getDoc(roomRef);
    if (!snap.exists()) {
      throw new Error(`A sala ${roomCode} não existe ou foi encerrada.`);
    }
    const rawData = snap.data() as Record<string, unknown>;
    if (rawData.active === false) {
      throw new Error(`A sala ${roomCode} foi encerrada pelo anfitrião.`);
    }

    const parsedRoom = parseRoomDoc(rawData, roomCode);
    const isHost = parsedRoom.hostUid === member.uid;

    const guestParticipant: WatchRoomParticipant = {
      roomCode,
      uid: member.uid,
      name: member.name,
      initials: member.initials,
      color: member.color,
      role: isHost ? 'host' : 'guest',
      ready: true,
      joinedAtMs: Date.now(),
      lastSeenMs: Date.now(),
    };

    const participantRef = doc(db, 'watchRooms', roomCode, 'participants', member.uid);
    await setDoc(participantRef, {
      ...guestParticipant,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    this.activeRoomCode = roomCode;
    this.memberIdentity = member;
    this.isFirestoreMode = true;

    this.attachFirestoreListeners(roomCode, member.uid);
    this.handlers.onRoomInit({
      room: parsedRoom,
      participants: [guestParticipant],
      messages: [],
      memberUid: member.uid,
    });
    this.handlers.onConnectionChange('connected');
    return parsedRoom;
  }

  public leaveRoom(): void {
    if (this.activeRoomCode && this.memberIdentity) {
      if (this.isFirestoreMode) {
        const participantRef = doc(db, 'watchRooms', this.activeRoomCode, 'participants', this.memberIdentity.uid);
        void deleteDoc(participantRef).catch(() => {});
      } else if (this.ws && this.memberToken) {
        this.ws.send(JSON.stringify({ type: 'party:leave', memberToken: this.memberToken }));
      }
    }
    this.detachFirestoreListeners();
    this.activeRoomCode = null;
    this.memberToken = null;
    this.handlers.onConnectionChange('disconnected');
  }

  public closeRoom(): void {
    if (this.activeRoomCode) {
      if (this.isFirestoreMode) {
        const roomRef = doc(db, 'watchRooms', this.activeRoomCode);
        void updateDoc(roomRef, { active: false, updatedAt: serverTimestamp() }).catch(() => {});
      } else if (this.ws && this.memberToken) {
        this.ws.send(JSON.stringify({ type: 'party:close', memberToken: this.memberToken }));
      }
    }
    this.leaveRoom();
  }

  public syncPlayback(patch: {
    playbackStatus: 'playing' | 'paused';
    positionSeconds: number;
    playbackRate?: number;
  }): void {
    if (!this.activeRoomCode) return;
    if (this.isFirestoreMode) {
      const roomRef = doc(db, 'watchRooms', this.activeRoomCode);
      void updateDoc(roomRef, {
        playbackStatus: patch.playbackStatus,
        positionSeconds: patch.positionSeconds,
        playbackRate: patch.playbackRate ?? 1,
        stateUpdatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      }).catch((err) => console.warn('Erro syncPlayback Firestore:', err));
    } else if (this.ws && this.memberToken) {
      this.ws.send(JSON.stringify({
        type: 'party:playback',
        memberToken: this.memberToken,
        playbackStatus: patch.playbackStatus,
        positionSeconds: patch.positionSeconds,
        playbackRate: patch.playbackRate,
      }));
    }
  }

  public changeMedia(meta: MetaPreview, episode?: EpisodeVideo): void {
    if (!this.activeRoomCode) return;
    const media = serializeMedia(meta, episode);
    if (this.isFirestoreMode) {
      const roomRef = doc(db, 'watchRooms', this.activeRoomCode);
      void updateDoc(roomRef, {
        metaId: media.metaId,
        metaType: media.metaType,
        title: media.title,
        poster: media.poster || '',
        background: media.background || '',
        episodeId: media.episodeId || '',
        seasonNumber: media.seasonNumber ?? 1,
        episodeNumber: media.episodeNumber ?? 1,
        episodeTitle: media.episodeTitle || '',
        playbackStatus: 'paused',
        positionSeconds: 0,
        stateUpdatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      }).catch((err) => console.warn('Erro changeMedia Firestore:', err));
    } else if (this.ws && this.memberToken) {
      this.ws.send(JSON.stringify({
        type: 'party:media',
        memberToken: this.memberToken,
        media,
      }));
    }
  }

  public setControlLock(controlLock: PartyControlLock): void {
    if (!this.activeRoomCode) return;
    if (this.isFirestoreMode) {
      const roomRef = doc(db, 'watchRooms', this.activeRoomCode);
      void updateDoc(roomRef, { controlLock, updatedAt: serverTimestamp() }).catch(() => {});
    } else if (this.ws && this.memberToken) {
      this.ws.send(JSON.stringify({
        type: 'party:control_lock',
        memberToken: this.memberToken,
        controlLock,
      }));
    }
  }

  public setReady(ready: boolean): void {
    if (!this.activeRoomCode || !this.memberIdentity) return;
    if (this.isFirestoreMode) {
      const participantRef = doc(db, 'watchRooms', this.activeRoomCode, 'participants', this.memberIdentity.uid);
      void updateDoc(participantRef, {
        ready,
        lastSeenMs: Date.now(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    } else if (this.ws && this.memberToken) {
      this.ws.send(JSON.stringify({
        type: 'party:ready',
        memberToken: this.memberToken,
        ready,
      }));
    }
  }

  public sendMessage(input: SendMessageInput): void {
    if (!this.activeRoomCode || !this.memberIdentity) {
      throw new Error('Entre na sala para enviar mensagens.');
    }
    if (input.kind === 'gif' && (!input.mediaUrl || !isSafeMediaUrl(input.mediaUrl))) {
      throw new Error('Link de GIF inválido. Use uma URL começando com https://');
    }

    if (this.isFirestoreMode) {
      const msgId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const msgDocData: Record<string, unknown> = {
        roomCode: this.activeRoomCode,
        id: msgId,
        senderUid: this.memberIdentity.uid,
        user: this.memberIdentity.name,
        initials: this.memberIdentity.initials,
        color: this.memberIdentity.color,
        kind: input.kind,
        text: (input.text || '').slice(0, 600),
        mediaUrl: input.mediaUrl || '',
        stickerId: input.stickerId || '',
        replyToId: input.replyTo?.id || '',
        replyToUser: input.replyTo?.user || '',
        replyToPreview: input.replyTo?.preview || '',
        reactions: {},
        timeLabel: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        videoTimestampSec: input.videoTimestampSec ?? 0,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const msgRef = doc(db, 'watchRooms', this.activeRoomCode, 'messages', msgId);
      void setDoc(msgRef, msgDocData).catch((err) => {
        this.handlers.onError(err instanceof Error ? err.message : 'Falha ao enviar mensagem.');
      });
    } else if (this.ws && this.memberToken) {
      this.ws.send(JSON.stringify({
        type: 'party:message',
        memberToken: this.memberToken,
        message: input,
      }));
    }
  }

  public reactToMessage(messageId: string, emoji: string): void {
    if (!this.activeRoomCode || !this.memberIdentity) return;
    if (this.isFirestoreMode) {
      const msgRef = doc(db, 'watchRooms', this.activeRoomCode, 'messages', messageId);
      void getDoc(msgRef).then((snap) => {
        if (!snap.exists()) return;
        const currentReactions = ((snap.data() as Record<string, unknown>).reactions || {}) as Record<string, string[]>;
        const list = Array.isArray(currentReactions[emoji]) ? [...currentReactions[emoji]] : [];
        const uid = this.memberIdentity!.uid;
        const idx = list.indexOf(uid);
        if (idx >= 0) {
          list.splice(idx, 1);
        } else {
          list.push(uid);
        }
        const nextReactions = { ...currentReactions, [emoji]: list };
        void updateDoc(msgRef, { reactions: nextReactions, updatedAt: serverTimestamp() });
      }).catch(() => {});
    } else if (this.ws && this.memberToken) {
      this.ws.send(JSON.stringify({
        type: 'party:react',
        memberToken: this.memberToken,
        messageId,
        emoji,
      }));
    }
  }

  public deleteMessage(messageId: string): void {
    if (!this.activeRoomCode) return;
    if (this.isFirestoreMode) {
      const msgRef = doc(db, 'watchRooms', this.activeRoomCode, 'messages', messageId);
      void deleteDoc(msgRef).catch(() => {});
    } else if (this.ws && this.memberToken) {
      this.ws.send(JSON.stringify({
        type: 'party:delete_message',
        memberToken: this.memberToken,
        messageId,
      }));
    }
  }

  public reconnectNow(): void {
    const custom = getCustomPartyServerUrl();
    this.isFirestoreMode = !custom;
    if (custom) {
      this.clearTimers();
      if (this.ws) {
        try {
          this.ws.close();
        } catch {
          // ignore
        }
        this.ws = null;
      }
      this.connectPromise = null;
      void this.ensureConnectedWs().catch(() => {});
    } else if (this.activeRoomCode && this.memberIdentity) {
      this.attachFirestoreListeners(this.activeRoomCode, this.memberIdentity.uid);
      this.handlers.onConnectionChange('connected');
    }
  }

  public destroy(): void {
    this.intentionallyClosed = true;
    this.clearTimers();
    this.detachFirestoreListeners();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
