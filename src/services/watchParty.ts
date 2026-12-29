import type { User } from 'firebase/auth';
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

  // Se estiver rodando em container cloud (ex: run.app ou port preview)
  const httpBase = origin && origin !== 'null' ? origin : `${baseProto}//${host}`;
  const wsUrl = `${proto}//${host}/ws/party`;
  return { wsUrl, httpBase, isCustom: false };
}

export async function checkPartyServerHealth(): Promise<WatchPartyHealth> {
  const { httpBase, wsUrl } = resolvePartyEndpoints();
  try {
    const healthUrl = `${httpBase.replace(/\/+$/, '')}/api/party/health`;
    const resp = await fetch(healthUrl, {
      cache: 'no-store',
      credentials: 'include',
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) {
      return {
        ok: false,
        engine: 'unknown',
        endpoint: wsUrl,
        error: `Servidor respondeu HTTP ${resp.status}.`,
      };
    }
    const data = (await resp.json()) as {
      ok?: boolean;
      engine?: string;
      activeRooms?: number;
      maxSlots?: number;
    };
    return {
      ok: Boolean(data.ok),
      engine: data.engine || 'animix-ws',
      activeRooms: data.activeRooms,
      maxSlots: data.maxSlots,
      endpoint: wsUrl,
    };
  } catch (err) {
    // Tenta fallback absoluto no host atual se falhar
    try {
      const fallbackUrl = `${window.location.origin}/api/party/health`;
      const resp2 = await fetch(fallbackUrl, {
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      });
      if (resp2.ok) {
        const data2 = (await resp2.json()) as { ok?: boolean; engine?: string; activeRooms?: number; maxSlots?: number };
        return {
          ok: Boolean(data2.ok),
          engine: data2.engine || 'animix-ws',
          activeRooms: data2.activeRooms,
          maxSlots: data2.maxSlots,
          endpoint: `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/party`,
        };
      }
    } catch {
      // ignore fallback error
    }
    return {
      ok: false,
      engine: 'offline',
      endpoint: wsUrl,
      error: err instanceof Error ? err.message : 'Não foi possível alcançar o servidor de salas.',
    };
  }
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

/**
 * Cliente WebSocket real para o servidor Watch Party do Animix (baseado no protocolo do Nuvio).
 * O token de membro fica exclusivamente em memória JS durante a sessão ativa.
 */
export class WatchPartyClient {
  private ws: WebSocket | null = null;
  private connectPromise: Promise<void> | null = null;
  private pending = new Map<string, PendingRequest>();
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectAttempt = 0;
  private intentionallyClosed = false;

  private activeRoomCode: string | null = null;
  private memberIdentity: WatchPartyMemberIdentity | null = null;
  private memberToken: string | null = null; // In-memory only

  constructor(private handlers: PartyClientHandlers) {}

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

  private rejectAllPending(reason: string): void {
    for (const [id, entry] of this.pending.entries()) {
      window.clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      this.pending.delete(id);
    }
  }

  private scheduleReconnect(): void {
    if (this.intentionallyClosed || !this.activeRoomCode || !this.memberIdentity) return;
    if (this.reconnectTimer !== null) return;
    const delay = Math.min(5000, 800 * Math.pow(1.5, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.handlers.onConnectionChange('reconnecting');
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.activeRoomCode || !this.memberIdentity) return;
      void this.ensureConnected()
        .then(() => {
          if (!this.activeRoomCode || !this.memberIdentity) return;
          this.sendRaw({
            type: 'party:join',
            roomCode: this.activeRoomCode,
            member: {
              ...this.memberIdentity,
              memberToken: this.memberToken ?? undefined,
            },
          });
        })
        .catch(() => {
          this.scheduleReconnect();
        });
    }, delay);
  }

  public async ensureConnected(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    if (this.connectPromise) return this.connectPromise;

    this.intentionallyClosed = false;
    const { wsUrl } = resolvePartyEndpoints();
    this.handlers.onConnectionChange(this.activeRoomCode ? 'reconnecting' : 'connecting');

    this.connectPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        this.connectPromise = null;
        this.handlers.onConnectionChange('disconnected');
        reject(new Error('Não foi possível abrir conexão WebSocket com o servidor de salas.'));
        return;
      }

      const openTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.connectPromise = null;
          try {
            socket.close();
          } catch {
            // ignore
          }
          this.handlers.onConnectionChange('disconnected');
          reject(new Error('O servidor de salas demorou muito para responder.'));
        }
      }, 9000);

      socket.onopen = () => {
        window.clearTimeout(openTimeout);
        this.ws = socket;
        this.connectPromise = null;
        this.reconnectAttempt = 0;
        this.handlers.onConnectionChange('connected');

        if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = window.setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN && this.activeRoomCode && this.memberToken) {
            this.sendRaw({ type: 'party:heartbeat', memberToken: this.memberToken });
          }
        }, 25000);

        if (!settled) {
          settled = true;
          resolve();
        }
      };

      socket.onmessage = (event) => {
        this.handleIncoming(String(event.data || ''));
      };

      socket.onerror = () => {
        if (!settled) {
          window.clearTimeout(openTimeout);
          settled = true;
          this.connectPromise = null;
          this.handlers.onConnectionChange('disconnected');
          reject(new Error('Falha ao conectar com o servidor de assistir em grupo.'));
        }
      };

      socket.onclose = () => {
        window.clearTimeout(openTimeout);
        if (this.ws === socket) {
          this.ws = null;
        }
        this.connectPromise = null;
        if (this.heartbeatTimer !== null) {
          window.clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        this.rejectAllPending('Conexão com a sala encerrada.');
        if (!settled) {
          settled = true;
          this.handlers.onConnectionChange('disconnected');
          reject(new Error('Conexão com o servidor de salas foi fechada.'));
          return;
        }
        if (!this.intentionallyClosed && this.activeRoomCode) {
          this.scheduleReconnect();
        } else {
          this.handlers.onConnectionChange('disconnected');
        }
      };
    });

    return this.connectPromise;
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // ignore send error
    }
  }

  private sendRequest(payload: Record<string, unknown>, timeoutMs = 9000): Promise<Record<string, unknown>> {
    const requestId = this.makeRequestId();
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('Tempo esgotado aguardando resposta do servidor da sala.'));
      }, timeoutMs);
      this.pending.set(requestId, { resolve, reject, timer });
      this.sendRaw({ ...payload, requestId });
    });
  }

  private handleIncoming(raw: string): void {
    let data: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      data = parsed as Record<string, unknown>;
    } catch {
      return;
    }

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
      if (this.memberIdentity && memberUid) {
        this.memberIdentity = { ...this.memberIdentity, uid: memberUid };
      }

      this.handlers.onRoomInit({ room, participants, messages, memberUid });
      return;
    }

    if (type === 'party:room') {
      const room = data['room'] as WatchRoomDoc;
      const byUid = typeof data['byUid'] === 'string' ? data['byUid'] : undefined;
      if (room) this.handlers.onRoomUpdate(room, byUid);
      return;
    }

    if (type === 'party:closed') {
      const room = data['room'] as WatchRoomDoc;
      this.activeRoomCode = null;
      this.memberToken = null;
      if (room) this.handlers.onRoomClosed(room);
      return;
    }

    if (type === 'party:participants') {
      const list = Array.isArray(data['participants'])
        ? (data['participants'] as WatchRoomParticipant[])
        : [];
      this.handlers.onParticipants(list);
      return;
    }

    if (type === 'party:message') {
      const message = data['message'] as PartyMessage | undefined;
      if (message && message.id) this.handlers.onMessage(message);
      return;
    }

    if (type === 'party:message_updated') {
      const messageId = typeof data['messageId'] === 'string' ? data['messageId'] : '';
      const reactions = (data['reactions'] as Record<string, string[]>) ?? {};
      if (messageId) this.handlers.onMessageReactions(messageId, reactions);
      return;
    }

    if (type === 'party:message_deleted') {
      const messageId = typeof data['messageId'] === 'string' ? data['messageId'] : '';
      if (messageId) this.handlers.onMessageDeleted(messageId);
      return;
    }

    if (type === 'party:error' && !requestId) {
      this.handlers.onError(String(data['error'] || 'Erro na sala sincronizada.'));
    }
  }

  public async createRoom(
    member: WatchPartyMemberIdentity,
    meta: MetaPreview,
    episode?: EpisodeVideo,
    controlLock: PartyControlLock = 'host_only',
  ): Promise<WatchRoomDoc> {
    this.memberIdentity = member;
    await this.ensureConnected();
    const res = await this.sendRequest({
      type: 'party:create',
      member,
      media: serializeMedia(meta, episode),
      controlLock,
    });
    return res['room'] as WatchRoomDoc;
  }

  public async joinRoom(
    rawRoomCode: string,
    member: WatchPartyMemberIdentity,
  ): Promise<WatchRoomDoc> {
    const roomCode = rawRoomCode.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 24);
    if (roomCode.length < 4) {
      throw new Error('Código de sala inválido.');
    }
    this.memberIdentity = member;
    await this.ensureConnected();
    const res = await this.sendRequest({
      type: 'party:join',
      roomCode,
      member: {
        ...member,
        memberToken: this.activeRoomCode === roomCode ? this.memberToken ?? undefined : undefined,
      },
    });
    return res['room'] as WatchRoomDoc;
  }

  public leaveRoom(): void {
    if (this.activeRoomCode && this.memberToken) {
      this.sendRaw({ type: 'party:leave', memberToken: this.memberToken });
    }
    this.activeRoomCode = null;
    this.memberToken = null;
    this.clearTimers();
  }

  public closeRoom(): void {
    if (this.activeRoomCode && this.memberToken) {
      this.sendRaw({ type: 'party:close', memberToken: this.memberToken });
    }
    this.activeRoomCode = null;
    this.memberToken = null;
    this.clearTimers();
  }

  public syncPlayback(patch: {
    playbackStatus: 'playing' | 'paused';
    positionSeconds: number;
    playbackRate?: number;
  }): void {
    if (!this.activeRoomCode || !this.memberToken) return;
    this.sendRaw({
      type: 'party:playback',
      memberToken: this.memberToken,
      playbackStatus: patch.playbackStatus,
      positionSeconds: patch.positionSeconds,
      playbackRate: patch.playbackRate,
    });
  }

  public changeMedia(meta: MetaPreview, episode?: EpisodeVideo): void {
    if (!this.activeRoomCode || !this.memberToken) return;
    this.sendRaw({
      type: 'party:media',
      memberToken: this.memberToken,
      media: serializeMedia(meta, episode),
    });
  }

  public setControlLock(controlLock: PartyControlLock): void {
    if (!this.activeRoomCode || !this.memberToken) return;
    this.sendRaw({
      type: 'party:control_lock',
      memberToken: this.memberToken,
      controlLock,
    });
  }

  public setReady(ready: boolean): void {
    if (!this.activeRoomCode || !this.memberToken) return;
    this.sendRaw({
      type: 'party:ready',
      memberToken: this.memberToken,
      ready,
    });
  }

  public sendMessage(input: SendMessageInput): void {
    if (!this.activeRoomCode || !this.memberToken) {
      throw new Error('Entre na sala para enviar mensagens.');
    }
    if (input.kind === 'gif' && (!input.mediaUrl || !isSafeMediaUrl(input.mediaUrl))) {
      throw new Error('Link de GIF inválido. Use uma URL começando com https://');
    }
    this.sendRaw({
      type: 'party:message',
      memberToken: this.memberToken,
      message: input,
    });
  }

  public reactToMessage(messageId: string, emoji: string): void {
    if (!this.activeRoomCode || !this.memberToken) return;
    this.sendRaw({
      type: 'party:react',
      memberToken: this.memberToken,
      messageId,
      emoji,
    });
  }

  public deleteMessage(messageId: string): void {
    if (!this.activeRoomCode || !this.memberToken) return;
    this.sendRaw({
      type: 'party:delete_message',
      memberToken: this.memberToken,
      messageId,
    });
  }

  public reconnectNow(): void {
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
    void this.ensureConnected().catch(() => {});
  }

  public destroy(): void {
    this.intentionallyClosed = true;
    this.clearTimers();
    this.rejectAllPending('Cliente encerrado.');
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
