import React, { memo } from 'react';
import { getStickerById } from '../data/partyStickers';
import { SmartMediaImg } from './SmartMediaImg';

export interface LivePartyPopupItem {
  id: string;
  kind: 'text' | 'emoji' | 'sticker' | 'gif' | 'reaction';
  user: string;
  initials: string;
  color: string;
  text?: string;
  emoji?: string;
  stickerId?: string;
  mediaUrl?: string;
  exiting?: boolean;
}

interface LivePartyPopupsProps {
  items: LivePartyPopupItem[];
  hudShiftDown: boolean;
  onTapPopup: () => void;
}

export const LivePartyPopups: React.FC<LivePartyPopupsProps> = memo(
  ({ items, hudShiftDown, onTapPopup }) => {
    if (items.length === 0) return null;

    return (
      <div
        className={`pointer-events-none absolute top-3.5 left-[max(0.85rem,var(--safe-left))] sm:left-6 z-[23] w-[235px] sm:w-[275px] flex flex-col gap-1.5 will-change-transform transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          hudShiftDown ? 'translate-y-[54px] sm:translate-y-[62px]' : 'translate-y-0'
        }`}
        aria-live="polite"
      >
        {items.map((item) => {
          const stickerDef = item.kind === 'sticker' ? getStickerById(item.stickerId) : undefined;

          return (
            <button
              key={item.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onTapPopup();
              }}
              className={`pointer-events-auto text-left w-fit max-w-full rounded-2xl bg-[#101014]/78 hover:bg-[#16161c]/88 border border-white/14 px-2.5 py-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.45)] flex items-center gap-2 cursor-pointer active:scale-[0.98] animate-live-toast-in transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                item.exiting ? 'opacity-0 -translate-x-2.5 scale-[0.97]' : 'opacity-100 translate-x-0 scale-100'
              }`}
              title="Abrir chat da sessão"
            >
              {/* Avatar discreto */}
              <span
                className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[9.5px] font-bold text-white shadow-sm"
                style={{ backgroundColor: item.color || '#3B82F6' }}
              >
                {item.initials}
              </span>

              {/* Conteúdo compacto estilo live */}
              <div className="min-w-0 flex-1">
                {item.kind === 'emoji' ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-white/95 truncate">
                      {item.user}
                    </span>
                    <span className="text-[16px] leading-none shrink-0">{item.emoji}</span>
                  </div>
                ) : item.kind === 'reaction' ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-semibold text-white/95 truncate">
                      {item.user}
                    </span>
                    <span className="text-[10.5px] text-white/60 shrink-0">reagiu</span>
                    <span className="text-[15px] leading-none shrink-0">{item.emoji}</span>
                    {item.text && (
                      <span className="text-[10.5px] text-white/55 truncate">{item.text}</span>
                    )}
                  </div>
                ) : item.kind === 'sticker' ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="text-[10.5px] font-semibold text-white/90 truncate leading-tight">
                        {item.user}
                      </div>
                      <div className="text-[10.5px] text-white/65 truncate leading-tight">
                        {stickerDef?.label || item.text || 'Figurinha'}
                      </div>
                    </div>
                    {stickerDef?.kind === 'image' && stickerDef.imageUrl ? (
                      <img
                        src={stickerDef.imageUrl}
                        alt={stickerDef.label}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/10"
                      />
                    ) : stickerDef?.kind === 'badge' ? (
                      <span
                        className="px-2 py-1 rounded-lg font-display font-extrabold text-[9.5px] tracking-tight shrink-0 border border-white/15"
                        style={{
                          background: stickerDef.bgGradient,
                          color: stickerDef.accentColor,
                        }}
                      >
                        {stickerDef.shortText}
                      </span>
                    ) : null}
                  </div>
                ) : item.kind === 'gif' && item.mediaUrl ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="text-[10.5px] font-semibold text-white/90 truncate leading-tight">
                        {item.user}
                      </div>
                      <div className="text-[10.5px] text-white/65 truncate leading-tight">
                        {item.text || 'Enviou um GIF'}
                      </div>
                    </div>
                    <SmartMediaImg
                      src={item.mediaUrl}
                      alt={item.text || 'GIF'}
                      retryCompact
                      className="w-12 h-9 rounded-lg object-cover shrink-0 bg-black/50 border border-white/10"
                    />
                  </div>
                ) : (
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-semibold text-white/90 truncate leading-tight">
                      {item.user}
                    </div>
                    <p className="text-[11.5px] text-white/92 leading-snug line-clamp-2 break-words">
                      {item.text}
                    </p>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    );
  },
);
