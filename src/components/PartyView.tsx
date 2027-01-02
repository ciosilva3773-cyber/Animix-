import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Copy,
  Crown,
  Film,
  Link2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  EpisodeVideo,
  MediaType,
  MetaPreview,
  PartyControlLock,
  PartyMessage,
  WatchRoomDoc,
  WatchRoomParticipant,
} from '../types/nuvio';
import type { SendMessageInput, WatchPartyHealth } from '../services/watchParty';
import { searchRealAnime } from '../services/xperienceAnime';
import { extractRoomCodeFromInput } from '../data/partyStickers';
import { resolveAnimeAgeRating } from '../utils/ageRating';
import { formatMmSs } from '../utils/endsAt';
import { AgeRatingBadge } from './AgeRatingBadge';
import { MediaImage } from './MediaImage';
import { PartyChatPanel } from './PartyChatPanel';

import { ProfileAvatar } from './ProfileAvatar';
import { NuvioProfile } from '../types/nuvio';

interface PartyViewProps {
  meta: MetaPreview;
  allKnownMeta?: MetaPreview[];
  signedIn: boolean;
  currentUserUid?: string;
  activeProfile?: NuvioProfile;
  room: WatchRoomDoc | null;
  participants: WatchRoomParticipant[];
  messages: PartyMessage[];
  isHost: boolean;
  roomBusy: boolean;
  roomError: string | null;
  myParticipant: WatchRoomParticipant | null;
  initialJoinCode?: string | null;
  serverHealth?: WatchPartyHealth | null;
  customServerUrl?: string;
  activeServerEndpoint?: string;
  onUpdateServerUrl?: (url: string) => Promise<WatchPartyHealth>;
  onRefreshServerHealth?: () => Promise<WatchPartyHealth>;
  onResolveMeta?: (type: MediaType, id: string, hint?: MetaPreview) => Promise<MetaPreview | null>;
  onChangeRoomMedia?: (meta: MetaPreview, episode?: EpisodeVideo) => Promise<void> | void;
  onSignIn: () => void;
  onClose: () => void;
  onCreateRoom: (
    meta: MetaPreview,
    controlLock: PartyControlLock,
    episode?: EpisodeVideo,
  ) => Promise<WatchRoomDoc | null>;
  onJoinRoom: (code: string) => Promise<WatchRoomDoc | null>;
  onLeaveRoom: () => void;
  onCloseRoom: () => void;
  onSetControlLock: (next: PartyControlLock) => void;
  onToggleReady: (ready: boolean) => void;
  onPlaySynced: (room: WatchRoomDoc) => void;
  onSendMessage: (input: SendMessageInput) => Promise<void> | void;
  onReact: (message: PartyMessage, emoji: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onCopyCode: (code: string) => void;
  onCopyInviteLink: (code: string) => void;
  onJumpToTimestamp?: (seconds: number) => void;
}

export const PartyView: React.FC<PartyViewProps> = ({
  meta,
  allKnownMeta = [],
  signedIn,
  currentUserUid,
  activeProfile,
  room,
  participants,
  messages,
  isHost,
  roomBusy,
  roomError,
  myParticipant,
  initialJoinCode,
  serverHealth,
  customServerUrl = '',
  activeServerEndpoint,
  onUpdateServerUrl,
  onRefreshServerHealth,
  onResolveMeta,
  onChangeRoomMedia,
  onSignIn,
  onClose,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onCloseRoom,
  onSetControlLock,
  onToggleReady,
  onPlaySynced,
  onSendMessage,
  onReact,
  onDeleteMessage,
  onCopyCode,
  onCopyInviteLink,
  onJumpToTimestamp,
}) => {
  const [joinInput, setJoinInput] = useState(initialJoinCode || '');
  const [createLock, setCreateLock] = useState<PartyControlLock>('host_only');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverDraft, setServerDraft] = useState(customServerUrl);
  const [serverError, setServerError] = useState<string | null>(null);
  const [savingServer, setSavingServer] = useState(false);

  // Selected content & episode before room creation
  const [selectedMeta, setSelectedMeta] = useState<MetaPreview>(meta);
  const [selectedEpisode, setSelectedEpisode] = useState<EpisodeVideo | undefined>(meta.videos?.[0]);

