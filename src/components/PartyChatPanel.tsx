import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  Clock,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ANIMATED_BADGE_STICKERS,
  ANIME_IMAGE_STICKERS,
  getStickerById,
  isSafeMediaUrl,
  loadSavedGifs,
  persistSavedGifs,
  QUICK_HYPE_PHRASES,
  QUICK_REACTIONS,
} from '../data/partyStickers';
import {
  fetchGifBatch,
  GIF_CATEGORIES,
  matchReactionsForQuery,
  type GifRepoItem,
} from '../services/gifRepository';
import { PartyMessage, SavedGifItem } from '../types/nuvio';
import type { SendMessageInput } from '../services/watchParty';
import { formatMmSs } from '../utils/endsAt';
import { SmartMediaImg } from './SmartMediaImg';

interface PartyChatPanelProps {
  messages: PartyMessage[];
  currentUserUid?: string;
  isHost: boolean;
  compact?: boolean;
  fillHeight?: boolean;
  currentVideoSeconds?: number;
  onSendMessage: (input: SendMessageInput) => Promise<void> | void;
  onReact: (message: PartyMessage, emoji: string) => void;
  onDelete: (messageId: string) => void;
  onJumpToTimestamp?: (seconds: number) => void;
}

type DrawerTab = 'gifs' | 'stickers' | 'quick' | null;
type GifSubMode = string; // category id | 'saved' | 'link'

function messagePreviewText(msg: PartyMessage): string {
  if (msg.kind === 'sticker') {
    const stk = getStickerById(msg.stickerId);
    return stk ? `Figurinha: ${stk.label}` : 'Figurinha';
  }
  if (msg.kind === 'gif') {
    return msg.text ? `GIF: ${msg.text}` : 'GIF animado';
  }
  return msg.text.slice(0, 90);
}

