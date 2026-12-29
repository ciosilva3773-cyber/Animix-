import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Github,
  Package,
  RefreshCw,
  Share,
  Smartphone,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { APP_RELEASE, VersionCheckResponse } from '../data/appVersion';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { normalizeGithubRepo } from '../hooks/useAppUpdater';
import type { NativeUpdateStatus } from '../utils/nativeBridge';

interface UpdateCenterViewProps {
  isNativeAndroid: boolean;
  webUpdateReady: boolean;
  checking: boolean;
  applyingWebUpdate: boolean;
  remoteInfo: VersionCheckResponse | null;
  savedRepo: string;
  installState: NativeUpdateStatus;
  onCheckForUpdates: (options?: { repo?: string; force?: boolean }) => Promise<VersionCheckResponse | null>;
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
  savedRepo,
  installState,
  onCheckForUpdates,
  onApplyWebUpdate,
  onInstallApk,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [repoInput, setRepoInput] = useState(savedRepo);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string>('');
  const [statusIsError, setStatusIsError] = useState(false);

  useEffect(() => {
    setRepoInput(savedRepo);
  }, [savedRepo]);

  const handleCheck = async (force = true) => {
    setStatusFeedback('');
    setStatusIsError(false);
    const cleanedRepo = normalizeGithubRepo(repoInput);
    setRepoInput(cleanedRepo);
    const result = await onCheckForUpdates({ repo: cleanedRepo, force });
    if (!result) {
      setStatusIsError(true);
      setStatusFeedback('Não foi possível consultar o servidor de atualizações agora.');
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
    } else if (!cleanedRepo) {
      setStatusFeedback(
        `Versão local v${APP_RELEASE.version}. Informe usuario/repositorio abaixo para detectar releases do GitHub.`,
      );
    } else {
      setStatusFeedback(`Você já está na versão mais recente (v${APP_RELEASE.version}).`);
    }
  };

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const isDownloadingApk = installState.status === 'downloading';

  const runtimeLabel = isNativeAndroid
    ? 'Android APK'
    : isInstalled
      ? 'PWA Instalado'
      : 'Web / Navegador';

  const hasApkUpdate = Boolean(remoteInfo?.hasUpdate);