  // Content picker modal state (works before AND after room creation)
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState<MetaPreview[]>([]);
  const [pickerSearching, setPickerSearching] = useState(false);
  const [pickerCandidate, setPickerCandidate] = useState<MetaPreview | null>(null);
  const [pickerLoadingEp, setPickerLoadingEp] = useState(false);

  useEffect(() => {
    setSelectedMeta(meta);
    setSelectedEpisode(meta.videos?.[0]);
  }, [meta]);

  useEffect(() => {
    if (!pickerOpen) return;
    const clean = pickerQuery.trim();
    if (clean.length < 2) {
      setPickerResults(allKnownMeta.slice(0, 24));
      setPickerSearching(false);
      return;
    }
    const q = clean.toLowerCase();
    const localHits = allKnownMeta.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 12);
    setPickerResults(localHits);
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setPickerSearching(true);
      try {
        const remote = await searchRealAnime(clean);
        if (!cancelled) {
          const seen = new Set<string>();
          const merged: MetaPreview[] = [];
          for (const item of [...remote, ...localHits]) {
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            merged.push(item);
          }
          setPickerResults(merged);
        }
      } catch {
        // mantém resultados locais
      } finally {
        if (!cancelled) setPickerSearching(false);
      }
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pickerOpen, pickerQuery, allKnownMeta]);

  const openContentPicker = () => {
    setPickerCandidate(null);
    setPickerQuery('');
    setPickerResults(allKnownMeta.slice(0, 24));
    setPickerOpen(true);
  };

  const handlePickCandidate = async (candidate: MetaPreview) => {
    setPickerCandidate(candidate);
    if (candidate.type === 'movie') return;
    if (candidate.videos && candidate.videos.length > 0) return;
    if (!onResolveMeta) return;
    setPickerLoadingEp(true);
    try {
      const resolved = await onResolveMeta(candidate.type, candidate.id, candidate);
      if (resolved) setPickerCandidate(resolved);
    } finally {
      setPickerLoadingEp(false);
    }
  };

  const handleConfirmMediaChoice = async (target: MetaPreview, ep?: EpisodeVideo) => {
    setPickerOpen(false);
    setPickerCandidate(null);
    if (room && isHost && onChangeRoomMedia) {
      await onChangeRoomMedia(target, ep ?? target.videos?.[0]);
      setSelectedMeta(target);
      setSelectedEpisode(ep ?? target.videos?.[0]);
    } else {
      setSelectedMeta(target);
      setSelectedEpisode(ep ?? target.videos?.[0]);
    }
  };

  useEffect(() => {
    setServerDraft(customServerUrl);
  }, [customServerUrl]);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinInput(initialJoinCode);
    }
  }, [initialJoinCode]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractRoomCodeFromInput(joinInput);
    if (!cleaned) return;
    await onJoinRoom(cleaned);
  };

  const handleCopyInvite = (code: string) => {
    onCopyInviteLink(code);
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 1800);
  };

  const readyCount = participants.filter((p) => p.ready).length;

  return (
    <div className="fixed inset-0 z-[58] bg-[#090909] flex flex-col overflow-y-auto animate-nuvio-sheet">
      {/* Cabeçalho — posição original do Nuvio */}
      <div className="sticky top-0 z-20 pt-[var(--safe-top)] bg-[#090909]/92 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full glass-chip text-white flex items-center justify-center hover:bg-white/15 transition cursor-pointer shrink-0"
            aria-label="Voltar"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="text-center min-w-0">
            <div className="text-[15px] font-semibold text-white truncate">Assistir juntos</div>
            <div className="text-[11px] text-[#A3A3A8] flex items-center justify-center gap-1.5 tabular-nums">
              {room ? (
                <>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      room.active ? 'bg-[#22c55e] pulse-dot' : 'bg-[#6E6E73]'
                    }`}
                  />
                  <span className={room.active ? 'text-[#22c55e]' : 'text-[#A3A3A8]'}>
                    {room.active ? `Sala sincronizada · ${participants.length}` : 'Sala encerrada'}
                  </span>
                </>
              ) : (
                <span>Sincronização em tempo real</span>
              )}
            </div>
          </div>

          {room ? (
            <button
              type="button"
              onClick={() => onCopyCode(room.roomCode)}
              className="h-8 px-3 rounded-full glass-chip text-[11.5px] font-mono-num text-white inline-flex items-center gap-1.5 hover:bg-white/15 transition cursor-pointer shrink-0 whitespace-nowrap"
              title="Copiar código da sala"
            >
              <span>{room.roomCode}</span>
              <Copy className="w-3 h-3 opacity-80" />
            </button>
          ) : (
            <div className="w-9 shrink-0" />
          )}
        </div>
      </div>

      {/* Coluna única centralizada — preservando exatamente a posição do Nuvio */}
      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 pb-[calc(3rem+var(--safe-bottom))]">
        {!signedIn ? (
          <section className="rounded-3xl bg-[#171717] border border-white/10 p-6 sm:p-8 text-center max-w-md mx-auto mt-6 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-[var(--nuvio-accent)]/15 border border-[var(--nuvio-accent)]/35 mx-auto flex items-center justify-center mb-4">
              <Users className="w-6 h-6 text-[var(--nuvio-accent)]" />
            </div>
            <h2 className="font-display text-[19px] sm:text-[21px] font-bold text-white tracking-tight">
              Sessão em grupo exclusiva para contas logadas
            </h2>
            <p className="text-[13px] text-[#A3A3A8] leading-relaxed mt-2">
              {initialJoinCode
                ? `Faça login com sua conta Google para entrar na sala ${initialJoinCode} e assistir sincronizado com amigos.`
                : 'Entre com sua conta Google para criar salas sincronizadas, convidar amigos e conversar no chat em tempo real.'}
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="mt-6 w-full h-11 px-6 rounded-xl text-[13.5px] font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer transition hover:opacity-92 active:scale-[0.98]"
              style={{ backgroundColor: 'var(--nuvio-accent)' }}
            >
              <LogIn className="w-4 h-4" />
              <span>Entrar com Google</span>
            </button>
          </section>
        ) : !room ? (
          <>
            {/* Criar sala */}
            <section className="rounded-2xl overflow-hidden border border-white/10 bg-[#171717]">
              <div className="relative h-[185px] sm:h-[220px] nuvio-grain bg-[#121215]">
                {selectedMeta.name ? (
                  <MediaImage
                    src={selectedMeta.background || selectedMeta.poster}
                    alt={selectedMeta.name}
                    className="w-full h-full object-cover"
                    fallbackLabel={selectedMeta.name}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-center px-6 pb-8">
                    <Film className="w-8 h-8 text-[#6E6E73] mb-2" />
                    <div className="text-[14px] font-semibold text-white">
                      Nenhum anime escolhido ainda
                    </div>
                    <p className="text-[12px] text-[#8E8E93] mt-0.5">
                      Toque em “Escolher conteúdo” para selecionar o anime e episódio da sessão.
                    </p>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/40 to-black/15 pointer-events-none" />
                <button
                  type="button"
                  onClick={openContentPicker}
                  className="absolute top-3 right-3 h-8 px-3 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-[11.5px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition backdrop-blur-md"
                >
                  <Film className="w-3.5 h-3.5" />
                  {selectedMeta.name ? 'Trocar conteúdo' : 'Escolher conteúdo'}
                </button>
                <div className="absolute left-4 right-4 bottom-4 flex items-end justify-between gap-4">
                  <div className="min-w-0">
                    {selectedMeta.name && (
                      <>
                        <div className="flex items-center gap-2 mb-1">
                          <AgeRatingBadge rating={resolveAnimeAgeRating(selectedMeta)} size="xs" />
                          <span className="text-[10.5px] text-white/80 font-medium">
                            {selectedMeta.year ? `${selectedMeta.year} · ` : ''}
                            {selectedMeta.type === 'movie' ? 'Filme' : 'Série'}
                          </span>
                        </div>
                        <div className="font-display text-[21px] sm:text-[25px] font-bold text-white leading-tight truncate">
                          {selectedMeta.name}
                        </div>
                        {selectedEpisode && selectedMeta.type !== 'movie' && (
                          <div className="text-[12px] text-white/80 truncate mt-0.5">
                            T{selectedEpisode.season} · Ep {selectedEpisode.episode}
                            {selectedEpisode.title ? ` · ${selectedEpisode.title}` : ''}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={roomBusy}
                    onClick={() => {
                      if (!selectedMeta.name) {
                        openContentPicker();
                        return;
                      }
                      void onCreateRoom(selectedMeta, createLock, selectedEpisode);
                    }}
                    className="h-10 px-5 rounded-xl text-[13px] font-semibold text-white cursor-pointer shrink-0 disabled:opacity-50 transition hover:opacity-92 active:scale-[0.98] whitespace-nowrap"
                    style={{ backgroundColor: 'var(--nuvio-accent)' }}
                  >
                    {roomBusy ? 'Criando...' : selectedMeta.name ? 'Criar sala' : 'Escolher anime'}
                  </button>
                </div>
              </div>

              <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/8">
                <span className="text-[12.5px] text-[#A3A3A8]">Controle da reprodução:</span>
                <div className="flex items-center gap-1 p-0.5 rounded-xl bg-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setCreateLock('host_only')}
                    className={`h-8 px-3 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                      createLock === 'host_only'
                        ? 'bg-white text-[#090909]'
                        : 'text-[#A3A3A8] hover:text-white'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Só anfitrião
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateLock('everyone')}
                    className={`h-8 px-3 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                      createLock === 'everyone'
                        ? 'bg-white text-[#090909]'
                        : 'text-[#A3A3A8] hover:text-white'
                    }`}
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Todos
                  </button>
                </div>
              </div>
            </section>

            {/* Entrar em sala existente */}
            <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3">
              <div>
                <h2 className="text-[14px] font-semibold text-white">Entrar com código ou link</h2>
                <p className="text-[12px] text-[#A3A3A8] mt-0.5">
                  Recebeu um convite? Cole o código (ex.: AMX-7K4) ou o link da sala.
                </p>
              </div>
              <form onSubmit={handleJoinSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="AMX-7K4 ou link da sala..."
                  className="flex-1 h-10 px-3.5 rounded-xl bg-black/55 border border-white/10 text-[13px] font-mono-num text-white placeholder-[#6E6E73] outline-none focus:border-[var(--nuvio-accent)] uppercase min-w-0"
                />
                <button
                  type="submit"
                  disabled={roomBusy || extractRoomCodeFromInput(joinInput).length < 4}
                  className="h-10 px-5 rounded-xl bg-white text-[#090909] text-[13px] font-semibold cursor-pointer shrink-0 disabled:opacity-40 transition hover:opacity-92 whitespace-nowrap"
                >
                  {roomBusy ? 'Entrando...' : 'Entrar'}
                </button>
              </form>
              {roomError && <div className="text-[12px] text-[#FF4D5A]">{roomError}</div>}
              <div className="flex items-center gap-2 text-[11.5px] text-[#8E8E93] pt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#22c55e] shrink-0" />
                <span>Play, pause, tempo, GIFs, figurinhas e reações sincronizados ao vivo.</span>
              </div>
            </section>

            {/* Servidor Watch Party (padrão integrado do Animix ou servidor personalizado estilo Nuvio) */}
            <section className="rounded-2xl bg-[#141416] border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.03] transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Server className="w-4 h-4 text-[#A3A3A8] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-white truncate">
                      Servidor de salas
                    </div>
                    <div className="text-[11px] text-[#A3A3A8] flex items-center gap-1.5 truncate">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          serverHealth?.ok ? 'bg-[#22c55e]' : 'bg-[#E8B552]'
                        }`}
                      />
                      <span className="truncate">
                        {customServerUrl
                          ? `Personalizado · ${serverHealth?.ok ? 'Conectado' : 'Verificar endereço'}`
                          : serverHealth?.ok
                            ? serverHealth.engine.includes('Firestore')
                              ? 'Nuvem oficial do Animix ativa (Firestore)'
                              : 'Servidor integrado Animix ativo'
                            : 'Conectando ao servidor...'}
                      </span>
                    </div>
                  </div>
                </div>
                <span className="text-[11.5px] text-[#A3A3A8] shrink-0">
                  {showServerConfig ? 'Ocultar' : 'Configurar'}
                </span>
              </button>

              {showServerConfig && (
                <div className="px-4 pb-4 pt-2 border-t border-white/8 space-y-2.5">
                  <div className="text-[11.5px] text-[#A3A3A8] leading-relaxed">
                    Por padrão o app usa o servidor WebSocket integrado. Se quiser usar um servidor
                    compatível externo (estilo Nuvio), informe o endereço abaixo.
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={serverDraft}
                      onChange={(e) => {
                        setServerDraft(e.target.value);
                        setServerError(null);
                      }}
                      placeholder={activeServerEndpoint || 'https://meu-servidor.com'}
                      className="flex-1 h-9 px-3 rounded-xl bg-black/55 border border-white/10 text-[12px] font-mono-num text-white placeholder-[#6E6E73] outline-none focus:border-[var(--nuvio-accent)] min-w-0"
                    />
                    <button
                      type="button"
                      disabled={savingServer || !onUpdateServerUrl}
                      onClick={async () => {
                        if (!onUpdateServerUrl) return;
                        setSavingServer(true);
                        setServerError(null);
                        try {
                          await onUpdateServerUrl(serverDraft);
                        } catch (err) {
                          setServerError(
                            err instanceof Error ? err.message : 'Endereço inválido.',
                          );
                        } finally {
                          setSavingServer(false);
                        }
                      }}
                      className="h-9 px-3.5 rounded-xl bg-white text-[#090909] text-[12px] font-semibold cursor-pointer shrink-0 disabled:opacity-45"
                    >
                      {savingServer ? 'Salvando...' : 'Salvar'}
                    </button>
                  </div>
                  {serverError && (
                    <div className="text-[11.5px] text-[#FF4D5A]">{serverError}</div>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => void onRefreshServerHealth?.()}
                      className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11.5px] text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Testar conexão
                    </button>
                    {customServerUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setServerDraft('');
                          void onUpdateServerUrl?.('');
                        }}
                        className="h-8 px-3 rounded-lg text-[11.5px] text-[#A3A3A8] hover:text-white cursor-pointer"
                      >
                        Usar servidor padrão
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          </>
        ) : (
          /* Sala ativa — exatamente a mesma ordem e proporção do Nuvio: Banner -> Participantes -> Chat */
          <>
            {/* 1. Banner do título na sala */}
            <section className="rounded-2xl overflow-hidden border border-white/10 bg-[#171717]">
              <div className="relative h-[170px] sm:h-[210px] nuvio-grain">
                <MediaImage
                  src={room.background || room.poster || meta.background || meta.poster}
                  alt={room.title}
                  className="w-full h-full object-cover"
                  fallbackLabel={room.title}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent" />
                <div className="absolute left-4 right-4 bottom-4 flex items-end justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1 text-[11px] text-white/85">
                      {room.playbackStatus === 'playing' ? (
                        <span className="inline-flex items-center gap-1 text-[#22c55e] font-medium">
                          <Play className="w-3 h-3 fill-current" /> Reproduzindo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#E8B552] font-medium">
                          <Pause className="w-3 h-3 fill-current" /> Pausado
                        </span>
                      )}
                      <span className="text-white/40">·</span>
                      <span className="font-mono-num">{formatMmSs(room.positionSeconds)}</span>
                    </div>
                    <div className="font-display text-[21px] sm:text-[26px] font-bold text-white leading-tight truncate">
                      {room.title}
                    </div>
                    {room.episodeNumber ? (
                      <div className="text-[12px] text-[#D1D1D6] truncate mt-0.5">
                        T{room.seasonNumber ?? 1} · Ep {room.episodeNumber}
                        {room.episodeTitle ? ` · ${room.episodeTitle}` : ''}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={!room.active}
                    onClick={() => onPlaySynced(room)}
                    className="nv-btn-primary px-5 h-10 rounded-xl text-[13px] font-semibold cursor-pointer shrink-0 disabled:opacity-45 whitespace-nowrap"
                  >
                    Entrar
                  </button>
                </div>
              </div>

              {/* Barra compacta de ações da sala */}
              <div className="px-4 py-2.5 border-t border-white/8 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyInvite(room.roomCode)}
                    className="h-8 px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] text-[12px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                  >
                    {copiedInvite ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#22c55e]" />
                        Link copiado
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" />
                        Convidar
                      </>
                    )}
                  </button>

                  {isHost ? (
                    <>
                      {onChangeRoomMedia && (
                        <button
                          type="button"
                          onClick={openContentPicker}
                          className="h-8 px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] text-[12px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                        >
                          <Film className="w-3.5 h-3.5" />
                          Trocar anime / ep
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onSetControlLock(room.controlLock === 'host_only' ? 'everyone' : 'host_only')
                        }
                        className="h-8 px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] text-[12px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                      >
                        {room.controlLock === 'host_only' ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            Só anfitrião
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3.5 h-3.5 text-[#22c55e]" />
                            Todos controlam
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggleReady(!(myParticipant?.ready ?? false))}
                      className={`h-8 px-3 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                        myParticipant?.ready
                          ? 'bg-[#22c55e]/20 border border-[#22c55e]/40 text-[#4ADE80]'
                          : 'bg-white/[0.07] text-white hover:bg-white/[0.13]'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {myParticipant?.ready ? 'Pronto' : 'Marcar pronto'}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="h-8 px-2.5 rounded-lg text-[11.5px] text-[#A3A3A8] hover:text-white hover:bg-white/[0.08] inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sair
                  </button>
                  {isHost && (
                    <button
                      type="button"
                      onClick={onCloseRoom}
                      className="h-8 px-2.5 rounded-lg text-[11.5px] text-[#FF4D5A] hover:bg-[#E52338]/15 cursor-pointer transition whitespace-nowrap"
                    >
                      Encerrar
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* 2. Participantes — proporção horizontal limpa como no Nuvio */}
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[13.5px] font-semibold text-white">
                  Participantes ({participants.length})
                </h2>
                <span className="text-[11.5px] text-[#A3A3A8] tabular-nums">
                  {readyCount}/{participants.length} prontos
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {participants.map((member) => {
                  const isMe = member.uid === currentUserUid;
                  return (
                    <div
                      key={member.uid}
                      className="rounded-2xl bg-[#171717] border border-white/10 p-3 text-center"
                    >
                      <ProfileAvatar
                        profile={{
                          name: member.name,
                          initials: member.initials,
                          avatarColorHex: member.color,
                          avatarUrl: member.avatarUrl || (isMe ? activeProfile?.avatarUrl : undefined),
                        }}
                        className="w-10 h-10 mx-auto rounded-full text-[13px]"
                      />
                      <div className="text-[12.5px] font-medium text-white mt-2 flex items-center justify-center gap-1 truncate">
                        <span className="truncate">
                          {member.name}
                          {isMe ? ' (você)' : ''}
                        </span>
                        {member.role === 'host' && (
                          <Crown className="w-3 h-3 text-[#E8B552] shrink-0" />
                        )}
                      </div>
                      <div
                        className={`text-[11px] ${
                          member.ready ? 'text-[#22c55e]' : 'text-[#A3A3A8]'
                        }`}
                      >
                        {member.ready ? 'Pronto' : 'Aguardando'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. Chat da sala — largura total abaixo dos participantes, exatamente como no Nuvio */}
            <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-[13.5px] font-semibold text-white">Chat da sala</h2>
                <span className="text-[11px] text-[#8E8E93]">
                  Deslize para responder · Segure para reagir
                </span>
              </div>
              <PartyChatPanel
                messages={messages}
                currentUserUid={currentUserUid}
                isHost={isHost}
                onSendMessage={onSendMessage}
                onReact={onReact}
                onDelete={onDeleteMessage}
                onJumpToTimestamp={onJumpToTimestamp}
              />
            </section>
          </>
        )}
      </div>

      {/* Modal de escolha de anime e episódio (antes ou depois de criar a sala) */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-[72] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-animix-backdrop"
          onClick={() => {
            setPickerOpen(false);
            setPickerCandidate(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Escolher anime e episódio"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xl max-h-[85vh] rounded-t-3xl sm:rounded-3xl bg-[#141416] border border-white/12 flex flex-col overflow-hidden animate-nuvio-sheet shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {pickerCandidate && (
                  <button
                    type="button"
                    onClick={() => setPickerCandidate(null)}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/18 text-white flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="Voltar para busca"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}
                <h3 className="text-[16px] font-semibold text-white truncate">
                  {pickerCandidate ? pickerCandidate.name : 'Escolher anime ou filme'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  setPickerCandidate(null);
                }}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/18 text-white flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Fechar seletor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!pickerCandidate ? (
              <div className="flex-1 min-h-0 flex flex-col p-4 gap-3 overflow-hidden">
                <div className="relative shrink-0">
                  <Search className="w-4 h-4 text-[#8E8E93] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Buscar anime ou filme..."
                    className="w-full h-11 pl-10 pr-9 rounded-xl bg-black/55 border border-white/12 text-[13.5px] text-white placeholder-[#6E6E73] outline-none focus:border-[var(--nuvio-accent)]"
                  />
                  {pickerSearching && (
                    <Loader2 className="w-4 h-4 text-[var(--nuvio-accent)] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                  )}
                </div>

                <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {pickerResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handlePickCandidate(item)}
                      className="text-left group cursor-pointer focus:outline-none animix-card-press"
                    >
                      <div className="aspect-[2/3] rounded-xl overflow-hidden bg-[#1D1D20] border border-white/8 group-hover:border-[var(--nuvio-accent)] transition">
                        <MediaImage
                          src={item.poster}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          fallbackLabel={item.name}
                        />
                      </div>
                      <div className="text-[11.5px] font-medium text-white mt-1.5 line-clamp-2 leading-tight">
                        {item.name}
                      </div>
                    </button>
                  ))}
                  {!pickerSearching && pickerResults.length === 0 && (
                    <div className="col-span-full py-10 text-center text-[13px] text-[#8E8E93]">
                      Nenhum resultado encontrado. Tente outro nome.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col p-4 gap-3 overflow-y-auto">
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/8 shrink-0">
                  <div className="w-14 aspect-[2/3] rounded-lg overflow-hidden bg-[#1D1D20] shrink-0">
                    <MediaImage
                      src={pickerCandidate.poster}
                      alt={pickerCandidate.name}
                      className="w-full h-full object-cover"
                      fallbackLabel={pickerCandidate.name}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-semibold text-white truncate">
                      {pickerCandidate.name}
                    </div>
                    <div className="text-[12px] text-[#A3A3A8] mt-0.5">
                      {pickerCandidate.year} · {pickerCandidate.type === 'movie' ? 'Filme' : 'Série'}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleConfirmMediaChoice(pickerCandidate, pickerCandidate.videos?.[0])
                      }
                      className="mt-2.5 h-8 px-3.5 rounded-lg text-[12px] font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--nuvio-accent)' }}
                    >
                      {room ? 'Trocar para este título' : 'Usar este título'}
                    </button>
                  </div>
                </div>

                {pickerCandidate.type !== 'movie' && (
                  <div className="space-y-2">
                    <div className="text-[12px] font-medium text-[#A3A3A8] px-1">
                      Ou escolha um episódio específico:
                    </div>
                    {pickerLoadingEp ? (
                      <div className="py-8 flex items-center justify-center gap-2 text-[12.5px] text-[#A3A3A8]">
                        <Loader2 className="w-4 h-4 animate-spin text-[var(--nuvio-accent)]" />
                        Carregando episódios...
                      </div>
                    ) : pickerCandidate.videos && pickerCandidate.videos.length > 0 ? (
                      <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                        {pickerCandidate.videos.map((ep) => (
                          <button
                            key={ep.id}
                            type="button"
                            onClick={() => void handleConfirmMediaChoice(pickerCandidate, ep)}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/8 text-left flex items-center justify-between gap-2 cursor-pointer transition"
                          >
                            <span className="text-[12.5px] text-white truncate">
                              <span className="font-mono-num text-[#A3A3A8] mr-2">
                                T{ep.season}E{ep.episode}
                              </span>
                              {ep.title || `Episódio ${ep.episode}`}
                            </span>
                            <Play className="w-3.5 h-3.5 text-white/60 shrink-0" />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="py-6 text-center text-[12px] text-[#8E8E93]">
                        Nenhum episódio detalhado disponível. Toque no botão acima para selecionar o título.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
