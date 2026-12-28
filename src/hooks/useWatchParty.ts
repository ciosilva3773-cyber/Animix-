import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  EpisodeVideo,
  MetaPreview,
  NuvioProfile,
  PartyControlLock,
  PartyMessage,
  WatchRoomDoc,
  WatchRoomParticipant,
} from '../types/nuvio';
import {
  createWatchRoom,
  deleteRoomMessage,
  endWatchRoom,
  joinWatchRoom,
  leaveWatchRoom,
  sendRoomMessage,
  subscribeWatchRoom,
  toggleMessageReaction,
  toggleParticipantReady,
  touchParticipantHeartbeat,
  updateRoomControlLock,
  updateRoomMedia,
  updateRoomPlayback,
  type SendMessageInput,
} from '../services/watchParty';

const ACTIVE_ROOM_KEY = 'animix_active_watch_room_v1';

export interface UseWatchPartyOptions {
  cloudUser: User | null;
  activeProfile: NuvioProfile;
  showToast: (msg: string) => void;
}

export function useWatchParty({ cloudUser, activeProfile, showToast }: UseWatchPartyOptions) {
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('sala');
      if (fromUrl) return null; // wait for explicit join / auto-open in App
      return window.localStorage.getItem(ACTIVE_ROOM_KEY) || null;
    } catch {
      return null;
    }
  });
  const [room, setRoom] = useState<WatchRoomDoc | null>(null);
  const [participants, setParticipants] = useState<WatchRoomParticipant[]>([]);
  const [messages, setMessages] = useState<PartyMessage[]>([]);
  const [roomBusy, setRoomBusy] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get('sala');
      if (!raw) return null;
      const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 24);
      return clean.length >= 4 ? clean : null;
    } catch {
      return null;
    }
  });

  const lastHeartbeatRef = useRef<number>(0);

  // Persist active room code so page refresh can reconnect cleanly
  useEffect(() => {
    try {
      if (activeRoomCode) {
        window.localStorage.setItem(ACTIVE_ROOM_KEY, activeRoomCode);
      } else {
        window.localStorage.removeItem(ACTIVE_ROOM_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [activeRoomCode]);

  // Real-time Firestore listener when signed in and inside a room
  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified || !activeRoomCode) {
      setRoom(null);
      setParticipants([]);
      setMessages([]);
      return;
    }

    const unsub = subscribeWatchRoom(activeRoomCode, {
      onRoom: (nextRoom) => {
        if (!nextRoom) {
          setRoom(null);
          setActiveRoomCode(null);
          setRoomError('Esta sala não está mais disponível.');
          return;
        }
        setRoom(nextRoom);
        setRoomError(null);
      },
      onParticipants: (nextMembers) => {
        setParticipants(nextMembers);
      },
      onMessages: (nextMsgs) => {
        setMessages(nextMsgs);
      },
      onError: () => {
        setRoomError('Não foi possível sincronizar com a sala. Entre novamente usando o código.');
      },
    });

    // Gentle presence heartbeat every 45s only when tab is visible
    const hb = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastHeartbeatRef.current < 40000) return;
      lastHeartbeatRef.current = Date.now();
      touchParticipantHeartbeat(activeRoomCode, cloudUser.uid).catch(() => {});
    }, 45000);

    return () => {
      unsub();
      window.clearInterval(hb);
    };
  }, [cloudUser, activeRoomCode]);

  const isHost = useMemo(
    () => Boolean(room && cloudUser && room.hostUid === cloudUser.uid),
    [room, cloudUser],
  );

  const canControlPlayback = useMemo(
    () => Boolean(room && cloudUser && (room.hostUid === cloudUser.uid || room.controlLock === 'everyone')),
    [room, cloudUser],
  );

  const myParticipant = useMemo(
    () => (cloudUser ? participants.find((p) => p.uid === cloudUser.uid) ?? null : null),
    [participants, cloudUser],
  );

  const createRoom = useCallback(
    async (meta: MetaPreview, episode?: EpisodeVideo, controlLock: PartyControlLock = 'host_only') => {
      if (!cloudUser || !cloudUser.emailVerified) {
        showToast('Entre com Google para criar uma sala.');
        return null;
      }
      setRoomBusy(true);
      setRoomError(null);
      try {
        const created = await createWatchRoom(cloudUser, activeProfile, meta, episode, controlLock);
        setRoom(created);
        setActiveRoomCode(created.roomCode);
        setPendingInviteCode(null);
        showToast(`Sala ${created.roomCode} criada!`);
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao criar sala.';
        setRoomError(msg);
        showToast('Não foi possível criar a sala.');
        return null;
      } finally {
        setRoomBusy(false);
      }
    },
    [cloudUser, activeProfile, showToast],
  );

  const joinRoom = useCallback(
    async (code: string) => {
      if (!cloudUser || !cloudUser.emailVerified) {
        showToast('Entre com Google para entrar em uma sala.');
        return null;
      }
      setRoomBusy(true);
      setRoomError(null);
      try {
        const joined = await joinWatchRoom(code, cloudUser, activeProfile);
        setRoom(joined);
        setActiveRoomCode(joined.roomCode);
        setPendingInviteCode(null);
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.has('sala')) {
            url.searchParams.delete('sala');
            window.history.replaceState({}, '', url.toString());
          }
        } catch {
          // ignore history error
        }
        showToast(`Você entrou na sala ${joined.roomCode}!`);
        return joined;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao entrar na sala.';
        setRoomError(msg);
        showToast(msg.includes('Sala ') ? msg : 'Código de sala inválido ou encerrado.');
        return null;
      } finally {
        setRoomBusy(false);
      }
    },
    [cloudUser, activeProfile, showToast],
  );

  const leaveRoom = useCallback(async () => {
    if (!activeRoomCode || !cloudUser) {
      setActiveRoomCode(null);
      setRoom(null);
      return;
    }
    const code = activeRoomCode;
    setActiveRoomCode(null);
    setRoom(null);
    setParticipants([]);
    setMessages([]);
    try {
      await leaveWatchRoom(code, cloudUser, activeProfile);
      showToast('Você saiu da sala.');
    } catch {
      // ignore error when leaving
    }
  }, [activeRoomCode, cloudUser, activeProfile, showToast]);

  const closeRoom = useCallback(async () => {
    if (!activeRoomCode || !isHost) return;
    const code = activeRoomCode;
    setActiveRoomCode(null);
    setRoom(null);
    setParticipants([]);
    setMessages([]);
    try {
      await endWatchRoom(code);
      showToast(`Sala ${code} encerrada.`);
    } catch {
      showToast('Não foi possível encerrar a sala.');
    }
  }, [activeRoomCode, isHost, showToast]);

  const syncPlayback = useCallback(
    async (patch: { playbackStatus: 'playing' | 'paused'; positionSeconds: number; playbackRate?: number }) => {
      if (!activeRoomCode || !canControlPlayback) return;
      try {
        await updateRoomPlayback(activeRoomCode, patch);
      } catch {
        // ignore transient sync errors
      }
    },
    [activeRoomCode, canControlPlayback],
  );

  const changeRoomMedia = useCallback(
    async (meta: MetaPreview, episode?: EpisodeVideo) => {
      if (!activeRoomCode || !isHost) return;
      try {
        await updateRoomMedia(activeRoomCode, meta, episode);
      } catch {
        showToast('Erro ao atualizar o episódio da sala.');
      }
    },
    [activeRoomCode, isHost, showToast],
  );

  const setControlLock = useCallback(
    async (next: PartyControlLock) => {
      if (!activeRoomCode || !isHost) return;
      try {
        await updateRoomControlLock(activeRoomCode, next);
        showToast(next === 'everyone' ? 'Todos podem controlar o player.' : 'Apenas o anfitrião controla.');
      } catch {
        showToast('Erro ao alterar permissão da sala.');
      }
    },
    [activeRoomCode, isHost, showToast],
  );

  const setReady = useCallback(
    async (ready: boolean) => {
      if (!activeRoomCode || !cloudUser) return;
      try {
        await toggleParticipantReady(activeRoomCode, cloudUser.uid, ready);
      } catch {
        // ignore
      }
    },
    [activeRoomCode, cloudUser],
  );

  const sendMessage = useCallback(
    async (input: SendMessageInput) => {
      if (!activeRoomCode || !cloudUser || !cloudUser.emailVerified) {
        showToast('Entre na sala para enviar mensagens.');
        return;
      }
      try {
        await sendRoomMessage(activeRoomCode, cloudUser, activeProfile, input);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao enviar mensagem.';
        showToast(msg);
      }
    },
    [activeRoomCode, cloudUser, activeProfile, showToast],
  );

  const reactToMessage = useCallback(
    async (message: PartyMessage, emoji: string) => {
      if (!activeRoomCode || !cloudUser) return;
      try {
        await toggleMessageReaction(activeRoomCode, message, emoji, cloudUser.uid);
      } catch {
        // ignore
      }
    },
    [activeRoomCode, cloudUser],
  );

  const removeMessage = useCallback(
    async (messageId: string) => {
      if (!activeRoomCode) return;
      try {
        await deleteRoomMessage(activeRoomCode, messageId);
      } catch {
        showToast('Não foi possível apagar a mensagem.');
      }
    },
    [activeRoomCode, showToast],
  );

  const copyInviteLink = useCallback(
    (codeOverride?: string) => {
      const targetCode = codeOverride || activeRoomCode;
      if (!targetCode) return;
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('sala', targetCode);
        url.hash = '';
        navigator.clipboard?.writeText(url.toString()).catch(() => {});
        showToast(`Link da sala ${targetCode} copiado!`);
      } catch {
        navigator.clipboard?.writeText(targetCode).catch(() => {});
        showToast(`Código ${targetCode} copiado!`);
      }
    },
    [activeRoomCode, showToast],
  );

  return {
    activeRoomCode,
    room,
    participants,
    messages,
    roomBusy,
    roomError,
    isHost,
    canControlPlayback,
    myParticipant,
    pendingInviteCode,
    clearPendingInviteCode: () => setPendingInviteCode(null),
    createRoom,
    joinRoom,
    leaveRoom,
    closeRoom,
    syncPlayback,
    changeRoomMedia,
    setControlLock,
    setReady,
    sendMessage,
    reactToMessage,
    removeMessage,
    copyInviteLink,
  };
}
