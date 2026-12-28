import React from 'react';
import { Download, Pause, Play, Trash2, X } from 'lucide-react';
import { DownloadItem } from '../types/nuvio';
import { MediaImage } from './MediaImage';

interface DownloadsModalProps {
  downloads: DownloadItem[];
  onClose: () => void;
  onPlayDownload: (dl: DownloadItem) => void;
  onTogglePause: (id: string) => void;
  onRemove: (id: string) => void;
}

function formatSize(bytes: number): string {
  const gb = bytes / 1024 / 1024 / 1024;
  return `${gb.toFixed(1).replace('.', ',')} GB`;
}

export const DownloadsModal: React.FC<DownloadsModalProps> = ({
  downloads,
  onClose,
  onPlayDownload,
  onTogglePause,
  onRemove,
}) => {
  return (
    <div className="fixed inset-0 z-[72] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#171717] border border-white/12 p-5 pb-[calc(1.25rem+var(--safe-bottom))] sm:p-6 animate-nuvio-sheet max-h-[82vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <Download className="w-5 h-5" style={{ color: 'var(--nuvio-accent)' }} />
            <h2 className="text-[17px] font-semibold text-white">Downloads</h2>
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

        {downloads.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#A3A3A8]">
            Nenhum download salvo ainda.
          </div>
        ) : (
          <div className="space-y-2.5 overflow-y-auto nuvio-scrollbar-hide pr-1">
            {downloads.map((dl) => (
              <div
                key={dl.id}
                className="rounded-2xl bg-[#202020] border border-white/8 p-3 flex items-center gap-3"
              >
                <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0">
                  <MediaImage
                    src={dl.background || dl.poster}
                    alt={dl.title}
                    className="w-full h-full object-cover"
                    fallbackLabel={dl.title}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] font-semibold text-white truncate">
                    {dl.title}
                  </div>
                  <div className="text-[11px] text-[#A3A3A8] truncate">
                    {dl.episodeLabel ? `${dl.episodeLabel} · ` : ''}
                    {dl.quality} · {formatSize(dl.sizeBytes)}
                  </div>
                  {dl.status !== 'completed' && (
                    <div className="h-1 bg-white/10 rounded-full mt-1.5 overflow-hidden">
                      <div
                        className="h-full"
                        style={{ width: `${dl.progress}%`, backgroundColor: 'var(--nuvio-accent)' }}
                      />
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {dl.status === 'completed' ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onPlayDownload(dl);
                      }}
                      className="w-8 h-8 rounded-full bg-white text-[#090909] flex items-center justify-center cursor-pointer"
                      title="Assistir offline"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onTogglePause(dl.id)}
                      className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
                      title={dl.status === 'paused' ? 'Retomar' : 'Pausar'}
                    >
                      {dl.status === 'paused' ? (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      ) : (
                        <Pause className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemove(dl.id)}
                    className="w-8 h-8 rounded-full bg-white/8 text-[#FF4D5A] flex items-center justify-center cursor-pointer"
                    title="Excluir"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
