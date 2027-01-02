import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Share,
  Share2,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  APP_RELEASE,
  VersionCheckResponse,
  compareSemver,
  getBundledGithubRepo,
} from '../data/appVersion';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { NativeUpdateStatus } from '../utils/nativeBridge';

interface UpdateCenterViewProps {
  isNativeAndroid: boolean;
  webUpdateReady: boolean;
  checking: boolean;
  applyingWebUpdate: boolean;
  remoteInfo: VersionCheckResponse | null;
  installState: NativeUpdateStatus;
  onCheckForUpdates: (options?: { force?: boolean }) => Promise<VersionCheckResponse | null>;
  onApplyWebUpdate: () => Promise<void>;
  onInstallApk: (url: string) => void;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export const UpdateCenterView: React.FC<UpdateCenterViewProps> = ({
  isNativeAndroid,
  webUpdateReady,
  checking,
  applyingWebUpdate,
  remoteInfo,
  installState,
  onCheckForUpdates,
  onApplyWebUpdate,
  onInstallApk,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string>('');
  const [statusIsError, setStatusIsError] = useState(false);
  const [apkSharedFeedback, setApkSharedFeedback] = useState<'idle' | 'copied'>('idle');

  const isNewerRemote = Boolean(
    remoteInfo?.hasUpdate &&
      remoteInfo.remoteVersion &&
      compareSemver(remoteInfo.remoteVersion, APP_RELEASE.version) > 0,
  );
  const effectiveVersion =
    isNewerRemote && remoteInfo?.remoteVersion ? remoteInfo.remoteVersion : APP_RELEASE.version;
  const effectiveFileName =
    isNewerRemote && remoteInfo?.apkFileName
      ? remoteInfo.apkFileName
      : `Animix-v${APP_RELEASE.version}.apk`;
  const bundledRepo = getBundledGithubRepo();
  const effectiveShareUrl =
    isNewerRemote && remoteInfo?.apkUrl
      ? remoteInfo.apkUrl
      : `https://github.com/${bundledRepo}/releases/download/v${APP_RELEASE.version}/${effectiveFileName}`;

  const handleShareApk = async () => {
    const shareUrl = effectiveShareUrl;
    const fileName = effectiveFileName;
    const shareTitle = `${APP_RELEASE.appName} v${effectiveVersion}`;
    const shareText = `Baixe o aplicativo ${APP_RELEASE.appName} (${fileName}) para Android:`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        const name = (err as { name?: string } | null)?.name;
        if (name === 'AbortError') return;
      }
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareUrl);
        setApkSharedFeedback('copied');
        window.setTimeout(() => setApkSharedFeedback('idle'), 2200);
        return;
      }
    } catch {
      // continua para o fallback baseado em textarea
    }

    try {
      const el = document.createElement('textarea');
      el.value = shareUrl;
      el.setAttribute('readonly', '');
      el.style.position = 'absolute';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(el);
      if (copied) {
        setApkSharedFeedback('copied');
        window.setTimeout(() => setApkSharedFeedback('idle'), 2200);
        return;
      }
    } catch {
      // fallback falhou
    }

    setStatusIsError(true);
    setStatusFeedback('Não foi possível compartilhar ou copiar o link do APK neste dispositivo.');
  };

  const handleCheck = async (force = true) => {
    setStatusFeedback('');
    setStatusIsError(false);
    const result = await onCheckForUpdates({ force });
    if (!result) {
      setStatusIsError(true);
      setStatusFeedback('Não foi possível verificar atualizações agora.');
      return;
    }
    if (result.error) {
      setStatusIsError(true);
      setStatusFeedback(result.error);
      return;
    }
    setStatusIsError(false);
    if (result.hasUpdate) {
      setStatusFeedback(`Nova versão encontrada: v${result.remoteVersion}!`);
    } else {
      setStatusFeedback(`Você já está na versão mais recente (v${APP_RELEASE.version}).`);
    }
  };

  const isDownloadingApk = installState.status === 'downloading';

  const runtimeLabel = isNativeAndroid
    ? 'Android APK'
    : isInstalled
      ? 'PWA Instalado'
      : 'Web / Navegador';

  const showWebUpdate = !isNativeAndroid && webUpdateReady;
  const hasApkUpdate = Boolean(remoteInfo?.hasUpdate);

  return (
    <div className="space-y-4">
      {/* Cartão principal estilo Nuvio: versão instalada + checagem + download direto */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="Animix"
              className="w-12 h-12 rounded-2xl border border-white/15 shadow-lg object-cover shrink-0"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-[16px] font-bold text-white">
                  Animix v{APP_RELEASE.version}
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-white/8 text-[11px] font-mono text-[#D1D1D6]">
                  Build {APP_RELEASE.versionCode}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/8 text-[11px] text-[#A3A3A8]">
                  {runtimeLabel}
                </span>
              </div>
              <p className="text-[12px] text-[#A3A3A8] mt-0.5">
                Atualizações automáticas ativadas · {APP_RELEASE.releaseDate}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheck(true)}
            className="h-9 px-4 rounded-xl text-[12.5px] font-semibold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition"
            style={{ backgroundColor: 'var(--nuvio-accent)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Verificando...' : 'Verificar atualizações'}
          </button>
        </div>

        {/* Atualização web pronta */}
        {showWebUpdate && (
          <div className="rounded-xl bg-[#22c55e]/10 border border-[#22c55e]/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-semibold text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#22c55e]" />
                Nova versão pronta para aplicar
              </div>
              <p className="text-[12px] text-[#C8C8CE] mt-0.5">
                Os arquivos atualizados já foram baixados em segundo plano.
              </p>
            </div>
            <button
              type="button"
              disabled={applyingWebUpdate}
              onClick={() => void onApplyWebUpdate()}
              className="h-9 px-3.5 rounded-xl bg-[#22c55e] text-black text-[12.5px] font-bold cursor-pointer disabled:opacity-60"
            >
              {applyingWebUpdate ? 'Aplicando...' : 'Atualizar e recarregar'}
            </button>
          </div>
        )}

        {/* Nova atualização Android disponível */}
        {hasApkUpdate && remoteInfo && (
          <div className="rounded-xl bg-[var(--nuvio-accent-soft)] border border-[var(--nuvio-accent)]/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-white flex items-center gap-1.5">
                  <Download className="w-4 h-4" style={{ color: 'var(--nuvio-accent)' }} />
                  Nova versão disponível: v{remoteInfo.remoteVersion}
                  {remoteInfo.remoteVersionCode > 0 ? ` (Build ${remoteInfo.remoteVersionCode})` : ''}
                </div>
                <p className="text-[12px] text-[#D1D1D6] mt-0.5">
                  {remoteInfo.apkFileName
                    ? `${remoteInfo.apkFileName}${remoteInfo.apkSizeBytes ? ` · ${formatBytes(remoteInfo.apkSizeBytes)}` : ''}`
                    : 'Atualização pronta para instalar dentro do aplicativo'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {remoteInfo.apkUrl && (
                  <button
                    type="button"
                    disabled={isDownloadingApk}
                    onClick={() => onInstallApk(remoteInfo.apkUrl!)}
                    className="h-9 px-4 rounded-xl text-[12.5px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-lg"
                    style={{ backgroundColor: 'var(--nuvio-accent)' }}
                  >
                    <Download className={`w-3.5 h-3.5 ${isDownloadingApk ? 'animate-bounce' : ''}`} />
                    {isDownloadingApk
                      ? installState.progress >= 0
                        ? `Baixando ${installState.progress}%`
                        : 'Baixando...'
                      : 'Atualizar no app'}
                  </button>
                )}
                {remoteInfo.releaseUrl && (
                  <a
                    href={remoteInfo.releaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-[12px] font-medium text-white inline-flex items-center gap-1.5"
                  >
                    Release
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>

            {isDownloadingApk && (
              <div className="space-y-1.5">
                <div className="h-2 w-full rounded-full bg-black/45 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      backgroundColor: 'var(--nuvio-accent)',
                      width: `${installState.progress >= 0 ? Math.max(6, installState.progress) : 45}%`,
                    }}
                  />
                </div>
                <p className="text-[11.5px] text-[#D1D1D6]">
                  {installState.message || 'Baixando atualização...'}
                </p>
              </div>
            )}

            {installState.status !== 'idle' &&
              installState.status !== 'downloading' &&
              installState.message && (
                <div
                  className={`rounded-lg px-3 py-2 text-[12px] flex items-center gap-2 ${
                    installState.status === 'error'
                      ? 'bg-red-500/15 border border-red-500/30 text-red-200'
                      : installState.status === 'permission_required'
                        ? 'bg-amber-500/15 border border-amber-500/30 text-amber-200'
                        : 'bg-[#22c55e]/15 border border-[#22c55e]/30 text-[#D1FAE5]'
                  }`}
                >
                  {installState.status === 'error' ||
                  installState.status === 'permission_required' ? (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  )}
                  <span>{installState.message}</span>
                </div>
              )}
          </div>
        )}

        {/* Status atualizado / erro */}
        {!showWebUpdate && !hasApkUpdate && (
          <div className="space-y-3">
            <div
              className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] border ${
                statusIsError
                  ? 'bg-red-500/10 border-red-500/30'
                  : 'bg-black/35 border-white/8'
              }`}
            >
              <div
                className={`flex items-center gap-2 ${
                  statusIsError ? 'text-red-200' : 'text-[#C8C8CE]'
                }`}
              >
                {statusIsError ? (
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#22c55e] shrink-0" />
                )}
                <span>
                  {statusFeedback || `Você já está na versão mais recente (v${APP_RELEASE.version} · Build ${APP_RELEASE.versionCode}).`}
                </span>
              </div>
              {remoteInfo?.checkedAt && (
                <span className="text-[11px] text-[#6E6E73] shrink-0">
                  {new Date(remoteInfo.checkedAt).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/5 border border-white/8">
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-white truncate">
                  {effectiveFileName}
                </div>
                <p className="text-[11px] text-[#A3A3A8]">
                  Compartilhe o link oficial do aplicativo Android (v{effectiveVersion})
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleShareApk()}
                className="h-8 px-3 rounded-lg text-[11.5px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer bg-white/10 hover:bg-white/15 transition shrink-0"
              >
                {apkSharedFeedback === 'copied' ? (
                  <Check className="w-3.5 h-3.5 text-[#22c55e]" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                {apkSharedFeedback === 'copied' ? 'Link copiado!' : 'Compartilhar APK'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Instalar no celular (exibido apenas na web quando ainda não instalado) */}
      {!isNativeAndroid && !isInstalled && (
        <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2.5 text-white">
            <Smartphone className="w-4 h-4" style={{ color: 'var(--nuvio-accent)' }} />
            <h3 className="text-[14.5px] font-semibold">Instalar no celular</h3>
          </div>
          <p className="text-[12.5px] text-[#A3A3A8] leading-relaxed">
            Instale o Animix em tela cheia no Android, PC ou iPhone para receber atualizações
            automáticas assim que forem publicadas.
          </p>

          {isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="h-10 px-4 rounded-xl text-[13px] font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
              style={{ backgroundColor: 'var(--nuvio-accent)' }}
            >
              <Download className="w-4 h-4" />
              Instalar Animix agora
            </button>
          ) : isIOS ? (
            <>
              <button
                type="button"
                onClick={() => setShowIOSGuide((v) => !v)}
                className="h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-[12.5px] font-medium text-white inline-flex items-center gap-2 cursor-pointer"
              >
                <Share className="w-3.5 h-3.5" />
                Como instalar no iPhone / iPad
              </button>
              {showIOSGuide && (
                <div className="rounded-xl bg-black/40 border border-white/10 p-3 text-[12px] text-[#D1D1D6] space-y-1">
                  <p>
                    1. Toque no botão <strong className="text-white">Compartilhar</strong> do Safari.
                  </p>
                  <p>
                    2. Role para baixo e toque em{' '}
                    <strong className="text-white">Adicionar à Tela de Início</strong>.
                  </p>
                </div>
              )}
            </>
          ) : (
            <p className="text-[11.5px] text-[#7A7A82]">
              Abra no Chrome e toque em{' '}
              <strong className="text-[#C8C8CE]">Instalar aplicativo</strong> no menu do navegador.
            </p>
          )}
        </section>
      )}

      {/* Notas da versão */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-2.5">
        <h3 className="text-[14px] font-semibold text-white">
          Novidades da versão {effectiveVersion}
        </h3>
        <ul className="space-y-1.5">
          {(isNewerRemote && remoteInfo?.notes ? remoteInfo.notes : APP_RELEASE.changelog).map((item, idx) => (
            <li key={`${idx}-${item}`} className="flex items-start gap-2 text-[12.5px] text-[#C8C8CE]">
              <CheckCircle2
                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                style={{ color: 'var(--nuvio-accent)' }}
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
