import React, { useEffect, useState } from 'react';
import { Download, Play, X } from 'lucide-react';
import { EpisodeVideo, InstalledAddon, MetaPreview, StreamItem } from '../types/nuvio';
import { resolveStreamsForAnime } from '../services/stremio';
import { canStreamBeDownloaded } from '../services/downloadService';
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
  const [streams, setStreams] = useState<StreamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const isDownloadMode = mode === 'download';

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setStreams([]);

    resolveStreamsForAnime(addons, meta, episode)
      .then((remote) => {
        if (!cancelled) {
          setStreams(remote);
        }
      })
      .catch(() => {
        if (!cancelled) setStreams([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [addons, meta, episode]);

  return (
    <div className="fixed inset-0 z-[72] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#171717] border border-white/12 p-5 pb-[calc(1.25rem+var(--safe-bottom))] sm:p-6 animate-nuvio-sheet max-h-[82vh] flex flex-col">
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
            className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading && (
          <div className="mb-3 space-y-2.5">
            <AnimixLoader variant="inline" label="Consultando addons de anime..." />
            {streams.length === 0 && <StreamRowsSkeleton count={3} />}
          </div>
        )}

        {!loading && streams.length === 0 && (
          <div className="py-10 text-center space-y-2">
            <p className="text-[14px] font-medium text-white">Nenhuma fonte real encontrada</p>
            <p className="text-[12px] text-[#A3A3A8] max-w-xs mx-auto leading-relaxed">
              Verifique seus addons de transmissão em <strong className="text-white">Perfil → Addons</strong> para reproduzir ou baixar este episódio.
            </p>
          </div>
        )}

        <div className="space-y-2.5 overflow-y-auto nuvio-scrollbar-hide pr-1">
          {streams.map((stream) => {
            const downloadable = canStreamBeDownloaded(stream);
            const isMagnet = Boolean(
              (!stream.url && stream.infoHash) || stream.url?.startsWith('magnet:'),
            );
            return (
              <div
                key={stream.id}
                className="rounded-2xl bg-[#202020] border border-white/8 hover:border-white/20 transition p-3.5 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => (isDownloadMode ? onSaveDownload(stream) : onSelectStream(stream))}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className="px-2 py-0.5 rounded text-[10px] font-bold text-white"
                      style={{ backgroundColor: 'var(--nuvio-accent)' }}
                    >
                      {stream.quality}
                    </span>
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
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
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
                          : 'Baixar vídeo'
                    }
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  {!isDownloadMode && (
                    <button
                      type="button"
                      onClick={() => onSelectStream(stream)}
                      className="w-9 h-9 rounded-xl bg-white text-[#090909] flex items-center justify-center hover:opacity-90 cursor-pointer"
                      title="Reproduzir"
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
