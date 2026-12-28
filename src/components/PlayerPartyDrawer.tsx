import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Lock, LogIn, LogOut, Plus, RefreshCw, Unlock } from 'lucide-react';
import {
  MetaPreview,
  PartyControlLock,
  PartyMessage,
  WatchRoomDoc,
  WatchRoomParticipant,
} from '../types/nuvio';
import type { SendMessageInput } from '../services/watchParty';
import { extractRoomCodeFromInput, QUICK_REACTIONS } from '../data/partyStickers';
import { PartyChatPanel } from './PartyChatPanel';

const MAX_ROOM_SLOTS = 8;

interface PlayerPartyDrawerProps {
  meta: MetaPreview;
  signedIn: boolean;
  currentUserUid?: string;
  partyRoom: WatchRoomDoc | null;
  partyParticipants: WatchRoomParticipant[];
  partyMessages: PartyMessage[];
  partyIsHost: boolean;
  partyCanControl: boolean;
  roomBusy: boolean;
  roomError: string | null;
  currentVideoSeconds: number;
  onSignIn?: () => void;
  onCreateRoom?: (controlLock: PartyControlLock) => void;
  onJoinRoom?: (code: string) => void;
  onLeaveRoom?: () => void;
  onCloseRoom?: () => void;
  onSetControlLock?: (next: PartyControlLock) => void;
  onResyncToHost: () => void;
  onSendMessage?: (input: SendMessageInput) => Promise<void> | void;
  onReact?: (message: PartyMessage, emoji: string) => void;
  onDeleteMessage?: (messageId: string) => void;
  onCopyInvite?: () => void;
  onCopyCode: (code: string) => void;
  onTriggerFloatingEmoji: (emoji: string) => void;
  onJumpToTimestamp: (seconds: number) => void;
  onClose: () => void;
}

