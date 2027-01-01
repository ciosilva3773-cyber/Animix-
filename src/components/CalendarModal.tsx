import React from 'react';
import { Calendar as CalendarIcon, Check, X } from 'lucide-react';
import { CalendarEntry, MediaType } from '../types/nuvio';
import { MediaImage } from './MediaImage';

interface CalendarModalProps {
  entries: CalendarEntry[];
  onClose: () => void;
  onToggleWatched: (id: string) => void;
  onOpenSeries: (type: MediaType, metaId: string) => void;
}

export function formatCalendarSubtitle(entry: CalendarEntry): string {
  const season = entry.seasonNumber || 1;
  const ep = entry.episodeNumber;
  const isContinuousLongRunner = season === 1 && ep > 40;
  const baseTag = isContinuousLongRunner ? `Episódio ${ep}` : `T${season} E${ep}`;

  const rawTitle = (entry.episodeTitle || '').trim();
  const isGenericTitle =
    !rawTitle ||
    /^epis[oó]dio\s*\d+$/i.test(rawTitle) ||
    /^episode\s*\d+$/i.test(rawTitle) ||
    rawTitle === `Ep. ${ep}`;

  return isGenericTitle ? baseTag : `${baseTag} · ${rawTitle}`;
}

export const CalendarModal: React.FC<CalendarModalProps> = ({
  entries,
  onClose,
  onToggleWatched,
  onOpenSeries,
}) => {
  return (
    <div className="fixed inset-0 z-[72] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#171717] border border-white/12 p-5 pb-[calc(1.25rem+var(--safe-bottom))] sm:p-6 animate-nuvio-sheet max-h-[82vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <CalendarIcon className="w-5 h-5" style={{ color: 'var(--nuvio-accent)' }} />
            <div>
              <h2 className="text-[17px] font-semibold text-white">Calendário de episódios</h2>
              <p className="text-[11.5px] text-[#8E8E95]">Baseado em Minha lista e no seu histórico</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 overflow-y-auto nuvio-scrollbar-hide pr-1">
          {entries.length === 0 ? (
            <div className="rounded-2xl bg-[#202020] border border-white/8 p-6 text-center space-y-1.5">
              <div className="text-[14px] font-semibold text-white">
                Nenhum próximo episódio encontrado
              </div>
              <p className="text-[12px] text-[#A3A3A8] leading-relaxed">
                Adicione animes em exibição à <strong>Minha lista</strong> ou assista a um episódio para acompanhar aqui os próximos lançamentos.
              </p>
            </div>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.id}
                onClick={() => {
                  onClose();
                  onOpenSeries(entry.type, entry.metaId);
                }}
                className="rounded-2xl bg-[#202020] border border-white/8 p-3 flex items-center gap-3 cursor-pointer hover:border-white/20 transition"
              >
                <div className="w-12 h-16 rounded-lg overflow-hidden shrink-0">
                  <MediaImage
                    src={entry.poster || entry.background}
                    alt={entry.seriesName}
                    className="w-full h-full object-cover"
                    fallbackLabel={entry.seriesName}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] font-semibold text-white truncate">
                    {entry.seriesName}
                  </div>
                  <div className="text-[12px] text-[#A3A3A8] truncate">
                    {formatCalendarSubtitle(entry)}
                  </div>
                  <div className="text-[11px] text-[#6E6E73] mt-0.5">
                    {entry.airDate} {entry.airTime ? `· ${entry.airTime}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleWatched(entry.id);
                  }}
                  className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition shrink-0 ${
                    entry.watched ? 'bg-[#22c55e]/20 text-[#22c55e]' : 'bg-white/8 text-[#A3A3A8] hover:text-white'
                  }`}
                  title={entry.watched ? 'Marcar como não visto' : 'Marcar como assistido'}
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
