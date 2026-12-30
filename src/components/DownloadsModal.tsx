import React, { useState } from 'react';
import { Copy, Download, ExternalLink, Play, Trash2, X } from 'lucide-react';
import { DownloadItem, StreamItem } from '../types/nuvio';
import { MediaImage } from './MediaImage';
import { openMagnetLink, startMediaDownload } from '../services/downloadService';

interface DownloadsModalProps {
  downloads: DownloadItem[];
  onClose: () => void;
  onPlayDownload: (dl: DownloadItem) => void;
  onTogglePause: (id: string) => void;
  onRemove: (id: string) => void;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Tamanho n/d';
  const mb = bytes / 1024 / 1024;
  if (mb < 1000) return `${Math.round(mb)} MB`;
  const gb = bytes / 1024 / 1024 / 1024;
  return `${gb.toFixed(1).replace('.', ',')} GB`;
}

function parseQuality(raw: string): StreamItem['quality'] {
  if (/2160p|4k|uhd/i.test(raw)) return '4K';
  if (/1080p|fhd/i.test(raw)) return '1080p';
  if (/720p/i.test(raw)) return '720p';
  if (/480p|sd/i.test(raw)) return 'SD';
  return 'HD';
}

export const DownloadsModal: React.FC<DownloadsModalProps> = ({
  downloads,
  onClose,
  onPlayDownload,
  onRemove,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyLink = (dl: DownloadItem) => {
    if (!dl.videoUrl) return;
    navigator.clipboard?.writeText(dl.videoUrl).catch(() => {});
    setCopiedId(dl.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleRedownload = (dl: DownloadItem) => {
    if (!dl.videoUrl) return;
    if (dl.videoUrl.startsWith('magnet:')) {
      openMagnetLink(dl.videoUrl, dl.title);
      return;
    }
    const stream: StreamItem = {
      id: dl.id,
      addonId: 'downloads',
      addonName: 'Download',
      title: dl.title,
      subtitle: dl.quality,
      url: dl.videoUrl,
      quality: parseQuality(dl.quality),
      isDirectPlayable: true,
    };
    startMediaDownload(
      {
        id: dl.metaId,
        type: dl.type,
        name: dl.title,
        year: '',
        description: '',
        genres: [],
      },
      stream,
    );
  };

  return (
    <div className="fixed inset-0 z-[72] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#171717] border border-white/12 p-5 pb-[calc(1.25rem+var(--safe-bottom))] sm:p-6 animate-nuvio-sheet max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <Download className="w-5 h-5" style={{ color: 'var(--nuvio-accent)' }} />
            <div>
              <h2 className="text-[17px] font-semibold text-white">Downloads</h2>
              <p className="text-[11px] text-[#A3A3A8]">
                Histórico de downloads iniciados e links salvos
              </p>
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

        {downloads.length === 0 ? (
          <div className="py-12 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center mb-3 text-[#A3A3A8]">
              <Download className="w-6 h-6" />
            </div>
            <h3 className="text-[14px] font-medium text-white mb-1">Nenhum download iniciado</h3>
            <p className="text-[12px] text-[#A3A3A8] max-w-xs leading-relaxed">
              Toque em <strong className="text-white">Baixar</strong> em qualquer episódio ou anime para escolher uma fonte real e iniciar o download.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 overflow-y-auto nuvio-scrollbar-hide pr-1">
            {downloads.map((dl) => {
              const isMagnet = Boolean(dl.videoUrl?.startsWith('magnet:'));
              return (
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
                    <div className="text-[11px] text-[#A3A3A8] truncate mt-0.5">
                      {dl.episodeLabel ? `${dl.episodeLabel} · ` : ''}
                      {isMagnet ? 'Magnet · ' : ''}
                      {dl.quality}
                      {dl.sizeBytes > 0 ? ` · ${formatSize(dl.sizeBytes)}` : ''}
                    </div>
                    {copiedId === dl.id && (
                      <div className="text-[10.5px] text-[#22c55e] font-medium mt-0.5">
                        Link copiado!
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {dl.videoUrl && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopyLink(dl)}
                          className="w-8 h-8 rounded-full bg-white/8 text-white/80 hover:text-white flex items-center justify-center cursor-pointer transition"
                          title="Copiar link direto"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRedownload(dl)}
                          className="w-8 h-8 rounded-full bg-white/8 text-white/80 hover:text-white flex items-center justify-center cursor-pointer transition"
                          title={isMagnet ? 'Abrir no app de torrent' : 'Baixar novamente'}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    {!isMagnet && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPlayDownload(dl);
                        }}
                        className="w-8 h-8 rounded-full bg-white text-[#090909] flex items-center justify-center cursor-pointer hover:opacity-90 transition"
                        title="Assistir no player"
                      >
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemove(dl.id)}
                      className="w-8 h-8 rounded-full bg-white/8 text-[#FF4D5A] hover:bg-[#FF4D5A]/15 flex items-center justify-center cursor-pointer transition"
                      title="Excluir"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
