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
  buildMemberIdentity,
  checkPartyServerHealth,
  getCustomPartyServerUrl,
  resolvePartyEndpoints,
  setCustomPartyServerUrl,
  WatchPartyClient,
  type PartyInitialPlayback,
  type SendMessageInput,
  type WatchPartyHealth,
} from '../services/watchParty';

export interface UseWatchPartyOptions {
  cloudUser: User | null;
  activeProfile: NuvioProfile;
  showToast: (msg: string) => void;
}

export function useWatchParty({ cloudUser, activeProfile, showToast }: UseWatchPartyOptions) {
  const [room, setRoom] = useState<WatchRoomDoc | null>(null);
  const [participants, setParticipants] = useState<WatchRoomParticipant[]>([]);
  const [messages, setMessages] = useState<PartyMessage[]>([]);
  const [myUid, setMyUid] = useState<string>('');
  const [roomBusy, setRoomBusy] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<
    'disconnected' | 'connecting' | 'connected' | 'reconnecting'
  >('disconnected');
  const [serverHealth, setServerHealth] = useState<WatchPartyHealth | null>(null);
  const [customServerUrl, setCustomServerUrlState] = useState<string>(() => getCustomPartyServerUrl());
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

  const clientRef = useRef<WatchPartyClient | null>(null);
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const memberIdentity = useMemo(
    () => buildMemberIdentity(activeProfile, cloudUser),
    [activeProfile, cloudUser],
  );

  // Initialize singleton WebSocket client
  useEffect(() => {
    const client = new WatchPartyClient({
      onConnectionChange: (status) => {
        setConnectionStatus(status);
      },
      onRoomInit: ({ room: nextRoom, participants: nextMembers, messages: nextMsgs, memberUid }) => {
        setRoom(nextRoom);
        setParticipants(nextMembers);
        setMessages(nextMsgs);
        setMyUid(memberUid);
        setRoomError(null);
      },
      onRoomUpdate: (nextRoom) => {
        setRoom(nextRoom);
        setRoomError(null);
      },
      onRoomClosed: () => {
        setRoom(null);
        setParticipants([]);
        setMessages([]);
        setRoomError('A sala foi encerrada pelo anfitrião.');
        showToastRef.current('A sala foi encerrada pelo anfitrião.');
      },
      onParticipants: (nextMembers) => {
        setParticipants(nextMembers);
      },
      onMessage: (newMsg) => {
        // Idempotent message append guarded by message ID (usado no modo WebSocket)
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          return [...prev, newMsg];
        });
      },
      onMessagesReplace: (nextMsgs) => {
        setMessages(nextMsgs);
      },
      onMessageReactions: (messageId, reactions) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)),
        );
      },
      onMessageDeleted: (messageId) => {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      },
      onError: (errMsg) => {
        setRoomError(errMsg);
        showToastRef.current(errMsg);
      },
    });
    clientRef.current = client;

    return () => {
      client.destroy();
      clientRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!cloudUser) {
      clientRef.current?.leaveRoom();
      setRoom(null);
      setParticipants([]);
      setMessages([]);
      setRoomError(null);
    }
  }, [cloudUser]);

  const refreshServerHealth = useCallback(async () => {
    const health = await checkPartyServerHealth();
    setServerHealth(health);
    return health;
  }, []);

  useEffect(() => {
    void refreshServerHealth();
  }, [refreshServerHealth, customServerUrl]);

  const updateServerUrl = useCallback(
    async (rawUrl: string) => {
      try {
        const cleaned = setCustomPartyServerUrl(rawUrl);
        setCustomServerUrlState(cleaned);
        const health = await checkPartyServerHealth();
        setServerHealth(health);
        clientRef.current?.reconnectNow();
        showToast(
          cleaned
            ? health.ok
              ? 'Servidor personalizado conectado!'
              : 'Servidor salvo, mas não respondeu ao teste.'
            : 'Usando o servidor integrado do Animix.',
        );
        return health;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Endereço de servidor inválido.';
        showToast(msg);
        throw err;
      }
    },
    [showToast],
  );

  const activeRoomCode = room?.active ? room.roomCode : null;
  const effectiveUid = myUid || memberIdentity.uid;

  const isHost = useMemo(
    () => Boolean(room && room.active && effectiveUid && room.hostUid === effectiveUid),
    [room, effectiveUid],
  );

  const canControlPlayback = useMemo(
    () =>
      Boolean(
        room &&
          room.active &&
          (room.hostUid === effectiveUid || room.controlLock === 'everyone'),
      ),
    [room, effectiveUid],
  );

  const myParticipant = useMemo(
    () => participants.find((p) => p.uid === effectiveUid) ?? null,
    [participants, effectiveUid],
  );

  const createRoom = useCallback(
    async (
      meta: MetaPreview,
      episode?: EpisodeVideo,
      controlLock: PartyControlLock = 'host_only',
      initialPlayback?: PartyInitialPlayback,
    ) => {
      if (!cloudUser) {
        const msg = 'Faça login com sua conta Google para usar a Sessão em grupo.';
        setRoomError(msg);
        showToast(msg);
        return null;
      }
      const client = clientRef.current;
      if (!client) return null;
      setRoomBusy(true);
      setRoomError(null);
      try {
        const created = await client.createRoom(memberIdentity, meta, episode, controlLock, initialPlayback);
        setPendingInviteCode(null);
        showToast(`Sala ${created.roomCode} criada!`);
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Não foi possível criar a sala.';
        setRoomError(msg);
        showToast(msg);
        return null;
      } finally {
        setRoomBusy(false);
      }
    },
    [cloudUser, memberIdentity, showToast],
  );

  const joinRoom = useCallback(
    async (code: string) => {
      if (!cloudUser) {
        const msg = 'Faça login com sua conta Google para entrar em uma Sessão em grupo.';
        setRoomError(msg);
        showToast(msg);
        return null;
      }
      const client = clientRef.current;
      if (!client) return null;
      setRoomBusy(true);
      setRoomError(null);
      try {
        const joined = await client.joinRoom(code, memberIdentity);
        setPendingInviteCode(null);
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.has('sala')) {
            url.searchParams.delete('sala');
            window.history.replaceState({}, '', url.toString());
          }
        } catch {
          // ignore history errors
        }
        showToast(`Você entrou na sala ${joined.roomCode}!`);
        return joined;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Código de sala inválido ou encerrado.';
        setRoomError(msg);
        showToast(msg);
        return null;
      } finally {
        setRoomBusy(false);
      }
    },
    [cloudUser, memberIdentity, showToast],
  );

  const leaveRoom = useCallback(async () => {
    clientRef.current?.leaveRoom();
    setRoom(null);
    setParticipants([]);
    setMessages([]);
    setRoomError(null);
    showToast('Você saiu da sala.');
  }, [showToast]);

  const closeRoom = useCallback(async () => {
    if (!activeRoomCode || !isHost) return;
    const code = activeRoomCode;
    clientRef.current?.closeRoom();
    setRoom(null);
    setParticipants([]);
    setMessages([]);
    setRoomError(null);
    showToast(`Sala ${code} encerrada.`);
  }, [activeRoomCode, isHost, showToast]);

  const syncPlayback = useCallback(
    (patch: { playbackStatus: 'playing' | 'paused'; positionSeconds: number; playbackRate?: number }) => {
      if (!activeRoomCode || !canControlPlayback) return;
      clientRef.current?.syncPlayback(patch);
    },
    [activeRoomCode, canControlPlayback],
  );

  const changeRoomMedia = useCallback(
    (meta: MetaPreview, episode?: EpisodeVideo) => {
      if (!activeRoomCode || !isHost) return;
      clientRef.current?.changeMedia(meta, episode);
    },
    [activeRoomCode, isHost],
  );

  const setControlLock = useCallback(
    (next: PartyControlLock) => {
      if (!activeRoomCode || !isHost) return;
      clientRef.current?.setControlLock(next);
      showToast(next === 'everyone' ? 'Todos podem controlar o player.' : 'Apenas o anfitrião controla.');
    },
    [activeRoomCode, isHost, showToast],
  );

  const setReady = useCallback(
    (ready: boolean) => {
      if (!activeRoomCode) return;
      clientRef.current?.setReady(ready);
    },
    [activeRoomCode],
  );

  const sendMessage = useCallback(
    async (input: SendMessageInput) => {
      try {
        await clientRef.current?.sendMessage(input);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao enviar mensagem.';
        showToast(msg);
      }
    },
    [showToast],
  );

  const reactToMessage = useCallback(
    (message: PartyMessage, emoji: string) => {
      if (!activeRoomCode) return;
      clientRef.current?.reactToMessage(message.id, emoji);
    },
    [activeRoomCode],
  );

  const removeMessage = useCallback(
    (messageId: string) => {
      if (!activeRoomCode) return;
      clientRef.current?.deleteMessage(messageId);
    },
    [activeRoomCode],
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

  const activeServerEndpoint = useMemo(() => resolvePartyEndpoints().wsUrl, [customServerUrl]);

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
    currentUserUid: effectiveUid,
    connectionStatus,
    serverHealth,
    customServerUrl,
    activeServerEndpoint,
    pendingInviteCode,
    clearPendingInviteCode: () => setPendingInviteCode(null),
    refreshServerHealth,
    updateServerUrl,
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