  return (
    <div className="space-y-4">
      {/* 1. Cartão da versão instalada e verificação em tempo real */}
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
                Pacote Android <code className="text-white/90">{APP_RELEASE.appId}</code> ·{' '}
                {APP_RELEASE.releaseDate}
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

        {/* Estado da atualização */}
        {webUpdateReady && (
          <div className="rounded-xl bg-[#22c55e]/10 border border-[#22c55e]/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-semibold text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#22c55e]" />
                Nova versão web pronta para aplicar
              </div>
              <p className="text-[12px] text-[#C8C8CE] mt-0.5">
                O Service Worker já baixou os arquivos atualizados em segundo plano.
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

        {hasApkUpdate && remoteInfo && (
          <div className="rounded-xl bg-[var(--nuvio-accent-soft)] border border-[var(--nuvio-accent)]/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-white flex items-center gap-1.5">
                  <Download className="w-4 h-4" style={{ color: 'var(--nuvio-accent)' }} />
                  Nova versão disponível: v{remoteInfo.remoteVersion} (Build {remoteInfo.remoteVersionCode})
                </div>
                <p className="text-[12px] text-[#D1D1D6] mt-0.5">
                  {remoteInfo.apkFileName
                    ? `${remoteInfo.apkFileName}${remoteInfo.apkSizeBytes ? ` · ${formatBytes(remoteInfo.apkSizeBytes)}` : ''}`
                    : 'Atualização publicada no canal de releases'}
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
                  {installState.message || 'Baixando APK do GitHub Releases...'}
                </p>
              </div>
            )}

            {installState.status !== 'idle' && installState.status !== 'downloading' && installState.message && (
              <div
                className={`rounded-lg px-3 py-2 text-[12px] flex items-center gap-2 ${
                  installState.status === 'error'
                    ? 'bg-red-500/15 border border-red-500/30 text-red-200'
                    : installState.status === 'permission_required'
                      ? 'bg-amber-500/15 border border-amber-500/30 text-amber-200'
                      : 'bg-[#22c55e]/15 border border-[#22c55e]/30 text-[#D1FAE5]'
                }`}
              >
                {installState.status === 'error' || installState.status === 'permission_required' ? (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{installState.message}</span>
              </div>
            )}
          </div>
        )}

        {!webUpdateReady && !hasApkUpdate && (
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
                {statusFeedback ||
                  (savedRepo
                    ? `Animix v${APP_RELEASE.version} atualizado · Monitorando ${savedRepo}`
                    : `Animix v${APP_RELEASE.version} · Configure seu repositório GitHub abaixo`)}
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
        )}
      </section>

      {/* 2. Instalar no dispositivo agora (PWA / Tela inicial) */}
      {!isInstalled && (
        <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-white">
              <Smartphone className="w-4 h-4" style={{ color: 'var(--nuvio-accent)' }} />
              <h3 className="text-[14.5px] font-semibold">Instalar no celular (App Web / PWA)</h3>
            </div>
          </div>
          <p className="text-[12.5px] text-[#A3A3A8] leading-relaxed">
            Enquanto o APK estiver sendo compilado, você já pode instalar o Animix em tela cheia no
            Android, PC ou iPhone com atualizações automáticas instantâneas.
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
                  <p>1. Toque no botão <strong className="text-white">Compartilhar</strong> do Safari.</p>
                  <p>2. Role para baixo e toque em <strong className="text-white">Adicionar à Tela de Início</strong>.</p>
                </div>
              )}
            </>
          ) : (
            <p className="text-[11.5px] text-[#7A7A82]">
              Abra no Chrome (Android ou Desktop) e toque em <strong className="text-[#C8C8CE]">Instalar aplicativo</strong> no menu do navegador.
            </p>
          )}
        </section>
      )}

      {/* 3. Canal de Atualizações APK & Projeto Android v1.0.0 */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-2.5 text-white">
          <Package className="w-4 h-4 text-[#A3A3A8]" />
          <h3 className="text-[14.5px] font-semibold">Projeto Android APK (v{APP_RELEASE.version})</h3>
        </div>
        <p className="text-[12.5px] text-[#B5B5BC] leading-relaxed">
          O projeto Android nativo já está configurado na pasta <code className="text-white">/android</code>{' '}
          (Capacitor 7, <code className="text-white">versionName &quot;{APP_RELEASE.version}&quot;</code>,{' '}
          <code className="text-white">versionCode {APP_RELEASE.versionCode}</code>, ícones e splash
          com a logo oficial) junto do workflow automático <code className="text-white">.github/workflows/build-apk.yml</code>.
        </p>

        {/* Configurar repositório GitHub Releases */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCheck(true);
          }}
          className="rounded-xl bg-black/35 border border-white/8 p-3.5 space-y-2.5"
        >
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-white">
            <Github className="w-4 h-4 text-[#A3A3A8]" />
            Canal de releases APK no GitHub (opcional)
          </div>
          <p className="text-[11.5px] text-[#A3A3A8]">
            Informe <code className="text-white">usuario/repositorio</code> para que o aplicativo
            busque novas versões de <code className="text-white">.apk</code> automaticamente no
            GitHub Releases.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="ex.: meu-usuario/animix"
              className="flex-1 h-9 px-3 rounded-lg bg-black/60 border border-white/12 text-[12.5px] text-white outline-none focus:border-[var(--nuvio-accent)] min-w-0"
            />
            <button
              type="submit"
              disabled={checking}
              className="h-9 px-3.5 rounded-lg bg-white/10 hover:bg-white/15 text-[12px] font-semibold text-white cursor-pointer shrink-0 disabled:opacity-60"
            >
              Salvar e testar
            </button>
          </div>
        </form>

        {/* Comandos para gerar o APK */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#D1D1D6]">
            <Terminal className="w-3.5 h-3.5 text-[#A3A3A8]" />
            Gerar o arquivo .apk localmente ou via GitHub Actions (tag <code className="text-white">v{APP_RELEASE.version}</code>)
          </div>
          {[
            'npm run android:sync',
            'cd android && ./gradlew assembleDebug',
          ].map((cmd) => (
            <div
              key={cmd}
              className="rounded-xl bg-black/45 border border-white/8 px-3 py-2 flex items-center justify-between gap-2"
            >
              <code className="text-[11.5px] font-mono text-[#E5E5EA] truncate">{cmd}</code>
              <button
                type="button"
                onClick={() => void copyCommand(cmd)}
                className="text-[11px] text-[#A3A3A8] hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedCmd === cmd ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Notas da versão atual */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-2.5">
        <h3 className="text-[14px] font-semibold text-white">
          Notas da versão {APP_RELEASE.version}
        </h3>
        <ul className="space-y-1.5">
          {(remoteInfo?.notes ?? APP_RELEASE.changelog).map((item) => (
            <li key={item} className="flex items-start gap-2 text-[12.5px] text-[#C8C8CE]">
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
