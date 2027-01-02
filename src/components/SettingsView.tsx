import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  HardDrive,
  Info,
  Lock,
  Play,
  Puzzle,
  RefreshCw,
  Smartphone,
  Trash2,
  Users,
} from 'lucide-react';
import type { User } from '../services/firebase';
import {
  AutoClearCacheInterval,
  InstalledAddon,
  LibraryItem,
  MetaPreview,
  NuvioProfile,
  NuvioSettingsState,
  ProfileWatchStats,
} from '../types/nuvio';
import {
  clearAllAppCaches,
  formatCacheSize,
  getTotalAppCacheSizeBytes,
} from '../utils/cacheManager';
import type { VersionCheckResponse } from '../data/appVersion';
import { APP_RELEASE } from '../data/appVersion';
import { SUGGESTED_ADDONS } from '../data/seedCatalog';
import { ProfileStatsPanel } from './ProfileStatsPanel';
import { TrackingView } from './TrackingView';
import { AboutView } from './AboutView';
import { UpdateCenterView } from './UpdateCenterView';

interface SettingsViewProps {
  activeProfile: NuvioProfile;
  cloudUser: User | null;
  authReady: boolean;
  cloudSyncing: boolean;
  lastSyncedAt: number | null;
  settings: NuvioSettingsState;
  addons: InstalledAddon[];
  allKnownMeta: MetaPreview[];
  library: LibraryItem[];
  watchedIds: string[];
  watchStats: ProfileWatchStats;
  downloadsCount: number;
  partyCode: string;
  onSelectGenre?: (genre: string) => void;
  onSignInCloud: () => void;
  onSignOutCloud: () => void;
  onUpdatePlayerSettings: (patch: Partial<NuvioSettingsState['player']>) => void;
  onUpdateIntegrations: (patch: Partial<NuvioSettingsState['integrations']>) => void;
  onSyncTrackerEntries?: (
    provider: 'mal' | 'anilist' | 'kitsu',
    entries: import('../types/nuvio').SyncedTrackerEntry[],
  ) => Promise<{ importedCount: number; pushedCount: number }>;
  onAddAddon: (url: string) => Promise<{ ok: boolean; message: string }>;
  onToggleAddon: (addonId: string) => void;
  onRemoveAddon: (addonId: string) => void;
  onRefreshAddon: (addonId: string) => void;
  onOpenProfileSwitcher: () => void;
  onOpenDownloads: () => void;
  onOpenParty: () => void;
  initialPanel?: SettingsPanel;
  currentPanel?: SettingsPanel;
  onPanelChange?: (panel: SettingsPanel) => void;
  updater: {
    isNativeAndroid: boolean;
    webUpdateReady: boolean;
    checking: boolean;
    applyingWebUpdate: boolean;
    remoteInfo: VersionCheckResponse | null;
    hasAnyUpdate: boolean;
    installState: {
      status: 'idle' | 'downloading' | 'ready' | 'permission_required' | 'error';
      progress: number;
      message: string;
    };
    checkForUpdates: (options?: { force?: boolean }) => Promise<VersionCheckResponse | null>;
    applyWebUpdate: () => Promise<void>;
    installApkUpdate: (url: string) => void;
  };
}

export type SettingsPanel =
  | 'root'
  | 'addons'
  | 'player'
  | 'sync'
  | 'updates'
  | 'about';