export const PlayerPartyDrawer: React.FC<PlayerPartyDrawerProps> = ({
  signedIn,
  currentUserUid,
  partyRoom,
  partyParticipants,
  partyMessages,
  partyIsHost,
  roomBusy,
  roomError,
  currentVideoSeconds,
  onSignIn,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onCloseRoom,
  onSetControlLock,
  onResyncToHost,
  onSendMessage,
  onReact,
  onDeleteMessage,
  onCopyInvite,
  onCopyCode,
  onTriggerFloatingEmoji,
  onJumpToTimestamp,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'session' | 'chat'>('session');
  const [createLock, setCreateLock] = useState<PartyControlLock>('host_only');
  const [joinInput, setJoinInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const prevMsgCountRef = useRef(partyMessages.length);

  // Conta mensagens novas enquanto o usuário está na aba Sessão
  useEffect(() => {
    if (activeTab === 'chat') {
      setUnreadCount(0);
      prevMsgCountRef.current = partyMessages.length;
      return;
    }
    const diff = partyMessages.length - prevMsgCountRef.current;
    if (diff > 0) {
      setUnreadCount((c) => c + diff);
    }
    prevMsgCountRef.current = partyMessages.length;
  }, [partyMessages.length, activeTab]);

  const codeChars = useMemo(() => {
    const raw = (partyRoom?.roomCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const padded = raw.slice(0, 6).padEnd(6, '·');
    return padded.split('');
  }, [partyRoom?.roomCode]);

  const occupiedSlots = Math.min(MAX_ROOM_SLOTS, partyParticipants.length || (partyRoom ? 1 : 0));

  const handleCopyCodeClick = () => {
    if (!partyRoom) return;
    onCopyCode(partyRoom.roomCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleInviteClick = () => {
    if (!onCopyInvite) return;
    onCopyInvite();
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 1600);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = extractRoomCodeFromInput(joinInput);
    if (clean.length < 4 || !onJoinRoom) return;
    onJoinRoom(clean);
  };

  return (
    <aside
      onClick={(e) => e.stopPropagation()}
      className="h-full w-[44%] min-w-[290px] max-w-[440px] shrink-0 bg-[#141416] border-l border-white/[0.08] rounded-l-[28px] flex flex-col p-4 sm:p-5 z-30 shadow-2xl"
    >
      {/* Cabeçalho estilo Nuvio */}
      <div className="flex items-center justify-between gap-3 shrink-0">
        <h2 className="font-display text-[19px] sm:text-[22px] font-semibold text-white tracking-tight truncate">
          Sessão em grupo
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-4 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] text-[12.5px] font-medium text-white cursor-pointer transition shrink-0 whitespace-nowrap"
        >
          Fechar
        </button>
      </div>

      {/* Abas Sessão | Chat */}
      <div className="mt-4 p-1 rounded-2xl bg-white/[0.05] grid grid-cols-2 gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('session')}
          className={`h-9 rounded-xl text-[13px] font-semibold transition cursor-pointer whitespace-nowrap ${
            activeTab === 'session'
              ? 'bg-white/[0.16] text-white'
              : 'text-[#8E8E93] hover:text-white'
          }`}
        >
          Sessão
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('chat');
            setUnreadCount(0);
          }}
          className={`h-9 rounded-xl text-[13px] font-semibold transition cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'chat'
              ? 'bg-white/[0.16] text-white'
              : 'text-[#8E8E93] hover:text-white'
          }`}
        >
          <span>Chat</span>
          {unreadCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--nuvio-accent)] text-[10.5px] font-bold text-white flex items-center justify-center tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Conteúdo */}
      <div className="flex-1 min-h-0 mt-5 flex flex-col">
        {!signedIn ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-3 space-y-3">
            <div className="text-[14.5px] font-semibold text-white">
              Entre para assistir em grupo
            </div>
            <p className="text-[12.5px] text-[#A3A3A8] leading-relaxed">
              Use sua conta Google para criar uma sala com código, sincronizar o player e conversar
              em tempo real.
            </p>
            {onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                className="h-10 px-5 rounded-xl text-[13px] font-semibold text-white inline-flex items-center gap-2 cursor-pointer transition hover:opacity-92"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                <LogIn className="w-4 h-4" />
                Entrar com Google
              </button>
            )}
          </div>
        ) : !partyRoom || !partyRoom.active ? (
          /* Criar ou entrar em sessão direto do player */
          <div className="flex-1 overflow-y-auto nuvio-scrollbar-hide space-y-5 pr-0.5">
            <div className="space-y-3">
              <div className="text-[13px] text-[#A3A3A8]">Criar nova sessão</div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.05]">
                <button
                  type="button"
                  onClick={() => setCreateLock('host_only')}
                  className={`h-8 rounded-lg text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition whitespace-nowrap ${
                    createLock === 'host_only'
                      ? 'bg-white text-[#090909]'
                      : 'text-[#A3A3A8] hover:text-white'
                  }`}
                >
                  <Lock className="w-3 h-3" />
                  Só anfitrião
                </button>
                <button
                  type="button"
                  onClick={() => setCreateLock('everyone')}
                  className={`h-8 rounded-lg text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition whitespace-nowrap ${
                    createLock === 'everyone'
                      ? 'bg-white text-[#090909]'
                      : 'text-[#A3A3A8] hover:text-white'
                  }`}
                >
                  <Unlock className="w-3 h-3" />
                  Todos
                </button>
              </div>
              <button
                type="button"
                disabled={roomBusy}
                onClick={() => onCreateRoom?.(createLock)}
                className="w-full h-11 rounded-xl text-[13.5px] font-semibold text-white cursor-pointer transition hover:opacity-92 disabled:opacity-50"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                {roomBusy ? 'Criando sessão...' : 'Criar sessão agora'}
              </button>
            </div>

            <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
              <div className="text-[13px] text-[#A3A3A8]">Entrar com código da sessão</div>
              <form onSubmit={handleJoinSubmit} className="space-y-2.5">
                <input
                  type="text"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="Ex.: FBAP8Z"
                  className="w-full h-11 px-3.5 rounded-xl bg-black/50 border border-white/10 text-[15px] font-mono-num text-white placeholder-[#6E6E73] outline-none focus:border-white/50 uppercase tracking-[0.2em] text-center"
                />
                {roomError && (
                  <div className="text-[11.5px] text-[#FF4D5A] leading-snug">{roomError}</div>
                )}
                <button
                  type="submit"
                  disabled={roomBusy || extractRoomCodeFromInput(joinInput).length < 4}
                  className="w-full h-10 rounded-xl bg-white text-[#090909] text-[13px] font-semibold cursor-pointer transition hover:opacity-92 disabled:opacity-40"
                >
                  {roomBusy ? 'Entrando...' : 'Entrar na sessão'}
                </button>
              </form>
            </div>
          </div>
        ) : activeTab === 'session' ? (
          /* Aba Sessão — fiel ao screenshot do Nuvio */
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 overflow-y-auto nuvio-scrollbar-hide space-y-5 pr-0.5">
              {/* Código da sessão */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-[13px] text-[#A3A3A8]">Código da sessão</span>
                  <button
                    type="button"
                    onClick={handleCopyCodeClick}
                    className="w-8 h-8 rounded-lg hover:bg-white/[0.08] text-white/85 hover:text-white flex items-center justify-center cursor-pointer transition"
                    title="Copiar código da sessão"
                  >
                    {copiedCode ? (
                      <Check className="w-4 h-4 text-[#22c55e]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                  {codeChars.map((ch, idx) => (
                    <div
                      key={`${ch}-${idx}`}
                      className="text-center font-mono-num text-[21px] sm:text-[25px] font-semibold text-white pb-1.5 border-b-2 border-white/65 select-all"
                    >
                      {ch}
                    </div>
                  ))}
                </div>
              </div>

              {/* Capacidade 1 de 8 vagas + 8 barrinhas */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12.5px] text-[#A3A3A8] tabular-nums whitespace-nowrap">
                  {occupiedSlots} de {MAX_ROOM_SLOTS} vagas
                </span>
                <div className="flex items-center gap-1">
                  {Array.from({ length: MAX_ROOM_SLOTS }).map((_, i) => (
                    <span
                      key={i}
                      className={`h-[3.5px] w-3 sm:w-4 rounded-full transition-colors ${
                        i < occupiedSlots ? 'bg-white' : 'bg-white/15'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Lista de participantes + Convidar um amigo */}
              <div className="space-y-3.5">
                {partyParticipants.map((member) => {
                  const isMe = member.uid === currentUserUid;
                  return (
                    <div key={member.uid} className="flex items-center gap-3">
                      <div className="relative shrink-0">
                        <div
                          className="w-10 h-10 rounded-full flex items-center justify-center text-[14px] font-semibold text-white"
                          style={{ backgroundColor: member.color }}
                        >
                          {member.initials}
                        </div>
                        <span
                          className={`absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full ring-2 ring-[#141416] ${
                            member.ready ? 'bg-white' : 'bg-[#6E6E73]'
                          }`}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-[13.5px] leading-tight truncate">
                          <span className="text-white font-medium truncate">
                            {member.name}
                            {isMe ? ' (Você)' : ''}
                          </span>
                          {member.role === 'host' && (
                            <span className="text-[11.5px] font-semibold text-white/90 shrink-0">
                              Anfitrião
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[#8E8E93] mt-0.5">
                          {member.ready ? 'Assistindo' : 'Aguardando'}
                        </div>
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={handleInviteClick}
                  className="w-full flex items-center gap-3 text-left group cursor-pointer py-1"
                >
                  <div className="w-10 h-10 rounded-full border border-dashed border-white/30 group-hover:border-white/60 flex items-center justify-center text-white/75 group-hover:text-white transition shrink-0">
                    {copiedInvite ? (
                      <Check className="w-4 h-4 text-[#22c55e]" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                  </div>
                  <span className="text-[13.5px] text-[#A3A3A8] group-hover:text-white transition">
                    {copiedInvite ? 'Link de convite copiado' : 'Convidar um amigo'}
                  </span>
                </button>
              </div>
            </div>

            {/* Rodapé sutil de controles da sessão */}
            <div className="pt-3 mt-3 border-t border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
              {partyIsHost ? (
                <button
                  type="button"
                  onClick={() =>
                    onSetControlLock?.(
                      partyRoom.controlLock === 'host_only' ? 'everyone' : 'host_only',
                    )
                  }
                  className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11.5px] font-medium text-[#D1D1D6] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  {partyRoom.controlLock === 'host_only' ? (
                    <>
                      <Lock className="w-3 h-3" />
                      Só anfitrião
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3 h-3 text-[#22c55e]" />
                      Todos controlam
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onResyncToHost}
                  className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11.5px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" />
                  Sincronizar
                </button>
              )}

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="h-8 px-2.5 rounded-lg text-[11.5px] text-[#A3A3A8] hover:text-white hover:bg-white/[0.08] inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <LogOut className="w-3 h-3" />
                  Sair
                </button>
                {partyIsHost && onCloseRoom && (
                  <button
                    type="button"
                    onClick={onCloseRoom}
                    className="h-8 px-2.5 rounded-lg text-[11.5px] text-[#FF4D5A] hover:bg-[#E52338]/15 cursor-pointer transition"
                  >
                    Encerrar
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Aba Chat — altura total do painel lateral, com GIFs integrados e figurinhas */
          <div className="flex-1 min-h-0 flex flex-col gap-2">
            {/* Reações rápidas ao vivo que sobem no player */}
            <div className="flex items-center justify-between gap-1 px-1.5 py-1 rounded-xl bg-white/[0.04] shrink-0">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onTriggerFloatingEmoji(emoji);
                    onSendMessage?.({
                      kind: 'text',
                      text: emoji,
                      videoTimestampSec: currentVideoSeconds,
                    });
                  }}
                  className="flex-1 h-8 rounded-lg hover:bg-white/[0.1] text-[15.5px] flex items-center justify-center transition hover:scale-110 active:scale-95 cursor-pointer"
                  title={`Reagir com ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>

            {onSendMessage && onReact && onDeleteMessage && (
              <PartyChatPanel
                messages={partyMessages}
                currentUserUid={currentUserUid}
                isHost={partyIsHost}
                fillHeight
                compact
                currentVideoSeconds={currentVideoSeconds}
                onSendMessage={onSendMessage}
                onReact={onReact}
                onDelete={onDeleteMessage}
                onJumpToTimestamp={onJumpToTimestamp}
              />
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
