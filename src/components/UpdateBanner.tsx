import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Sparkles, WifiOff, X } from 'lucide-react';
import { VersionCheckResponse } from '../data/appVersion';

interface UpdateBannerProps {
  webUpdateReady: boolean;
  applyingWebUpdate: boolean;
  remoteInfo: VersionCheckResponse | null;
  dismissed: boolean;
  onApplyWebUpdate: () => void;
  onOpenUpdatesPanel: () => void;
  onDismiss: () => void;
}

export const UpdateBanner: React.FC<UpdateBannerProps> = ({
  webUpdateReady,
  applyingWebUpdate,
  remoteInfo,
  dismissed,
  onApplyWebUpdate,
  onOpenUpdatesPanel,
  onDismiss,
}) => {
  const hasApkUpdate = Boolean(remoteInfo?.hasUpdate);
  if (dismissed || (!webUpdateReady && !hasApkUpdate)) return null;

  return (
    <div className="fixed bottom-[calc(5.25rem+var(--safe-bottom))] md:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-[65] animate-nuvio-sheet">
      <div className="rounded-2xl bg-[#16161A]/95 backdrop-blur-xl border border-white/15 p-3.5 shadow-2xl flex items-start gap-3">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
          style={{ backgroundColor: 'var(--nuvio-accent)' }}
        >
          {webUpdateReady ? <RefreshCw className="w-4 h-4" /> : <Download className="w-4 h-4" />}
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-white flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#E8C15D] shrink-0" />
            {webUpdateReady
              ? 'Nova atualização do Animix pronta'
              : `Animix v${remoteInfo?.remoteVersion} disponível`}
          </div>
          <p className="text-[11.5px] text-[#A3A3A8] mt-0.5 leading-snug">
            {webUpdateReady
              ? 'Recarregue para aplicar os recursos e correções mais recentes.'
              : remoteInfo?.apkUrl
                ? 'Nova versão do APK Android pronta para baixar.'
                : 'Confira as novidades na central de atualizações.'}
          </p>

          <div className="flex items-center gap-2 mt-2.5">
            {webUpdateReady ? (
              <button
                type="button"
                disabled={applyingWebUpdate}
                onClick={onApplyWebUpdate}
                className="h-7 px-3 rounded-lg text-[11.5px] font-semibold text-white cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                {applyingWebUpdate ? 'Atualizando...' : 'Atualizar agora'}
              </button>
            ) : remoteInfo?.apkUrl ? (
              <a
                href={remoteInfo.apkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-7 px-3 rounded-lg text-[11.5px] font-semibold text-white inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                <Download className="w-3 h-3" />
                Baixar APK
              </a>
            ) : null}
            <button
              type="button"
              onClick={onOpenUpdatesPanel}
              className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11.5px] text-white cursor-pointer"
            >
              Detalhes
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="text-[#6E6E73] hover:text-white p-1 cursor-pointer"
          aria-label="Fechar aviso de atualização"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed bottom-[calc(5.25rem+var(--safe-bottom))] md:bottom-5 left-4 z-[64] flex items-center gap-2 rounded-full bg-amber-500/95 px-3 py-1.5 text-[11.5px] font-semibold text-black shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      Modo offline · Usando cache e downloads locais
    </div>
  );
};
