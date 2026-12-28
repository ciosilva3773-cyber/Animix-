import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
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
import { formatClockHHMM } from '../utils/endsAt';
import { isSafeMediaUrl } from '../data/partyStickers';
import { db, handleFirestoreError, OperationType } from './firebase';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function makeMessageId(prefix = 'm'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function profileInitials(profile: NuvioProfile, user: User): string {
  const raw = (profile.initials || profile.name || user.displayName || 'A').trim();
  return raw.slice(0, 2).toUpperCase();
}

function profileDisplayName(profile: NuvioProfile, user: User): string {
  const name = (profile.name && profile.name !== 'Você' ? profile.name : user.displayName || profile.name || 'Amigo').trim();
  return name.slice(0, 60);
}

function cleanOptionalStr(val: string | undefined | null, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

export async function createWatchRoom(
  user: User,
  profile: NuvioProfile,
  meta: MetaPreview,
  episode?: EpisodeVideo,
  controlLock: PartyControlLock = 'host_only',
): Promise<WatchRoomDoc> {
  const roomCode = generateRoomCode();
  const hostName = profileDisplayName(profile, user);
  const initials = profileInitials(profile, user);
  const nowMs = Date.now();

  const roomPayload: Record<string, unknown> = {
    roomCode,
    hostUid: user.uid,
    hostName: hostName.slice(0, 80),
    metaId: meta.id.slice(0, 128),
    metaType: meta.type === 'movie' ? 'movie' : 'series',
    title: (meta.name || 'Anime').slice(0, 200),
    playbackStatus: 'paused',
    positionSeconds: 0,
    playbackRate: 1,
    stateUpdatedAtMs: nowMs,
    controlLock,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const poster = cleanOptionalStr(meta.poster, 500);
  const background = cleanOptionalStr(meta.background, 500);
  const episodeId = cleanOptionalStr(episode?.id, 128);
  const episodeTitle = cleanOptionalStr(episode?.title, 200);
  if (poster) roomPayload.poster = poster;
  if (background) roomPayload.background = background;
  if (episodeId) roomPayload.episodeId = episodeId;
  if (typeof episode?.season === 'number') roomPayload.seasonNumber = episode.season;
  if (typeof episode?.episode === 'number') roomPayload.episodeNumber = episode.episode;
  if (episodeTitle) roomPayload.episodeTitle = episodeTitle;

  const roomRef = doc(db, 'watchRooms', roomCode);
  try {
    await setDoc(roomRef, roomPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `watchRooms/${roomCode}`);
  }

  const participantRef = doc(db, 'watchRooms', roomCode, 'participants', user.uid);
  try {
    await setDoc(participantRef, {
      roomCode,
      uid: user.uid,
      name: hostName,
      initials,
      color: (profile.avatarColorHex || '#E52338').slice(0, 24),
      role: 'host',
      ready: true,
      joinedAtMs: nowMs,
      lastSeenMs: nowMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `watchRooms/${roomCode}/participants/${user.uid}`,
    );
  }

  const sysMsgId = makeMessageId('sys');
  const sysRef = doc(db, 'watchRooms', roomCode, 'messages', sysMsgId);
  try {
    await setDoc(sysRef, {
      roomCode,
      id: sysMsgId,
      senderUid: user.uid,
      user: hostName,
      initials,
      color: (profile.avatarColorHex || '#E52338').slice(0, 24),
      kind: 'system',
      text: `${hostName} criou a sala para ${meta.name}.`,
      reactions: {},
      timeLabel: formatClockHHMM(new Date()),
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `watchRooms/${roomCode}/messages/${sysMsgId}`);
  }

  return {
    roomCode,
    hostUid: user.uid,
    hostName,
    metaId: meta.id,
    metaType: meta.type === 'movie' ? 'movie' : 'series',
    title: meta.name,
    poster,
    background,
    episodeId,
    seasonNumber: episode?.season,
    episodeNumber: episode?.episode,
    episodeTitle,
    playbackStatus: 'paused',
    positionSeconds: 0,
    playbackRate: 1,
    stateUpdatedAtMs: nowMs,
    controlLock,
    active: true,
  };
}

export async function joinWatchRoom(
  rawRoomCode: string,
  user: User,
  profile: NuvioProfile,
): Promise<WatchRoomDoc> {
  const roomCode = rawRoomCode.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 24);
  if (roomCode.length < 4) {
    throw new Error('Código de sala inválido.');
  }

  const roomRef = doc(db, 'watchRooms', roomCode);
  let roomSnap;
  try {
    roomSnap = await getDoc(roomRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `watchRooms/${roomCode}`);
  }

  if (!roomSnap.exists()) {
    throw new Error(`Sala ${roomCode} não encontrada. Confira o código e tente novamente.`);
  }

  const room = roomSnap.data() as WatchRoomDoc;
  if (!room.active) {
    throw new Error(`A sala ${roomCode} já foi encerrada pelo anfitrião.`);
  }

  const memberName = profileDisplayName(profile, user);
  const initials = profileInitials(profile, user);
  const isHost = room.hostUid === user.uid;
  const nowMs = Date.now();

  const participantRef = doc(db, 'watchRooms', roomCode, 'participants', user.uid);
  try {
    const existingMember = await getDoc(participantRef);
    if (existingMember.exists()) {
      await updateDoc(participantRef, {
        name: memberName,
        initials,
        color: (profile.avatarColorHex || '#E52338').slice(0, 24),
        lastSeenMs: nowMs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(participantRef, {
        roomCode,
        uid: user.uid,
        name: memberName,
        initials,
        color: (profile.avatarColorHex || '#E52338').slice(0, 24),
        role: isHost ? 'host' : 'guest',
        ready: isHost,
        joinedAtMs: nowMs,
        lastSeenMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const sysMsgId = makeMessageId('sys');
      await setDoc(doc(db, 'watchRooms', roomCode, 'messages', sysMsgId), {
        roomCode,
        id: sysMsgId,
        senderUid: user.uid,
        user: memberName,
        initials,
        color: (profile.avatarColorHex || '#E52338').slice(0, 24),
        kind: 'system',
        text: `${memberName} entrou na sala.`,
        reactions: {},
        timeLabel: formatClockHHMM(new Date()),
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `watchRooms/${roomCode}/participants/${user.uid}`,
    );
  }

  return room;
}

export async function leaveWatchRoom(
  roomCode: string,
  user: User,
  profile: NuvioProfile,
): Promise<void> {
  const memberName = profileDisplayName(profile, user);
  const initials = profileInitials(profile, user);
  const nowMs = Date.now();
  try {
    const sysMsgId = makeMessageId('sys');
    await setDoc(doc(db, 'watchRooms', roomCode, 'messages', sysMsgId), {
      roomCode,
      id: sysMsgId,
      senderUid: user.uid,
      user: memberName,
      initials,
      color: (profile.avatarColorHex || '#E52338').slice(0, 24),
      kind: 'system',
      text: `${memberName} saiu da sala.`,
      reactions: {},
      timeLabel: formatClockHHMM(new Date()),
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore if already removed or offline
  }

  try {
    await deleteDoc(doc(db, 'watchRooms', roomCode, 'participants', user.uid));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `watchRooms/${roomCode}/participants/${user.uid}`,
    );
  }
}

export async function endWatchRoom(roomCode: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'watchRooms', roomCode), {
      active: false,
      playbackStatus: 'paused',
      stateUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `watchRooms/${roomCode}`);
  }
}

export async function updateRoomPlayback(
  roomCode: string,
  patch: {
    playbackStatus: 'playing' | 'paused';
    positionSeconds: number;
    playbackRate?: number;
  },
): Promise<void> {
  const safePos = Math.max(0, Math.min(86400, Number(patch.positionSeconds) || 0));
  const safeRate = Math.max(0.25, Math.min(3.0, Number(patch.playbackRate) || 1));
  try {
    await updateDoc(doc(db, 'watchRooms', roomCode), {
      playbackStatus: patch.playbackStatus,
      positionSeconds: safePos,
      playbackRate: safeRate,
      stateUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `watchRooms/${roomCode}`);
  }
}

export async function updateRoomMedia(
  roomCode: string,
  meta: MetaPreview,
  episode?: EpisodeVideo,
): Promise<void> {
  const payload: Record<string, unknown> = {
    metaId: meta.id.slice(0, 128),
    metaType: meta.type === 'movie' ? 'movie' : 'series',
    title: (meta.name || 'Anime').slice(0, 200),
    playbackStatus: 'paused',
    positionSeconds: 0,
    stateUpdatedAtMs: Date.now(),
    updatedAt: serverTimestamp(),
  };
  const poster = cleanOptionalStr(meta.poster, 500);
  const bg = cleanOptionalStr(meta.background, 500);
  const epId = cleanOptionalStr(episode?.id, 128);
  const epTitle = cleanOptionalStr(episode?.title, 200);
  if (poster) payload.poster = poster;
  if (bg) payload.background = bg;
  if (epId) payload.episodeId = epId;
  if (typeof episode?.season === 'number') payload.seasonNumber = episode.season;
  if (typeof episode?.episode === 'number') payload.episodeNumber = episode.episode;
  if (epTitle) payload.episodeTitle = epTitle;

  try {
    await updateDoc(doc(db, 'watchRooms', roomCode), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `watchRooms/${roomCode}`);
  }
}

export async function updateRoomControlLock(
  roomCode: string,
  controlLock: PartyControlLock,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'watchRooms', roomCode), {
      controlLock,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `watchRooms/${roomCode}`);
  }
}

export async function toggleParticipantReady(
  roomCode: string,
  uid: string,
  ready: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'watchRooms', roomCode, 'participants', uid), {
      ready,
      lastSeenMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `watchRooms/${roomCode}/participants/${uid}`,
    );
  }
}

export async function touchParticipantHeartbeat(roomCode: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'watchRooms', roomCode, 'participants', uid), {
      lastSeenMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore transient heartbeat failure
  }
}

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

export async function sendRoomMessage(
  roomCode: string,
  user: User,
  profile: NuvioProfile,
  input: SendMessageInput,
): Promise<void> {
  const cleanText = (input.text || '').trim().slice(0, 600);
  if (input.kind === 'text' && !cleanText) return;
  if (input.kind === 'gif' && (!input.mediaUrl || !isSafeMediaUrl(input.mediaUrl))) {
    throw new Error('Link de GIF inválido. Use uma URL começando com https://');
  }

  const msgId = makeMessageId('msg');
  const senderName = profileDisplayName(profile, user);
  const initials = profileInitials(profile, user);
  const nowMs = Date.now();

  const payload: Record<string, unknown> = {
    roomCode,
    id: msgId,
    senderUid: user.uid,
    user: senderName,
    initials,
    color: (profile.avatarColorHex || '#E52338').slice(0, 24),
    kind: input.kind,
    text: cleanText,
    reactions: {},
    timeLabel: formatClockHHMM(new Date()),
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.mediaUrl && isSafeMediaUrl(input.mediaUrl)) {
    payload.mediaUrl = input.mediaUrl.trim().slice(0, 600);
  }
  const stickerId = cleanOptionalStr(input.stickerId, 64);
  if (stickerId) payload.stickerId = stickerId;
  if (input.replyTo) {
    payload.replyToId = input.replyTo.id.slice(0, 128);
    payload.replyToUser = input.replyTo.user.slice(0, 60);
    payload.replyToPreview = input.replyTo.preview.slice(0, 120);
  }
  if (typeof input.videoTimestampSec === 'number' && Number.isFinite(input.videoTimestampSec)) {
    payload.videoTimestampSec = Math.max(0, Math.floor(input.videoTimestampSec));
  }

  try {
    await setDoc(doc(db, 'watchRooms', roomCode, 'messages', msgId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `watchRooms/${roomCode}/messages/${msgId}`);
  }
}

export async function toggleMessageReaction(
  roomCode: string,
  message: PartyMessage,
  emoji: string,
  uid: string,
): Promise<void> {
  const currentMap: Record<string, string[]> = {};
  if (message.reactions && typeof message.reactions === 'object') {
    Object.entries(message.reactions).forEach(([k, v]) => {
      if (Array.isArray(v)) {
        currentMap[k] = v.filter((x) => typeof x === 'string').slice(0, 30);
      }
    });
  }

  const list = currentMap[emoji] ?? [];
  const exists = list.includes(uid);
  const nextList = exists ? list.filter((id) => id !== uid) : [...list, uid].slice(0, 30);

  if (nextList.length === 0) {
    delete currentMap[emoji];
  } else if (Object.keys(currentMap).length < 12 || emoji in currentMap) {
    currentMap[emoji] = nextList;
  }

  try {
    await updateDoc(doc(db, 'watchRooms', roomCode, 'messages', message.id), {
      reactions: currentMap,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `watchRooms/${roomCode}/messages/${message.id}`,
    );
  }
}

export async function deleteRoomMessage(roomCode: string, messageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'watchRooms', roomCode, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `watchRooms/${roomCode}/messages/${messageId}`,
    );
  }
}

interface RawMessageDoc {
  roomCode: string;
  id: string;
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
  reactions?: Record<string, string[]>;
  timeLabel: string;
  videoTimestampSec?: number;
  createdAtMs: number;
}

export function subscribeWatchRoom(
  roomCode: string,
  callbacks: {
    onRoom: (room: WatchRoomDoc | null) => void;
    onParticipants: (members: WatchRoomParticipant[]) => void;
    onMessages: (messages: PartyMessage[]) => void;
    onError: (err: unknown) => void;
  },
): Unsubscribe {
  const roomRef = doc(db, 'watchRooms', roomCode);
  const unsubRoom = onSnapshot(
    roomRef,
    (snap) => {
      callbacks.onRoom(snap.exists() ? (snap.data() as WatchRoomDoc) : null);
    },
    (err) => {
      callbacks.onError(err);
      handleFirestoreError(err, OperationType.GET, `watchRooms/${roomCode}`);
    },
  );

  const membersQ = query(
    collection(db, 'watchRooms', roomCode, 'participants'),
    where('roomCode', '==', roomCode),
    limit(30),
  );
  const unsubMembers = onSnapshot(
    membersQ,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as WatchRoomParticipant)
        .sort((a, b) => {
          if (a.role !== b.role) return a.role === 'host' ? -1 : 1;
          return (a.joinedAtMs || 0) - (b.joinedAtMs || 0);
        });
      callbacks.onParticipants(list);
    },
    (err) => {
      callbacks.onError(err);
      handleFirestoreError(err, OperationType.LIST, `watchRooms/${roomCode}/participants`);
    },
  );

  const messagesQ = query(
    collection(db, 'watchRooms', roomCode, 'messages'),
    where('roomCode', '==', roomCode),
    limit(100),
  );
  const unsubMessages = onSnapshot(
    messagesQ,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const m = d.data() as RawMessageDoc;
          return {
            id: m.id,
            roomCode: m.roomCode,
            senderUid: m.senderUid,
            user: m.user,
            initials: m.initials,
            color: m.color,
            kind: m.kind,
            text: m.text || '',
            mediaUrl: m.mediaUrl,
            stickerId: m.stickerId,
            replyToId: m.replyToId,
            replyToUser: m.replyToUser,
            replyToPreview: m.replyToPreview,
            reactions: m.reactions ?? {},
            time: m.timeLabel || '00:00',
            videoTimestampSec: m.videoTimestampSec,
            createdAtMs: m.createdAtMs || 0,
          } as PartyMessage;
        })
        .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
      callbacks.onMessages(list);
    },
    (err) => {
      callbacks.onError(err);
      handleFirestoreError(err, OperationType.LIST, `watchRooms/${roomCode}/messages`);
    },
  );

  return () => {
    unsubRoom();
    unsubMembers();
    unsubMessages();
  };
}