const ToggleRow: React.FC<{
  title: string;
  subtitle?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  badge?: string;
}> = ({ title, subtitle, checked, onChange, badge }) => (
  <div className="rounded-2xl bg-[#171717] border border-white/10 p-4 flex items-center justify-between gap-4">
    <div className="min-w-0">
      <div className="text-[13.5px] font-medium text-white flex items-center gap-2 flex-wrap">
        <span>{title}</span>
        {badge && (
          <span
            className="text-[9.5px] px-1.5 py-0.5 rounded-full font-semibold"
            style={{ backgroundColor: 'var(--nuvio-accent-soft)', color: 'var(--nuvio-accent)' }}
          >
            {badge}
          </span>
        )}
      </div>
      {subtitle && <p className="text-[11.5px] text-[#A3A3A8] mt-0.5">{subtitle}</p>}
    </div>
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full p-0.5 transition flex items-center shrink-0 cursor-pointer ${
        checked ? 'justify-end' : 'justify-start'
      }`}
      style={{ backgroundColor: checked ? 'var(--nuvio-accent)' : '#323236' }}
      aria-pressed={checked}
    >
      <span className="w-5 h-5 rounded-full bg-white shadow" />
    </button>
  </div>
);

export const SettingsView: React.FC<SettingsViewProps> = React.memo(({
  activeProfile,
  cloudUser,
  authReady,
  cloudSyncing,
  lastSyncedAt,
  settings,
  addons,
  allKnownMeta,
  library,
  watchedIds,
  watchStats,
  downloadsCount,
  partyCode,
  onSelectGenre,
  onSignInCloud,
  onSignOutCloud,
  onUpdatePlayerSettings,
  onUpdateIntegrations,
  onSyncTrackerEntries,
  onAddAddon,
  onToggleAddon,
  onRemoveAddon,
  onRefreshAddon,
  onOpenProfileSwitcher,
  onOpenDownloads,
  onOpenParty,
  initialPanel,
  currentPanel,
  onPanelChange,
  updater,
}) => {
  const [internalPanel, setInternalPanel] = useState<SettingsPanel>(currentPanel ?? initialPanel ?? 'root');
  const panel = currentPanel ?? internalPanel;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevPanelRef = useRef<SettingsPanel>(panel);
  const rootScrollRef = useRef<number>(0);

  const isVisible = () => {
    const el = containerRef.current;
    return Boolean(el && el.offsetParent !== null);
  };

  const scrollToY = (y: number) => {
    window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    if (document.documentElement) document.documentElement.scrollTop = y;
    if (document.body) document.body.scrollTop = y;
  };

  React.useEffect(() => {
    if (initialPanel) {
      setInternalPanel(initialPanel);
      onPanelChange?.(initialPanel);
    }
  }, [initialPanel, onPanelChange]);

  React.useEffect(() => {
    if (currentPanel) {
      setInternalPanel(currentPanel);
    }
  }, [currentPanel]);

  useLayoutEffect(() => {
    const prev = prevPanelRef.current;
    if (prev === panel) return;
    prevPanelRef.current = panel;
    if (!isVisible()) return;

    const targetY = panel === 'root' ? rootScrollRef.current : 0;
    scrollToY(targetY);
    const rafId = window.requestAnimationFrame(() => {
      if (isVisible()) {
        scrollToY(targetY);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [panel]);

  const setPanel = (next: SettingsPanel) => {
    if (panel === 'root' && next !== 'root' && isVisible()) {
      rootScrollRef.current = window.scrollY || document.documentElement?.scrollTop || 0;
    }
    setInternalPanel(next);
    onPanelChange?.(next);
    if (next !== 'root' && isVisible()) {
      scrollToY(0);
    }
  };
  const [addonUrl, setAddonUrl] = useState('');
  const [addonFeedback, setAddonFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [installingAddon, setInstallingAddon] = useState(false);

  const handleInstallAddon = async (urlToInstall: string) => {
    if (!urlToInstall.trim()) return;
    setInstallingAddon(true);
    setAddonFeedback(null);
    const result = await onAddAddon(urlToInstall.trim());
    setAddonFeedback(result);
    if (result.ok) setAddonUrl('');
    setInstallingAddon(false);
  };

  const connectedTrackers = [
    settings.integrations.malConnected ? 'MAL' : null,
    settings.integrations.anilistConnected ? 'AniList' : null,
    settings.integrations.kitsuConnected ? 'Kitsu' : null,
  ].filter(Boolean) as string[];

  const renderHeader = (title: string, subtitle?: string) => (
    <div className="flex items-center gap-3 mb-6">
      <button
        type="button"
        onClick={() => setPanel('root')}
        className="w-9 h-9 rounded-full bg-[#171717] border border-white/10 text-white flex items-center justify-center hover:border-white/25 transition cursor-pointer shrink-0"
        aria-label="Voltar"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <div>
        <h1 className="font-display text-[22px] sm:text-[26px] font-bold text-white tracking-tight">
          {title}
        </h1>
        {subtitle && <p className="text-[12px] text-[#A3A3A8]">{subtitle}</p>}
      </div>
    </div>
  );

  return (
    <div
      ref={containerRef}
      className="min-h-screen pt-[calc(4.75rem+var(--safe-top))] pb-[calc(8rem+var(--safe-bottom))] md:pb-16 px-4 sm:px-6 lg:px-10 max-w-3xl mx-auto"
    >
      <div key={panel} className="animix-tab-panel">
      {panel === 'root' && (
        <>
          <h1 className="font-display text-[26px] sm:text-[34px] font-bold tracking-tight text-white mb-5">
            Perfil
          </h1>

          {/* Card unificado: Conta na nuvem + Perfil ativo + Estatísticas reais */}
          <ProfileStatsPanel
            activeProfile={activeProfile}
            cloudUser={cloudUser}
            authReady={authReady}
            cloudSyncing={cloudSyncing}
            lastSyncedAt={lastSyncedAt}
            library={library}
            watchedIds={watchedIds}
            allKnownMeta={allKnownMeta}
            watchStats={watchStats}
            onSignInCloud={onSignInCloud}
            onSignOutCloud={onSignOutCloud}
            onOpenProfileSwitcher={onOpenProfileSwitcher}
            onSelectGenre={onSelectGenre}
          />

          {/* Lista de seções */}
          <div className="space-y-2.5">
            {[
              {
                title: 'Assistir juntos (Watch Party)',
                sub: !cloudUser
                  ? 'Exclusivo para contas logadas · Entre com Google'
                  : partyCode
                    ? `Sala ativa · ${partyCode}`
                    : 'Criar ou entrar em uma sala sincronizada',
                icon: Users,
                action: onOpenParty,
              },
              {
                title: 'Addons de anime e streaming',
                sub: `${addons.filter((a) => a.enabled).length} ativos · FenixFlix, FrostStream, M3U Mux e mais`,
                icon: Puzzle,
                action: () => setPanel('addons'),
              },
              {
                title: 'Player e legendas',
                sub: 'Velocidade padrão, pular abertura e estilo das legendas ASS/SRT',
                icon: Play,
                action: () => setPanel('player'),
              },
              {
                title: 'Rastreamento',
                sub:
                  connectedTrackers.length > 0
                    ? `Conectado · ${connectedTrackers.join(', ')}`
                    : 'Conecte MyAnimeList, AniList e Kitsu',
                icon: RefreshCw,
                action: () => setPanel('sync'),
              },
              {
                title: 'Downloads offline',
                sub: `${downloadsCount} arquivos salvos neste dispositivo`,
                icon: Download,
                action: onOpenDownloads,
              },
              {
                title: 'Atualizações e App Android (APK)',
                sub: updater.hasAnyUpdate
                  ? `Nova atualização disponível · v${updater.remoteInfo?.remoteVersion ?? APP_RELEASE.version}`
                  : `Versão ${APP_RELEASE.version} (Build ${APP_RELEASE.versionCode}) · Instalar e verificar`,
                icon: Smartphone,
                action: () => setPanel('updates'),
              },
              {
                title: 'Sobre o Animix',
                sub: `Versão ${APP_RELEASE.version} · Legalidade, código-fonte e créditos`,
                icon: Info,
                action: () => setPanel('about'),
              },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.title}
                  type="button"
                  onClick={row.action}
                  className="w-full nv-card rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/8 flex items-center justify-center text-white/85 shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-white truncate">
                        {row.title}
                      </div>
                      <div className="text-[11.5px] text-[#A3A3A8] truncate mt-0.5">
                        {row.sub}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#6E6E73] shrink-0" />
                </button>
              );
            })}
          </div>
        </>
      )}

      {panel === 'addons' && (
        <div className="space-y-5">
          {renderHeader('Addons de anime', 'Compatível com Anime Kitsu e manifests Stremio v3')}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleInstallAddon(addonUrl);
            }}
            className="rounded-2xl bg-[#171717] border border-white/10 p-4 space-y-3"
          >
            <div className="text-[13px] font-semibold text-white">Instalar addon via URL</div>
            <div className="flex gap-2">
              <input
                type="url"
                value={addonUrl}
                onChange={(e) => setAddonUrl(e.target.value)}
                placeholder="https://exemplo.com/manifest.json"
                className="flex-1 h-10 px-3.5 rounded-xl bg-black/50 border border-white/12 text-[13px] text-white outline-none min-w-0 focus:border-[var(--nuvio-accent)]"
              />
              <button
                type="submit"
                disabled={installingAddon}
                className="px-4 h-10 rounded-xl text-[12.5px] font-semibold text-white cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                {installingAddon ? 'Validando...' : 'Instalar'}
              </button>
            </div>
            {addonFeedback && (
              <p
                className={`text-[12px] ${
                  addonFeedback.ok ? 'text-[#22c55e]' : 'text-[#FF4D5A]'
                }`}
              >
                {addonFeedback.message}
              </p>
            )}
          </form>

          <div className="space-y-2.5">
            {addons.map((addon) => (
              <div
                key={addon.id}
                className="rounded-2xl bg-[#171717] border border-white/10 p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-white truncate">
                    {addon.manifest.name}{' '}
                    <span className="text-[11px] font-normal text-[#6E6E73]">
                      v{addon.manifest.version}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#A3A3A8] line-clamp-1 mt-0.5">
                    {addon.manifest.description ?? addon.url}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRefreshAddon(addon.id)}
                    className="w-8 h-8 rounded-full bg-white/8 text-white/80 flex items-center justify-center hover:text-white cursor-pointer"
                    title="Atualizar manifest"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  {addon.cannotDisable ? (
                    <span
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold text-white/95 select-none inline-flex items-center gap-1 shrink-0 shadow-sm"
                      style={{ backgroundColor: 'var(--nuvio-accent)' }}
                      title="Addon padrão permanente (sem opção de desativar)"
                    >
                      <Lock className="w-3 h-3" />
                      Fixado
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggleAddon(addon.id)}
                      className="px-3 py-1 rounded-full text-[11px] font-medium cursor-pointer"
                      style={
                        addon.enabled
                          ? { backgroundColor: 'var(--nuvio-accent-soft)', color: 'var(--nuvio-accent)' }
                          : { backgroundColor: '#202020', color: '#A3A3A8' }
                      }
                    >
                      {addon.enabled ? 'Ativo' : 'Pausado'}
                    </button>
                  )}
                  {!addon.isBuiltIn && !addon.cannotDisable && (
                    <button
                      type="button"
                      onClick={() => onRemoveAddon(addon.id)}
                      className="w-8 h-8 rounded-full bg-white/8 text-[#FF4D5A] flex items-center justify-center hover:bg-white/12 cursor-pointer"
                      title="Remover"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 space-y-2.5">
            <div className="text-[13px] font-semibold text-white">Sugestões da comunidade</div>
            {SUGGESTED_ADDONS.filter(
              (sug) => !addons.some((a) => a.url === sug.url || a.manifest.name.toLowerCase() === sug.name.toLowerCase()),
            ).map((sug) => (
              <div
                key={sug.url}
                className="flex items-center justify-between gap-3 py-2 border-b border-white/5 last:border-0"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-white">{sug.name}</div>
                  <div className="text-[11px] text-[#A3A3A8] truncate">{sug.description}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleInstallAddon(sug.url)}
                  className="px-3 py-1 rounded-full bg-white/10 text-[11px] text-white hover:bg-white/15 cursor-pointer shrink-0"
                >
                  Adicionar
                </button>
              </div>
            ))}
          </section>
        </div>
      )}

      {panel === 'player' && (
        <div className="space-y-3">
          {renderHeader('Player e legendas', 'Controles, velocidade e aparência das legendas')}

          <ToggleRow
            title='Mostrar “Termina às HH:MM”'
            subtitle="Calcula no player o horário real de término considerando a velocidade atual"
            checked={settings.player.endsAtEnabled}
            onChange={(next) => onUpdatePlayerSettings({ endsAtEnabled: next })}
          />
          <ToggleRow
            title="Reproduzir próximo episódio automaticamente"
            checked={settings.player.autoPlayNextEpisode}
            onChange={(next) => onUpdatePlayerSettings({ autoPlayNextEpisode: next })}
          />
          <ToggleRow
            title="Pular abertura automaticamente"
            checked={settings.player.autoSkipIntro}
            onChange={(next) => onUpdatePlayerSettings({ autoSkipIntro: next })}
          />
          <ToggleRow
            title="Ativar legendas em Português automaticamente"
            subtitle="Mantém desligada por padrão quando desmarcado"
            checked={Boolean(settings.player.autoEnableSubtitles)}
            onChange={(next) => onUpdatePlayerSettings({ autoEnableSubtitles: next })}
          />
          <ToggleRow
            title="Ocultar opção Transmitir no player"
            subtitle="Remove o botão de transmissão da barra superior do player"
            checked={Boolean(settings.player.hideCastButton)}
            onChange={(next) => onUpdatePlayerSettings({ hideCastButton: next })}
          />
          <ToggleRow
            title="Ocultar opção Sala no player"
            subtitle="Remove o botão de assistir em grupo da barra superior do player"
            checked={Boolean(settings.player.hidePartyButton)}
            onChange={(next) => onUpdatePlayerSettings({ hidePartyButton: next })}
          />

          <div className="rounded-2xl bg-[#171717] border border-white/10 p-4 space-y-4 mt-2">
            <div className="text-[13.5px] font-semibold text-white">Prévia da legenda</div>
            <div className="rounded-xl bg-black/80 h-24 flex items-center justify-center px-4 border border-white/8">
              <span
                className="px-3 py-1 rounded-lg"
                style={{
                  fontSize: `${settings.player.subtitles.fontSize}px`,
                  color: settings.player.subtitles.color,
                  backgroundColor: `rgba(0,0,0,${settings.player.subtitles.backgroundOpacity})`,
                  fontWeight: settings.player.subtitles.bold ? 700 : 500,
                }}
              >
                A lua carmesim anuncia o início do arco final.
              </span>
            </div>

            <div>
              <div className="flex justify-between text-[12px] text-[#A3A3A8] mb-1.5">
                <span>Tamanho</span>
                <span>{settings.player.subtitles.fontSize}px</span>
              </div>
              <input
                type="range"
                min={14}
                max={30}
                value={settings.player.subtitles.fontSize}
                onChange={(e) =>
                  onUpdatePlayerSettings({
                    subtitles: { ...settings.player.subtitles, fontSize: Number(e.target.value) },
                  })
                }
                className="nuvio-slider w-full"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12.5px] text-white">Negrito</span>
              <button
                type="button"
                onClick={() =>
                  onUpdatePlayerSettings({
                    subtitles: { ...settings.player.subtitles, bold: !settings.player.subtitles.bold },
                  })
                }
                className="px-3 py-1 rounded-full text-[11.5px] cursor-pointer"
                style={
                  settings.player.subtitles.bold
                    ? { backgroundColor: 'var(--nuvio-accent)', color: '#fff' }
                    : { backgroundColor: '#202020', color: '#A3A3A8' }
                }
              >
                {settings.player.subtitles.bold ? 'Ativo' : 'Desligado'}
              </button>
            </div>
          </div>

          <CacheSettingsSection
            interval={settings.player.autoClearCacheInterval ?? 'off'}
            lastClearedAt={settings.player.lastCacheClearedAt}
            onChangeInterval={(next) =>
              onUpdatePlayerSettings({ autoClearCacheInterval: next })
            }
            onCleared={(ts) => onUpdatePlayerSettings({ lastCacheClearedAt: ts })}
          />
        </div>
      )}

      {panel === 'sync' && (
        <div className="space-y-4">
          {renderHeader('Rastreamento', 'Conecte MyAnimeList, AniList e Kitsu')}
          <TrackingView
            integrations={settings.integrations}
            onUpdateIntegrations={onUpdateIntegrations}
            onSyncTrackerEntries={onSyncTrackerEntries}
          />
        </div>
      )}

      {panel === 'updates' && (
        <div className="space-y-4">
          {renderHeader(
            'Atualizações e APK',
            `Animix v${APP_RELEASE.version} · Canal de releases e instalação Android`,
          )}
          <UpdateCenterView
            isNativeAndroid={updater.isNativeAndroid}
            webUpdateReady={updater.webUpdateReady}
            checking={updater.checking}
            applyingWebUpdate={updater.applyingWebUpdate}
            remoteInfo={updater.remoteInfo}
            installState={updater.installState}
            onCheckForUpdates={updater.checkForUpdates}
            onApplyWebUpdate={updater.applyWebUpdate}
            onInstallApk={updater.installApkUpdate}
          />
        </div>
      )}

      {panel === 'about' && (
        <div className="space-y-4">
          {renderHeader('Sobre o Animix', 'Informações, legalidade, código-fonte e créditos')}
          <AboutView />
        </div>
      )}
      </div>
    </div>
  );
});

interface CacheSettingsSectionProps {
  interval: AutoClearCacheInterval;
  lastClearedAt?: number;
  onChangeInterval: (next: AutoClearCacheInterval) => void;
  onCleared: (ts: number) => void;
}

const CACHE_INTERVAL_OPTIONS: Array<{ id: AutoClearCacheInterval; label: string }> = [
  { id: 'off', label: 'Desativado' },
  { id: 'on_launch', label: 'Ao abrir o app' },
  { id: 'daily', label: 'Diariamente' },
  { id: 'weekly', label: 'Semanalmente' },
];

const CacheSettingsSection: React.FC<CacheSettingsSectionProps> = ({
  interval,
  lastClearedAt,
  onChangeInterval,
  onCleared,
}) => {
  const [sizeBytes, setSizeBytes] = useState<number>(0);
  const [clearing, setClearing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const refreshSize = async () => {
    try {
      const info = await getTotalAppCacheSizeBytes();
      setSizeBytes(info.bytes);
    } catch {
      setSizeBytes(0);
    }
  };

  useEffect(() => {
    void refreshSize();
  }, []);

  const handleClear = async () => {
    if (clearing) return;
    setClearing(true);
    setFeedback(null);
    try {
      const res = await clearAllAppCaches();
      const now = Date.now();
      onCleared(now);
      await refreshSize();
      setFeedback(
        `Cache limpo (${formatCacheSize(res.freedBytes)} liberados). Seus dados e downloads foram mantidos.`,
      );
    } catch {
      setFeedback('Não foi possível limpar o cache agora.');
    } finally {
      setClearing(false);
    }
  };

  const formattedLast = lastClearedAt
    ? new Date(lastClearedAt).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Nunca';

  return (
    <div className="rounded-2xl bg-[#171717] border border-white/10 p-4 space-y-4 mt-2">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-white/8 text-white/90 flex items-center justify-center shrink-0">
            <HardDrive className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-white">Armazenamento e cache</div>
            <div className="text-[11.5px] text-[#A3A3A8] tabular-nums">
              Cache atual: <span className="text-white/90 font-medium">{formatCacheSize(sizeBytes)}</span> · Última limpeza: {formattedLast}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={clearing}
          onClick={() => void handleClear()}
          className="h-9 px-3.5 rounded-xl bg-[var(--nuvio-accent)] text-white text-[12px] font-semibold hover:brightness-110 active:scale-95 transition cursor-pointer shrink-0 disabled:opacity-60 inline-flex items-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{clearing ? 'Limpando...' : 'Limpar agora'}</span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl bg-[#22c55e]/12 border border-[#22c55e]/30 px-3 py-2 text-[11.5px] text-[#86efac]">
          {feedback}
        </div>
      )}

      <div className="space-y-2">
        <div className="text-[12px] text-[#A3A3A8]">Limpeza automática</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {CACHE_INTERVAL_OPTIONS.map((opt) => {
            const active = interval === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeInterval(opt.id)}
                className={`h-9 px-2.5 rounded-xl text-[12px] font-medium border transition cursor-pointer ${
                  active
                    ? 'bg-white text-[#090909] border-white font-semibold'
                    : 'bg-[#202020] text-[#A3A3A8] border-white/8 hover:text-white hover:border-white/20'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-[#6E6E73] leading-relaxed">
          Remove apenas caches temporários de catálogos, fontes e traduções. Suas listas, perfis, histórico e episódios baixados permanecem intactos.
        </p>
      </div>
    </div>
  );
};
