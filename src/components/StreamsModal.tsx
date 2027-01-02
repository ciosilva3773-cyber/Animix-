import React, { useEffect, useState } from 'react';
import { CalendarClock, ChevronDown, ChevronUp, Download, Play, X } from 'lucide-react';
import { EpisodeVideo, InstalledAddon, MetaPreview, StreamItem } from '../types/nuvio';
import { resolveStreamsDetailedForAnime } from '../services/stremio';
import { canStreamBeDownloaded } from '../services/downloadService';
import { isStreamDubbedInPortuguese, registerDubbedAnime } from '../utils/animeAudio';
import { formatEpisodeReleaseHint, isUnreleasedEpisode } from '../utils/animeStatus';
import { AnimixLoader, StreamRowsSkeleton } from './AnimixLoader';

interface StreamsModalProps {
  meta: MetaPreview;
  episode?: EpisodeVideo;
  addons: InstalledAddon[];
  mode?: 'play' | 'download';
  onClose: () => void;
  onSelectStream: (stream: StreamItem) => void;
  onSaveDownload: (stream: StreamItem) => void;
}

export const StreamsModal: React.FC<StreamsModalProps> = ({
  meta,
  episode,
  addons,
  mode = 'play',
  onClose,
  onSelectStream,
  onSaveDownload,
}) => {
  const [matchedStreams, setMatchedStreams] = useState<StreamItem[]>([]);
  const [otherStreams, setOtherStreams] = useState<StreamItem[]>([]);
  const [showOtherStreams, setShowOtherStreams] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pendingAddons, setPendingAddons] = useState<string[]>([]);
  const isDownloadMode = mode === 'download';

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPendingAddons([]);
    setMatchedStreams([]);
    setOtherStreams([]);
    setShowOtherStreams(false);

    const applyResult = (
      res: { matched: StreamItem[]; mismatched: StreamItem[] },
      done: boolean,
    ) => {
      if (cancelled) return;
      setMatchedStreams(res.matched);
      setOtherStreams(res.mismatched);
      const allStreams = [...res.matched, ...res.mismatched];
      if (allStreams.some(isStreamDubbedInPortuguese)) {
        registerDubbedAnime(meta.id, meta.name);
      }
      if (done && res.matched.length === 0 && res.mismatched.length > 0) {
        setShowOtherStreams(true);
      }
    };

    resolveStreamsDetailedForAnime(addons, meta, episode, {
      onUpdate: (res, progress) => {
        if (cancelled) return;
        setPendingAddons(progress.pendingAddons);
        applyResult(res, progress.done);
        if (progress.done) {
          setLoading(false);
        }
      },
    })
      .then((res) => {
        if (!cancelled) {
          applyResult(res, true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMatchedStreams([]);
          setOtherStreams([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPendingAddons([]);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [addons, meta, episode]);

  const renderStreamRow = (stream: StreamItem, isOther = false) => {
    const downloadable = canStreamBeDownloaded(stream);
    const isMagnet = Boolean(
      (!stream.url && stream.infoHash) || stream.url?.startsWith('magnet:'),
    );
    return (
      <div
        key={`${isOther ? 'other-' : ''}${stream.id}`}
        className={`rounded-2xl border transition p-3.5 flex items-center justify-between gap-3 ${
          isOther
            ? 'bg-[#1a1a1d] border-amber-500/20 hover:border-amber-500/40'
            : 'bg-[#202020] border-white/8 hover:border-white/20'
        }`}
      >
        <button
          type="button"
          onClick={() => (isDownloadMode ? onSaveDownload(stream) : onSelectStream(stream))}
          className="flex-1 min-w-0 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span
              className="px-2 py-0.5 rounded text-[10px] font-bold text-white"
              style={{ backgroundColor: isOther ? '#b45309' : 'var(--nuvio-accent)' }}
            >
              {stream.quality}
            </span>
            {isOther && (
              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/25">
                Outra temporada/ep
              </span>
            )}
            {isStreamDubbedInPortuguese(stream) && (
              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-[#22c55e]/20 text-[#22c55e]">
                {/\bdual\b/i.test(`${stream.title} ${stream.subtitle}`) ? 'Dual Áudio' : 'Dublado PT-BR'}
              </span>
            )}
            {isMagnet && (
              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-white/10 text-white/80">
                Magnet
              </span>
            )}
            <span className="text-[11px] text-[#A3A3A8] truncate">{stream.addonName}</span>
          </div>
          <div className="text-[13.5px] font-semibold text-white truncate">
            {stream.title}
          </div>
          <div className="text-[11.5px] text-[#A3A3A8] truncate mt-0.5">
            {stream.subtitle}
            {stream.sizeLabel ? ` · ${stream.sizeLabel}` : ''}
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!downloadable}
            onClick={() => onSaveDownload(stream)}
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition ${
              !downloadable
                ? 'bg-white/5 text-white/30 cursor-not-allowed'
                : isDownloadMode
                  ? 'bg-white text-[#090909] hover:opacity-90 cursor-pointer'
                  : 'bg-white/8 text-white/85 hover:bg-white/15 cursor-pointer'
            }`}
            title={
              !downloadable
                ? 'Fonte indisponível para download'
                : isMagnet
                  ? 'Abrir magnet no app de torrent'
                  : 'Baixar dentro do app'
            }
            aria-label="Baixar fonte"
          >
            <Download className="w-4 h-4" />
          </button>
          {!isDownloadMode && (
            <button
              type="button"
              onClick={() => onSelectStream(stream)}
              className="w-10 h-10 rounded-xl bg-white text-[#090909] flex items-center justify-center hover:opacity-90 cursor-pointer"
              title="Reproduzir"
              aria-label="Reproduzir fonte"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const hasAny = matchedStreams.length > 0 || otherStreams.length > 0;

  return (
    <div
      className="fixed inset-0 z-[72] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5 animate-animix-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#171717] border border-white/12 p-5 pb-[calc(1.25rem+var(--safe-bottom))] sm:p-6 animate-nuvio-sheet max-h-[82vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold text-white truncate">
              {isDownloadMode ? 'Escolher fonte para baixar' : 'Fontes e qualidade'}
            </h2>
            <p className="text-[12px] text-[#A3A3A8] truncate mt-0.5">
              {meta.name}
              {episode
                ? episode.absoluteEpisode && episode.absoluteEpisode !== episode.episode
                  ? ` · Ep. ${episode.absoluteEpisode} (T${episode.season} E${episode.episode})`
                  : ` · T${episode.season} E${episode.episode}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/15 active:scale-95 transition cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {episode && isUnreleasedEpisode(episode, meta) && (
          <div
            role="status"
            className="mb-3 rounded-2xl bg-amber-500/12 border border-amber-400/35 px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] text-amber-200 leading-snug"
          >
            <CalendarClock className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" />
            <span>
              Episódio ainda não lançado ({formatEpisodeReleaseHint(episode)}). As fontes podem não estar disponíveis ainda.
            </span>
          </div>
        )}

        {loading && (
          <div className="mb-3 space-y-2.5">
            <AnimixLoader
              variant="inline"
              label={
                pendingAddons.length > 0
                  ? `Consultando ${pendingAddons.join(', ')}...`
                  : 'Consultando addons de anime...'
              }
            />
            {!hasAny && <StreamRowsSkeleton count={3} />}
          </div>
        )}

        {!loading && !hasAny && (
          <div className="py-10 text-center space-y-2">
            <p className="text-[14px] font-medium text-white">Nenhuma fonte real encontrada</p>
            <p className="text-[12px] text-[#A3A3A8] max-w-xs mx-auto leading-relaxed">
              Verifique seus addons de transmissão em <strong className="text-white">Perfil → Addons</strong> para reproduzir ou baixar este episódio.
            </p>
          </div>
        )}

        {!loading && matchedStreams.length === 0 && otherStreams.length > 0 && (
          <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11.5px] text-amber-200 leading-relaxed">
            Nenhuma fonte confirmou exatamente {episode ? `T${episode.season} E${episode.episode}` : 'este episódio'}. Exibindo opções próximas retornadas pelos addons.
          </div>
        )}

        <div className="space-y-2.5 overflow-y-auto nuvio-scrollbar-hide pr-1">
          {matchedStreams.map((stream) => renderStreamRow(stream, false))}

          {otherStreams.length > 0 && matchedStreams.length > 0 && (
            <button
              type="button"
              onClick={() => setShowOtherStreams((prev) => !prev)}
              className="w-full py-2.5 px-3 rounded-xl bg-white/5 border border-white/10 text-[12px] font-medium text-[#A3A3A8] hover:text-white hover:bg-white/10 transition flex items-center justify-between cursor-pointer"
            >
              <span>Mostrar outras temporadas/episódios ({otherStreams.length})</span>
              {showOtherStreams ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>
          )}

          {showOtherStreams && otherStreams.map((stream) => renderStreamRow(stream, true))}
        </div>
      </div>
    </div>
  );
};
