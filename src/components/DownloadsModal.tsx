import React, { useState } from 'react';
import {
  Copy,
  Download,
  Folder,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { DownloadItem } from '../types/nuvio';
import { MediaImage } from './MediaImage';
import { getOfflineFolderLabel, openMagnetLink } from '../services/downloadService';

interface DownloadsModalProps {
  downloads: DownloadItem[];
  onClose: () => void;
  onPlayDownload: (dl: DownloadItem) => void;
  onTogglePause: (id: string) => void;
  onRetry?: (id: string) => void;
  onRemove: (id: string) => void;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / 1024 / 1024;
  if (mb < 1000) return `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB`;
  const gb = bytes / 1024 / 1024 / 1024;
  return `${gb.toFixed(2).replace('.', ',')} GB`;
}

export const DownloadsModal: React.FC<DownloadsModalProps> = ({
  downloads,
  onClose,
  onPlayDownload,
  onTogglePause,
  onRetry,
  onRemove,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const folderLabel = getOfflineFolderLabel();

  const handleCopyLink = (dl: DownloadItem) => {
    if (!dl.videoUrl) return;
    navigator.clipboard?.writeText(dl.videoUrl).catch(() => {});
    setCopiedId(dl.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-[72] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5 animate-animix-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Downloads offline"
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#171717] border border-white/12 p-5 pb-[calc(1.25rem+var(--safe-bottom))] sm:p-6 animate-nuvio-sheet max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Download className="w-5 h-5 shrink-0" style={{ color: 'var(--nuvio-accent)' }} />
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold text-white truncate">Downloads offline</h2>
              <p className="text-[11px] text-[#A3A3A8] truncate">
                Salvos dentro do app para assistir direto no player
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/15 cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pasta local do dispositivo */}
        <div className="mb-3.5 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/8 flex items-center gap-2 text-[11px] text-[#A3A3A8]">
          <Folder className="w-3.5 h-3.5 shrink-0 text-[var(--nuvio-accent)]" />
          <span className="truncate" title={folderLabel}>
            Pasta: <span className="text-white/85">{folderLabel}</span>
          </span>
        </div>

        {downloads.length === 0 ? (
          <div className="py-12 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center mb-3 text-[#A3A3A8]">
              <Download className="w-6 h-6" />
            </div>
            <h3 className="text-[14px] font-medium text-white mb-1">Nenhum episódio baixado</h3>
            <p className="text-[12px] text-[#A3A3A8] max-w-xs leading-relaxed">
              Toque em <strong className="text-white">Baixar</strong> em qualquer episódio ou filme para salvar na pasta do Animix e assistir offline aqui dentro.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 overflow-y-auto nuvio-scrollbar-hide pr-1">
            {downloads.map((dl) => {
              const isMagnet = Boolean(dl.videoUrl?.startsWith('magnet:'));
              const pct = Math.max(0, Math.min(100, Math.round(dl.progress || 0)));
              const isDownloading = dl.status === 'downloading';
              const isPaused = dl.status === 'paused';
              const isFailed = dl.status === 'failed';
              const isCompleted = dl.status === 'completed';
              const total = dl.totalBytes || dl.sizeBytes || 0;
              const downloaded = dl.downloadedBytes || (isCompleted ? total : 0);

              return (
                <div
                  key={dl.id}
                  className="rounded-2xl bg-[#202020] border border-white/8 p-3 space-y-2"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0 bg-[#121215]">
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
                      <div className="text-[11px] text-[#A3A3A8] truncate mt-0.5 tabular-nums">
                        {dl.episodeLabel ? `${dl.episodeLabel} · ` : ''}
                        {isMagnet ? 'Magnet · ' : ''}
                        {dl.quality}
                        {total > 0
                          ? ` · ${isCompleted ? formatSize(total) : `${formatSize(downloaded)} / ${formatSize(total)}`}`
                          : downloaded > 0
                            ? ` · ${formatSize(downloaded)}`
                            : ''}
                      </div>
                      {isDownloading && (
                        <div className="text-[10.5px] text-white/80 font-medium mt-0.5 tabular-nums">
                          Baixando offline... {pct > 0 ? `${pct}%` : ''}
                        </div>
                      )}
                      {isPaused && (
                        <div className="text-[10.5px] text-amber-300 font-medium mt-0.5 tabular-nums">
                          Pausado · {pct}%
                        </div>
                      )}
                      {isCompleted && !isMagnet && (
                        <div className="text-[10.5px] text-[#22c55e] font-medium mt-0.5">
                          {dl.localPath ? 'Pronto para assistir offline' : 'Salvo · Pronto no player'}
                        </div>
                      )}
                      {isFailed && (
                        <div className="text-[10.5px] text-[#ff6b76] mt-0.5 line-clamp-2">
                          {dl.errorMessage || 'Falha no download. Toque em tentar novamente.'}
                        </div>
                      )}
                      {copiedId === dl.id && (
                        <div className="text-[10.5px] text-[#22c55e] font-medium mt-0.5">
                          Link copiado!
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {(isDownloading || isPaused) && !isMagnet && (
                        <button
                          type="button"
                          onClick={() => onTogglePause(dl.id)}
                          className="w-9 h-9 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center cursor-pointer transition"
                          title={isDownloading ? 'Pausar' : 'Retomar'}
                          aria-label={isDownloading ? 'Pausar download' : 'Retomar download'}
                        >
                          {isDownloading ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          )}
                        </button>
                      )}

                      {isFailed && !isMagnet && onRetry && (
                        <button
                          type="button"
                          onClick={() => onRetry(dl.id)}
                          className="w-9 h-9 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center cursor-pointer transition"
                          title="Tentar novamente"
                          aria-label="Tentar download novamente"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isCompleted && !isMagnet && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPlayDownload(dl);
                          }}
                          className="w-9 h-9 rounded-full bg-white text-[#090909] flex items-center justify-center cursor-pointer hover:opacity-90 transition"
                          title="Assistir offline no app"
                          aria-label={`Assistir ${dl.title} offline`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </button>
                      )}

                      {isMagnet && dl.videoUrl && (
                        <button
                          type="button"
                          onClick={() => openMagnetLink(dl.videoUrl!, dl.title)}
                          className="w-9 h-9 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer hover:bg-white/20 transition"
                          title="Abrir magnet"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {!isMagnet && dl.videoUrl && isFailed && (
                        <button
                          type="button"
                          onClick={() => handleCopyLink(dl)}
                          className="w-9 h-9 rounded-full bg-white/8 text-white/80 hover:text-white flex items-center justify-center cursor-pointer transition"
                          title="Copiar link"
                          aria-label="Copiar link"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onRemove(dl.id)}
                        className="w-9 h-9 rounded-full bg-white/8 text-[#FF4D5A] hover:bg-[#FF4D5A]/15 flex items-center justify-center cursor-pointer transition"
                        title="Excluir arquivo"
                        aria-label={`Excluir ${dl.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Barra de progresso real */}
                  {(isDownloading || isPaused) && (
                    <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, pct)}%`,
                          backgroundColor: isPaused ? '#f59e0b' : 'var(--nuvio-accent)',
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
