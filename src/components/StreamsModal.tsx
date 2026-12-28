import React, { useEffect, useState } from 'react';
import { Download, Play, X } from 'lucide-react';
import { EpisodeVideo, InstalledAddon, MetaPreview, StreamItem } from '../types/nuvio';
import { buildDemoStreamsForMeta } from '../data/seedCatalog';
import { resolveStreamsForAnime } from '../services/stremio';
import { AnimixLoader, StreamRowsSkeleton } from './AnimixLoader';

interface StreamsModalProps {
  meta: MetaPreview;
  episode?: EpisodeVideo;
  addons: InstalledAddon[];
  onClose: () => void;
  onSelectStream: (stream: StreamItem) => void;
  onSaveDownload: (stream: StreamItem) => void;
}

export const StreamsModal: React.FC<StreamsModalProps> = ({
  meta,
  episode,
  addons,
  onClose,
  onSelectStream,
  onSaveDownload,
}) => {
  const [streams, setStreams] = useState<StreamItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    resolveStreamsForAnime(addons, meta, episode)
      .then((remote) => {
        if (!cancelled) {
          if (remote.length > 0) {
            setStreams(remote);
          } else {
            setStreams(buildDemoStreamsForMeta(meta));
          }
        }
      })
      .catch(() => {
        if (!cancelled) setStreams(buildDemoStreamsForMeta(meta));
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
            <h2 className="text-[17px] font-semibold text-white truncate">Fontes e qualidade</h2>
            <p className="text-[12px] text-[#A3A3A8] truncate mt-0.5">
              {meta.name}
              {episode ? ` · T${episode.season} E${episode.episode}` : ''}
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

        <div className="space-y-2.5 overflow-y-auto nuvio-scrollbar-hide pr-1">
          {streams.map((stream) => (
            <div
              key={stream.id}
              className="rounded-2xl bg-[#202020] border border-white/8 hover:border-white/20 transition p-3.5 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => onSelectStream(stream)}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="px-2 py-0.5 rounded text-[10px] font-bold text-white"
                    style={{ backgroundColor: 'var(--nuvio-accent)' }}
                  >
                    {stream.quality}
                  </span>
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
                  onClick={() => onSaveDownload(stream)}
                  className="w-9 h-9 rounded-xl bg-white/8 text-white/85 flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  title="Salvar download"
                >
                  <Download className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectStream(stream)}
                  className="w-9 h-9 rounded-xl bg-white text-[#090909] flex items-center justify-center hover:opacity-90 cursor-pointer"
                  title="Reproduzir"
                >
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