export const PartyChatPanel: React.FC<PartyChatPanelProps> = ({
  messages,
  currentUserUid,
  isHost,
  compact = false,
  fillHeight = false,
  currentVideoSeconds,
  onSendMessage,
  onReact,
  onDelete,
  onJumpToTimestamp,
}) => {
  const [text, setText] = useState('');
  const [drawerTab, setDrawerTab] = useState<DrawerTab>(null);
  const [replyTo, setReplyTo] = useState<PartyMessage | null>(null);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);
  const [attachTime, setAttachTime] = useState(false);

  // Integrated GIF repository state
  const [gifMode, setGifMode] = useState<GifSubMode>('trending');
  const [gifSearch, setGifSearch] = useState('');
  const [repoGifs, setRepoGifs] = useState<GifRepoItem[]>([]);
  const [gifsLoading, setGifsLoading] = useState(false);
  const [gifsError, setGifsError] = useState<string | null>(null);

  // Custom URL GIF state
  const [gifUrl, setGifUrl] = useState('');
  const [gifLabel, setGifLabel] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [savedGifs, setSavedGifs] = useState<SavedGifItem[]>(() => loadSavedGifs());

  const listRef = useRef<HTMLDivElement | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const loadRepoGifs = useCallback(
    async (mode: GifSubMode, queryText: string, forceRefresh = false) => {
      if (mode === 'saved' || mode === 'link') return;
      const trimmed = queryText.trim();
      const reactions = trimmed
        ? matchReactionsForQuery(trimmed)
        : (GIF_CATEGORIES.find((c) => c.id === mode) ?? GIF_CATEGORIES[0]).reactions;

      if (trimmed && reactions.length === 0) {
        setRepoGifs([]);
        setGifsError(`Nenhum GIF encontrado para "${trimmed}". Tente rindo, choque, luta ou hype.`);
        return;
      }

      setGifsLoading(true);
      setGifsError(null);
      try {
        const cacheKey = trimmed ? `q:${trimmed.toLowerCase()}` : `cat:${mode}`;
        const list = await fetchGifBatch(cacheKey, reactions, { count: 6, forceRefresh });
        setRepoGifs(list);
        if (list.length === 0) {
          setGifsError('Não foi possível carregar GIFs agora. Tente novamente.');
        }
      } catch {
        setGifsError('Não foi possível carregar GIFs agora. Tente novamente.');
      } finally {
        setGifsLoading(false);
      }
    },
    [],
  );

  // Fetch GIFs when opening GIFs tab or changing category/search
  useEffect(() => {
    if (drawerTab !== 'gifs') return;
    if (gifMode === 'saved' || gifMode === 'link') return;
    const timer = window.setTimeout(
      () => {
        void loadRepoGifs(gifMode, gifSearch, false);
      },
      gifSearch.trim() ? 320 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [drawerTab, gifMode, gifSearch, loadRepoGifs]);

  const trimmedGifUrl = gifUrl.trim();
  const isGifUrlValid = useMemo(() => isSafeMediaUrl(trimmedGifUrl), [trimmedGifUrl]);
  const savedUrlSet = useMemo(() => new Set(savedGifs.map((g) => g.url)), [savedGifs]);

  const handleSubmitText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setText('');
    const currentReply = replyTo;
    setReplyTo(null);
    await onSendMessage({
      kind: 'text',
      text: clean,
      replyTo: currentReply
        ? {
            id: currentReply.id,
            user: currentReply.user,
            preview: messagePreviewText(currentReply),
          }
        : undefined,
      videoTimestampSec:
        attachTime && typeof currentVideoSeconds === 'number' ? currentVideoSeconds : undefined,
    });
  };

  const handleSendSticker = async (stickerId: string, label: string) => {
    setDrawerTab(null);
    const currentReply = replyTo;
    setReplyTo(null);
    await onSendMessage({
      kind: 'sticker',
      text: label,
      stickerId,
      replyTo: currentReply
        ? {
            id: currentReply.id,
            user: currentReply.user,
            preview: messagePreviewText(currentReply),
          }
        : undefined,
      videoTimestampSec:
        attachTime && typeof currentVideoSeconds === 'number' ? currentVideoSeconds : undefined,
    });
  };

  const handleSendGif = async (urlToSend: string, caption = '') => {
    if (!isSafeMediaUrl(urlToSend)) {
      setLinkError('Cole um link direto começando com https://.');
      return;
    }
    setLinkError(null);
    setDrawerTab(null);
    const currentReply = replyTo;
    setReplyTo(null);
    setGifUrl('');
    setGifLabel('');
    await onSendMessage({
      kind: 'gif',
      text: caption.trim().slice(0, 120),
      mediaUrl: urlToSend.trim(),
      replyTo: currentReply
        ? {
            id: currentReply.id,
            user: currentReply.user,
            preview: messagePreviewText(currentReply),
          }
        : undefined,
      videoTimestampSec:
        attachTime && typeof currentVideoSeconds === 'number' ? currentVideoSeconds : undefined,
    });
  };

  const toggleSaveGif = (url: string, label: string) => {
    setSavedGifs((prev) => {
      const exists = prev.some((g) => g.url === url);
      const next = exists
        ? prev.filter((g) => g.url !== url)
        : [{ id: `gif_${Date.now().toString(36)}`, url, label: label || 'GIF salvo', addedAt: Date.now() }, ...prev].slice(0, 30);
      persistSavedGifs(next);
      return next;
    });
  };

  const scrollToMessage = (id: string) => {
    const el = msgRefs.current[id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-[var(--nuvio-accent)]');
      window.setTimeout(() => {
        el.classList.remove('ring-2', 'ring-[var(--nuvio-accent)]');
      }, 1200);
    }
  };

  return (
    <div className={`flex flex-col min-h-0 ${fillHeight ? 'flex-1 h-full' : ''}`}>
      {/* Lista de mensagens com proporções equilibradas */}
      <div
        ref={listRef}
        onClick={() => setActiveActionMsgId(null)}
        className={`overflow-y-auto nuvio-scrollbar-hide pr-1 space-y-1.5 ${
          fillHeight
            ? 'flex-1 min-h-0'
            : compact
              ? 'h-[195px] sm:h-[220px]'
              : 'min-h-[260px] max-h-[380px]'
        }`}
      >
        {messages.length === 0 ? (
          <div
            className={`flex flex-col items-center justify-center text-center px-4 ${
              fillHeight ? 'h-full min-h-[140px]' : compact ? 'h-[180px]' : 'h-[240px]'
            }`}
          >
            <MessageSquare className="w-6 h-6 text-[#6E6E73] mb-2" />
            <div className="text-[13px] font-medium text-white">Nenhuma mensagem ainda</div>
            <p className="text-[12px] text-[#8E8E93] mt-1 max-w-[260px]">
              Envie um comentário, figurinha de anime ou GIF direto do repositório.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            if (msg.kind === 'system') {
              return (
                <div key={msg.id} className="flex justify-center py-1 animate-party-msg">
                  <span className="text-[11px] text-[#A3A3A8] px-3 py-0.5 rounded-lg bg-white/[0.04]">
                    {msg.text} · {msg.time}
                  </span>
                </div>
              );
            }

            const isMine = Boolean(currentUserUid && msg.senderUid === currentUserUid);
            const prevMsg = idx > 0 ? messages[idx - 1] : null;
            const groupedWithPrev =
              prevMsg &&
              prevMsg.kind !== 'system' &&
              prevMsg.senderUid === msg.senderUid &&
              prevMsg.time === msg.time;
            const stickerDef = msg.kind === 'sticker' ? getStickerById(msg.stickerId) : undefined;
            const reactionEntries = Object.entries(msg.reactions ?? {}).filter(
              ([, uids]) => Array.isArray(uids) && uids.length > 0,
            );
            const canDelete = isMine || isHost;
            const showActions = activeActionMsgId === msg.id;

            return (
              <div
                key={msg.id}
                ref={(el) => {
                  msgRefs.current[msg.id] = el;
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveActionMsgId((curr) => (curr === msg.id ? null : msg.id));
                }}
                className={`flex items-end gap-2 animate-party-msg rounded-2xl transition ${
                  isMine ? 'flex-row-reverse' : 'flex-row'
                } ${groupedWithPrev ? 'mt-0.5' : 'mt-2'}`}
              >
                {!isMine && (
                  <div className="w-7 h-7 shrink-0">
                    {!groupedWithPrev && (
                      <div
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[10.5px] font-bold text-white"
                        style={{ backgroundColor: msg.color || '#3B82F6' }}
                        title={msg.user}
                      >
                        {(msg.initials || msg.user[0] || 'A').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                )}

                <div className={`flex flex-col max-w-[78%] ${isMine ? 'items-end' : 'items-start'}`}>
                  {!groupedWithPrev && !isMine && (
                    <div className="flex items-center gap-1.5 text-[11px] mb-0.5 px-1">
                      <span className="font-semibold text-white/90">{msg.user}</span>
                      <span className="text-[#6E6E73] tabular-nums">{msg.time}</span>
                    </div>
                  )}

                  {showActions && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`mb-1 flex items-center gap-0.5 px-1.5 py-1 rounded-xl player-glass-card shadow-xl animate-nuvio-fade ${
                        isMine ? 'self-end' : 'self-start'
                      }`}
                    >
                      {QUICK_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => {
                            onReact(msg, emoji);
                            setActiveActionMsgId(null);
                          }}
                          className="w-7 h-7 rounded-lg hover:bg-white/12 text-[14.5px] flex items-center justify-center transition hover:scale-115 cursor-pointer"
                          title={`Reagir com ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                      <div className="w-px h-4 bg-white/12 mx-0.5" />
                      <button
                        type="button"
                        onClick={() => {
                          setReplyTo(msg);
                          setActiveActionMsgId(null);
                        }}
                        className="w-7 h-7 rounded-lg hover:bg-white/12 text-[#D1D1D6] hover:text-white flex items-center justify-center cursor-pointer"
                        title="Responder"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            onDelete(msg.id);
                            setActiveActionMsgId(null);
                          }}
                          className="w-7 h-7 rounded-lg hover:bg-[#E52338]/20 text-[#FF4D5A] flex items-center justify-center cursor-pointer"
                          title="Apagar mensagem"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {msg.kind === 'sticker' ? (
                    <div
                      className={`relative rounded-2xl overflow-hidden cursor-pointer ${
                        stickerDef?.animationClass ?? 'sticker-pop'
                      }`}
                    >
                      {msg.replyToPreview && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (msg.replyToId) scrollToMessage(msg.replyToId);
                          }}
                          className="mb-1 w-full text-left px-2.5 py-1 rounded-lg bg-white/8 text-[11px] text-[#D1D1D6] hover:bg-white/12 transition cursor-pointer"
                        >
                          <span className="font-semibold text-white/85">{msg.replyToUser}: </span>
                          <span className="truncate">{msg.replyToPreview}</span>
                        </button>
                      )}
                      {stickerDef?.kind === 'image' && stickerDef.imageUrl ? (
                        <img
                          src={stickerDef.imageUrl}
                          alt={stickerDef.label}
                          referrerPolicy="no-referrer"
                          className={`${
                            compact ? 'w-24 h-24' : 'w-28 h-28 sm:w-32 sm:h-32'
                          } object-cover rounded-2xl bg-[#111114] border border-white/10 shadow-md`}
                        />
                      ) : stickerDef?.kind === 'badge' ? (
                        <div
                          className="px-3.5 py-2.5 rounded-2xl font-display font-extrabold text-[13.5px] tracking-tight text-center shadow-md border border-white/15"
                          style={{
                            background: stickerDef.bgGradient,
                            color: stickerDef.accentColor,
                          }}
                        >
                          {stickerDef.shortText}
                        </div>
                      ) : (
                        <div className="px-3 py-1.5 rounded-2xl bg-white/10 text-white text-[12.5px] font-semibold">
                          {msg.text || 'Figurinha'}
                        </div>
                      )}
                      <div
                        className={`mt-0.5 flex items-center gap-1.5 text-[10px] text-[#6E6E73] tabular-nums ${
                          isMine ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {typeof msg.videoTimestampSec === 'number' && onJumpToTimestamp && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToTimestamp(msg.videoTimestampSec!);
                            }}
                            className="text-[var(--nuvio-accent-hover)] hover:underline cursor-pointer"
                          >
                            @{formatMmSs(msg.videoTimestampSec)}
                          </button>
                        )}
                        <span>{msg.time}</span>
                      </div>
                    </div>
                  ) : msg.kind === 'gif' && msg.mediaUrl ? (
                    <div
                      className={`rounded-2xl overflow-hidden border cursor-pointer ${
                        compact ? 'max-w-[200px]' : 'max-w-[240px]'
                      } ${
                        isMine
                          ? 'bg-[#251216] border-[#E52338]/30'
                          : 'bg-[#1D1D21] border-white/10'
                      }`}
                    >
                      {msg.replyToPreview && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (msg.replyToId) scrollToMessage(msg.replyToId);
                          }}
                          className="w-full text-left px-2.5 py-1 bg-black/30 text-[10.5px] text-[#D1D1D6] hover:bg-black/45 transition cursor-pointer"
                        >
                          <span className="font-semibold text-white/85">{msg.replyToUser}: </span>
                          <span className="truncate">{msg.replyToPreview}</span>
                        </button>
                      )}
                      <SmartMediaImg
                        src={msg.mediaUrl}
                        alt={msg.text || 'GIF animado'}
                        containerClassName={compact ? 'min-w-[150px] h-[110px]' : 'min-w-[180px] h-[135px]'}
                        className={`w-full object-cover bg-[#111114] ${
                          compact ? 'h-[120px]' : 'h-[150px]'
                        }`}
                      />
                      <div className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10.5px]">
                        <span className="text-[#D1D1D6] truncate">{msg.text || 'GIF'}</span>
                        <span className="text-[#8E8E93] tabular-nums shrink-0 flex items-center gap-1.5">
                          {typeof msg.videoTimestampSec === 'number' && onJumpToTimestamp && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onJumpToTimestamp(msg.videoTimestampSec!);
                              }}
                              className="text-[var(--nuvio-accent-hover)] hover:underline cursor-pointer"
                            >
                              @{formatMmSs(msg.videoTimestampSec)}
                            </button>
                          )}
                          {msg.time}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`rounded-2xl px-3 py-1.5 cursor-pointer transition ${
                        isMine
                          ? 'bg-[var(--nuvio-accent)] text-white rounded-br-md'
                          : 'bg-white/[0.08] text-[#F5F5F7] rounded-bl-md hover:bg-white/[0.11]'
                      }`}
                    >
                      {msg.replyToPreview && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (msg.replyToId) scrollToMessage(msg.replyToId);
                          }}
                          className={`mb-1 w-full text-left px-2 py-0.5 rounded-lg text-[10.5px] cursor-pointer ${
                            isMine ? 'bg-black/20 text-white/90' : 'bg-black/25 text-[#D1D1D6]'
                          }`}
                        >
                          <span className="font-semibold">{msg.replyToUser}: </span>
                          <span className="truncate opacity-85">{msg.replyToPreview}</span>
                        </button>
                      )}
                      <p className="text-[13px] leading-snug break-words">{msg.text}</p>
                      <div
                        className={`mt-0.5 flex items-center gap-1.5 text-[10px] tabular-nums ${
                          isMine ? 'justify-end text-white/75' : 'justify-start text-[#8E8E93]'
                        }`}
                      >
                        {typeof msg.videoTimestampSec === 'number' && onJumpToTimestamp && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToTimestamp(msg.videoTimestampSec!);
                            }}
                            className={`font-mono-num hover:underline cursor-pointer ${
                              isMine ? 'text-white' : 'text-[var(--nuvio-accent-hover)]'
                            }`}
                          >
                            @{formatMmSs(msg.videoTimestampSec)}
                          </button>
                        )}
                        <span>{msg.time}</span>
                      </div>
                    </div>
                  )}

                  {reactionEntries.length > 0 && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`mt-0.5 flex flex-wrap gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      {reactionEntries.map(([emoji, uids]) => {
                        const reactedByMe = Boolean(currentUserUid && uids.includes(currentUserUid));
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => onReact(msg, emoji)}
                            className={`h-5 px-1.5 rounded-md text-[11px] inline-flex items-center gap-1 transition cursor-pointer ${
                              reactedByMe
                                ? 'bg-[var(--nuvio-accent-soft)] border border-[var(--nuvio-accent)]/50 text-white'
                                : 'bg-white/[0.07] border border-white/10 text-[#D1D1D6] hover:bg-white/12'
                            }`}
                          >
                            <span>{emoji}</span>
                            <span className="tabular-nums text-[10px] font-medium">
                              {uids.length}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Gaveta integrada de GIFs / Figurinhas / Frases */}
      {drawerTab && (
        <div className="mt-2.5 rounded-2xl player-glass-card p-2.5 sm:p-3 animate-nuvio-fade shrink-0">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1 p-0.5 rounded-xl player-glass-track">
              <button
                type="button"
                onClick={() => setDrawerTab('gifs')}
                className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer transition whitespace-nowrap ${
                  drawerTab === 'gifs'
                    ? 'bg-white text-[#090909]'
                    : 'text-[#A3A3A8] hover:text-white'
                }`}
              >
                GIFs
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('stickers')}
                className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer transition whitespace-nowrap ${
                  drawerTab === 'stickers'
                    ? 'bg-white text-[#090909]'
                    : 'text-[#A3A3A8] hover:text-white'
                }`}
              >
                Figurinhas
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('quick')}
                className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer transition whitespace-nowrap ${
                  drawerTab === 'quick'
                    ? 'bg-white text-[#090909]'
                    : 'text-[#A3A3A8] hover:text-white'
                }`}
              >
                Frases
              </button>
            </div>
            <button
              type="button"
              onClick={() => setDrawerTab(null)}
              className="w-7 h-7 rounded-lg text-[#A3A3A8] hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
              aria-label="Fechar painel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Repositório integrado de GIFs de anime (OtakuGIFs) */}
          {drawerTab === 'gifs' && (
            <div className="space-y-2">
              {/* Busca + Sortear mais */}
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[#6E6E73] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={gifSearch}
                    onChange={(e) => {
                      setGifSearch(e.target.value);
                      if (gifMode === 'saved' || gifMode === 'link') setGifMode('trending');
                    }}
                    placeholder="Buscar GIF (rindo, choque, luta, hype...)"
                    className="w-full h-8 pl-8 pr-7 rounded-lg bg-white/[0.07] border border-white/[0.14] text-[12px] text-white placeholder-white/40 outline-none focus:border-[var(--nuvio-accent)]"
                  />
                  {gifSearch && (
                    <button
                      type="button"
                      onClick={() => setGifSearch('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded text-[#8E8E93] hover:text-white flex items-center justify-center cursor-pointer"
                      aria-label="Limpar busca"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {gifMode !== 'saved' && gifMode !== 'link' && (
                  <button
                    type="button"
                    onClick={() => void loadRepoGifs(gifMode, gifSearch, true)}
                    disabled={gifsLoading}
                    className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-medium text-white inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50 whitespace-nowrap"
                    title="Carregar outros GIFs"
                  >
                    <RefreshCw className={`w-3 h-3 ${gifsLoading ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Mais</span>
                  </button>
                )}
              </div>

              {/* Categorias */}
              <div className="flex items-center gap-1 overflow-x-auto nuvio-scrollbar-hide pb-0.5">
                {GIF_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setGifSearch('');
                      setGifMode(cat.id);
                    }}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap transition ${
                      gifMode === cat.id && !gifSearch.trim()
                        ? 'bg-[var(--nuvio-accent)] text-white'
                        : 'bg-white/[0.06] text-[#A3A3A8] hover:text-white hover:bg-white/[0.11]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setGifSearch('');
                    setGifMode('saved');
                  }}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap inline-flex items-center gap-1 transition ${
                    gifMode === 'saved'
                      ? 'bg-[var(--nuvio-accent)] text-white'
                      : 'bg-white/[0.06] text-[#A3A3A8] hover:text-white hover:bg-white/[0.11]'
                  }`}
                >
                  <Bookmark className="w-3 h-3" />
                  Salvos ({savedGifs.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGifSearch('');
                    setGifMode('link');
                  }}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap inline-flex items-center gap-1 transition ${
                    gifMode === 'link'
                      ? 'bg-[var(--nuvio-accent)] text-white'
                      : 'bg-white/[0.06] text-[#A3A3A8] hover:text-white hover:bg-white/[0.11]'
                  }`}
                >
                  <Link2 className="w-3 h-3" />
                  Link
                </button>
              </div>

              {/* Conteúdo da aba de GIFs */}
              <div
                className={`overflow-y-auto nuvio-scrollbar-hide ${
                  compact ? 'max-h-[140px]' : 'max-h-[210px]'
                }`}
              >
                {gifMode === 'link' ? (
                  <div className="space-y-2 pt-1">
                    <div className="flex gap-1.5">
                      <input
                        type="url"
                        value={gifUrl}
                        onChange={(e) => {
                          setGifUrl(e.target.value);
                          setLinkError(null);
                        }}
                        placeholder="https://... (.gif ou .webp)"
                        className="flex-1 h-8 px-2.5 rounded-lg bg-black/55 border border-white/10 text-[12px] text-white placeholder-[#6E6E73] outline-none focus:border-[var(--nuvio-accent)] min-w-0"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSendGif(trimmedGifUrl, gifLabel)}
                        disabled={!isGifUrlValid}
                        className="h-8 px-3 rounded-lg text-[11.5px] font-semibold text-white disabled:opacity-40 cursor-pointer shrink-0"
                        style={{ backgroundColor: 'var(--nuvio-accent)' }}
                      >
                        Enviar
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={gifLabel}
                        onChange={(e) => setGifLabel(e.target.value)}
                        placeholder="Legenda opcional..."
                        className="flex-1 h-8 px-2.5 rounded-lg bg-black/40 border border-white/8 text-[11.5px] text-white placeholder-[#6E6E73] outline-none min-w-0"
                      />
                      <button
                        type="button"
                        disabled={!isGifUrlValid}
                        onClick={() => toggleSaveGif(trimmedGifUrl, gifLabel.trim() || 'GIF salvo')}
                        className="h-8 px-2.5 rounded-lg bg-white/8 hover:bg-white/14 disabled:opacity-40 text-[11px] text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        Salvar
                      </button>
                    </div>
                    {linkError && <div className="text-[11px] text-[#FF4D5A]">{linkError}</div>}
                    {isGifUrlValid && (
                      <SmartMediaImg
                        src={trimmedGifUrl}
                        alt="Prévia"
                        retryCompact
                        className="w-24 h-20 object-cover rounded-lg border border-white/10 bg-black"
                      />
                    )}
                  </div>
                ) : gifMode === 'saved' ? (
                  savedGifs.length === 0 ? (
                    <div className="py-6 text-center text-[12px] text-[#8E8E93]">
                      Toque no ícone de marcador em qualquer GIF para salvar seus favoritos aqui.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                      {savedGifs.map((g) => (
                        <div
                          key={g.id}
                          className="relative group rounded-xl overflow-hidden bg-[#18181c] border border-white/10"
                        >
                          <button
                            type="button"
                            onClick={() => void handleSendGif(g.url, g.label)}
                            className="w-full block cursor-pointer"
                            title={`Enviar ${g.label}`}
                          >
                            <SmartMediaImg
                              src={g.url}
                              alt={g.label}
                              retryCompact
                              className="w-full h-20 object-cover group-hover:scale-105 transition-transform"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSaveGif(g.url, g.label)}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                            aria-label="Remover dos salvos"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                ) : gifsLoading ? (
                  <div className="py-7 flex items-center justify-center gap-2 text-[12px] text-[#A3A3A8]">
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--nuvio-accent)]" />
                    <span>Carregando GIFs de anime...</span>
                  </div>
                ) : gifsError ? (
                  <div className="py-6 text-center text-[12px] text-[#A3A3A8] space-y-2">
                    <p>{gifsError}</p>
                    <button
                      type="button"
                      onClick={() => void loadRepoGifs(gifMode, gifSearch, true)}
                      className="h-7 px-3 rounded-lg bg-white/10 hover:bg-white/16 text-white text-[11.5px] cursor-pointer"
                    >
                      Tentar novamente
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {repoGifs.map((g) => {
                      const isSaved = savedUrlSet.has(g.url);
                      return (
                        <div
                          key={g.id}
                          className="relative group rounded-xl overflow-hidden bg-[#18181c] border border-white/10 hover:border-[var(--nuvio-accent)] transition"
                        >
                          <button
                            type="button"
                            onClick={() => void handleSendGif(g.url, g.label)}
                            className="w-full block cursor-pointer"
                            title={`Enviar GIF: ${g.label}`}
                          >
                            <SmartMediaImg
                              src={g.url}
                              alt={g.label}
                              retryCompact
                              className="w-full h-20 object-cover group-hover:scale-105 transition-transform"
                            />
                            <span className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 text-[9.5px] font-medium text-white bg-gradient-to-t from-black/85 to-transparent truncate text-left">
                              {g.label}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSaveGif(g.url, g.label);
                            }}
                            className={`absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center transition cursor-pointer ${
                              isSaved
                                ? 'bg-[var(--nuvio-accent)] text-white'
                                : 'bg-black/65 text-white/80 opacity-0 group-hover:opacity-100 hover:bg-black/85'
                            }`}
                            title={isSaved ? 'Remover dos salvos' : 'Salvar GIF'}
                          >
                            <Bookmark className={`w-3 h-3 ${isSaved ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {drawerTab === 'stickers' && (
            <div
              className={`space-y-2.5 overflow-y-auto nuvio-scrollbar-hide ${
                compact ? 'max-h-[165px]' : 'max-h-[220px]'
              }`}
            >
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {ANIME_IMAGE_STICKERS.map((stk) => (
                  <button
                    key={stk.id}
                    type="button"
                    onClick={() => void handleSendSticker(stk.id, stk.label)}
                    className="group relative rounded-xl overflow-hidden bg-[#19191d] border border-white/10 hover:border-[var(--nuvio-accent)] transition p-1 cursor-pointer active:scale-95"
                    title={stk.label}
                  >
                    <img
                      src={stk.imageUrl}
                      alt={stk.label}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-square object-cover rounded-lg group-hover:scale-105 transition-transform"
                    />
                    <span className="block text-[9.5px] font-medium text-[#D1D1D6] mt-0.5 truncate">
                      {stk.shortText}
                    </span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {ANIMATED_BADGE_STICKERS.map((stk) => (
                  <button
                    key={stk.id}
                    type="button"
                    onClick={() => void handleSendSticker(stk.id, stk.label)}
                    className="px-2.5 py-2 rounded-xl font-display font-bold text-[11.5px] tracking-tight border border-white/15 hover:scale-[1.02] active:scale-95 transition cursor-pointer"
                    style={{
                      background: stk.bgGradient,
                      color: stk.accentColor,
                    }}
                  >
                    {stk.shortText}
                  </button>
                ))}
              </div>
            </div>
          )}

          {drawerTab === 'quick' && (
            <div className="flex flex-wrap gap-1.5">
              {QUICK_HYPE_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={async () => {
                    setDrawerTab(null);
                    await onSendMessage({
                      kind: 'text',
                      text: phrase,
                      videoTimestampSec:
                        attachTime && typeof currentVideoSeconds === 'number'
                          ? currentVideoSeconds
                          : undefined,
                    });
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-[12px] text-white cursor-pointer transition active:scale-95"
                >
                  {phrase}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Faixa de resposta */}
      {replyTo && (
        <div className="mt-2 px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2 text-[11.5px] shrink-0">
          <div className="min-w-0 flex items-center gap-2">
            <Reply className="w-3.5 h-3.5 text-[var(--nuvio-accent-hover)] shrink-0" />
            <div className="min-w-0 truncate">
              <span className="font-semibold text-white">{replyTo.user}: </span>
              <span className="text-[#A3A3A8]">{messagePreviewText(replyTo)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="w-6 h-6 rounded-md text-[#A3A3A8] hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Cancelar resposta"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSubmitText} className="mt-2.5 flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setDrawerTab((curr) => (curr === 'gifs' ? null : 'gifs'))}
          className={`h-10 px-2.5 rounded-xl text-[11.5px] font-semibold inline-flex items-center gap-1 transition cursor-pointer shrink-0 ${
            drawerTab === 'gifs'
              ? 'bg-white text-[#090909]'
              : 'bg-white/[0.07] text-[#D1D1D6] hover:text-white hover:bg-white/[0.12]'
          }`}
          title="Repositório de GIFs"
        >
          <ImageIcon className="w-4 h-4" />
          <span className="hidden sm:inline">GIF</span>
        </button>

        <button
          type="button"
          onClick={() => setDrawerTab((curr) => (curr === 'stickers' ? null : 'stickers'))}
          className={`w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer shrink-0 ${
            drawerTab === 'stickers'
              ? 'bg-white text-[#090909]'
              : 'bg-white/[0.07] text-[#D1D1D6] hover:text-white hover:bg-white/[0.12]'
          }`}
          title="Figurinhas de anime"
        >
          <Smile className="w-4 h-4" />
        </button>

        {typeof currentVideoSeconds === 'number' ? (
          <button
            type="button"
            onClick={() => setAttachTime((p) => !p)}
            className={`h-10 px-2 rounded-xl text-[11px] font-mono-num inline-flex items-center gap-1 transition cursor-pointer shrink-0 ${
              attachTime
                ? 'bg-[var(--nuvio-accent-soft)] border border-[var(--nuvio-accent)]/50 text-white'
                : 'bg-white/[0.07] text-[#A3A3A8] hover:text-white'
            }`}
            title="Marcar momento do episódio"
          >
            <Clock className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setDrawerTab((curr) => (curr === 'quick' ? null : 'quick'))}
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer shrink-0 ${
              drawerTab === 'quick'
                ? 'bg-white text-[#090909]'
                : 'bg-white/[0.07] text-[#D1D1D6] hover:text-white hover:bg-white/[0.12]'
            }`}
            title="Frases rápidas"
          >
            <Sparkles className="w-4 h-4" />
          </button>
        )}

        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Enviar mensagem..."
          maxLength={600}
          className="flex-1 h-10 px-3.5 rounded-xl bg-white/[0.07] border border-white/[0.14] backdrop-blur-md text-[13px] text-white placeholder-white/45 outline-none focus:border-[var(--nuvio-accent)] min-w-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        />

        <button
          type="submit"
          disabled={!text.trim()}
          className="w-10 h-10 sm:w-auto sm:px-4 rounded-xl text-[13px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-40 transition"
          style={{ backgroundColor: 'var(--nuvio-accent)' }}
          aria-label="Enviar mensagem"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Enviar</span>
        </button>
      </form>
    </div>
  );
};
