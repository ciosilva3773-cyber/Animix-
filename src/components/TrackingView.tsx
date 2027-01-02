import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { IntegrationState, SyncSourceId, SyncedTrackerEntry } from '../types/nuvio';
import { AnimixLoader } from './AnimixLoader';
import {
  buildStandaloneNativeStatuses,
  completeNativeOAuthCallback,
  connectKitsuDirect,
  createDefaultTrackerStatuses,
  parseJsonResponseSafe,
  parseNativeOAuthCallbackUrl,
  resolveTrackerApiBase,
  startNativeMobileOAuth,
  syncAniListDirect,
  syncKitsuDirect,
  syncMalDirect,
  writeNativeSession,
  type ProviderId,
  type TrackerStatusMap,
} from '../services/trackerClient';
import {
  consumePendingOAuthCallback,
  onNativeOAuthCallback,
} from '../utils/nativeBridge';

interface TrackingViewProps {
  integrations: IntegrationState;
  onUpdateIntegrations: (patch: Partial<IntegrationState>) => void;
  onSyncTrackerEntries?: (
    provider: ProviderId,
    entries: SyncedTrackerEntry[],
  ) => Promise<{ importedCount: number; pushedCount: number }>;
}

const SOURCE_OPTIONS: Array<{ id: SyncSourceId; libLabel: string; progLabel: string }> = [
  { id: 'animix', libLabel: 'Biblioteca do Animix', progLabel: 'Animix Sync' },
  { id: 'mal', libLabel: 'MAL', progLabel: 'MAL' },
  { id: 'anilist', libLabel: 'AniList', progLabel: 'AniList' },
  { id: 'kitsu', libLabel: 'Kitsu', progLabel: 'Kitsu' },
];

const PROVIDER_LABEL: Record<ProviderId, string> = {
  mal: 'MyAnimeList',
  anilist: 'AniList',
  kitsu: 'Kitsu',
};

function sanitizeSource(value?: string): SyncSourceId {
  if (value === 'mal' || value === 'anilist' || value === 'kitsu' || value === 'animix') {
    return value;
  }
  return 'animix';
}

export const TrackingView: React.FC<TrackingViewProps> = ({
  integrations,
  onUpdateIntegrations,
  onSyncTrackerEntries,
}) => {
  const configuredApiBase = (import.meta.env.VITE_API_BASE_URL || '').trim();
  const initialResolution = resolveTrackerApiBase(configuredApiBase);
  const apiBase = initialResolution.apiBase;

  const [backendAvailable, setBackendAvailable] = useState(initialResolution.hasBackend);
  const [statuses, setStatuses] = useState<TrackerStatusMap>(() =>
    initialResolution.hasBackend
      ? createDefaultTrackerStatuses()
      : buildStandaloneNativeStatuses(),
  );
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [expanded, setExpanded] = useState<Record<ProviderId, boolean>>({
    mal: true,
    anilist: true,
    kitsu: true,
  });
  const [busyProvider, setBusyProvider] = useState<ProviderId | null>(null);
  const [notice, setNotice] = useState<{
    provider: ProviderId;
    kind: 'info' | 'error' | 'success';
    text: string;
    redirectUri?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [openSourcePicker, setOpenSourcePicker] = useState<'library' | 'progress' | null>(null);

  // Formulário de login Kitsu (enviado ao backend na Web ou direto ao Kitsu no APK offline; senha nunca é salva)
  const [kitsuFormOpen, setKitsuFormOpen] = useState(false);
  const [kitsuUsername, setKitsuUsername] = useState('');
  const [kitsuPassword, setKitsuPassword] = useState('');

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const expectedOAuthOrigin = (() => {
    if (!apiBase) return typeof window !== 'undefined' ? window.location.origin : '';
    try {
      return new URL(apiBase).origin;
    } catch {
      return typeof window !== 'undefined' ? window.location.origin : '';
    }
  })();

  const stopPopupPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const syncIntoStore = useCallback(
    (data: TrackerStatusMap) => {
      onUpdateIntegrations({
        malConnected: data.mal.connected,
        malUsername: data.mal.username || undefined,
        anilistConnected: data.anilist.connected,
        anilistUsername: data.anilist.username || undefined,
        kitsuConnected: data.kitsu.connected,
        kitsuUsername: data.kitsu.username || undefined,
      });
    },
    [onUpdateIntegrations],
  );

  const fetchStatuses = useCallback(async () => {
    const resolved = resolveTrackerApiBase(configuredApiBase);
    if (!resolved.hasBackend) {
      setBackendAvailable(false);
      const nativeStatuses = buildStandaloneNativeStatuses();
      setStatuses(nativeStatuses);
      syncIntoStore(nativeStatuses);
      setLoadingStatus(false);
      return;
    }

    try {
      const resp = await fetch(`${resolved.apiBase}/api/trackers/status`, {
        credentials: 'include',
      });
      const serverData = await parseJsonResponseSafe<TrackerStatusMap>(resp);
      if (!serverData) {
        setBackendAvailable(false);
        const nativeStatuses = buildStandaloneNativeStatuses();
        setStatuses(nativeStatuses);
        syncIntoStore(nativeStatuses);
        return;
      }
      if (!resp.ok) throw new Error('status_failed');
      setBackendAvailable(true);
      setStatuses(serverData);
      syncIntoStore(serverData);
    } catch {
      const fallbackStatuses = backendAvailable
        ? createDefaultTrackerStatuses()
        : buildStandaloneNativeStatuses();
      setStatuses(fallbackStatuses);
      syncIntoStore(fallbackStatuses);
    } finally {
      setLoadingStatus(false);
    }
  }, [backendAvailable, configuredApiBase, syncIntoStore]);

  useEffect(() => {
    void fetchStatuses();
    return () => {
      stopPopupPolling();
    };
  }, [fetchStatuses, stopPopupPolling]);

  const activateDefaultSourcesForProvider = useCallback(
    (provider: ProviderId) => {
      const patch: Partial<IntegrationState> = {};
      if (sanitizeSource(integrations.librarySource) === 'animix') {
        patch.librarySource = provider;
      }
      if (sanitizeSource(integrations.progressSource) === 'animix') {
        patch.progressSource = provider;
      }
      if (Object.keys(patch).length > 0) {
        onUpdateIntegrations(patch);
      }
    },
    [integrations.librarySource, integrations.progressSource, onUpdateIntegrations],
  );

  const formatSyncSuccessText = (
    provider: ProviderId,
    importedCount: number,
    pushedCount: number,
  ): string => {
    if (importedCount > 0 && pushedCount > 0) {
      return `Sincronizado! ${importedCount} da conta e ${pushedCount} enviados do Animix.`;
    }
    if (pushedCount > 0) {
      return `Sincronizado! ${pushedCount} animes enviados para ${PROVIDER_LABEL[provider]}.`;
    }
    if (importedCount > 0) {
      return `Sincronizado! ${importedCount} animes atualizados na Minha lista.`;
    }
    return 'Sincronizado! Tudo já estava atualizado.';
  };

  const handleSyncNow = useCallback(
    async (provider: ProviderId, opts?: { forceNative?: boolean }) => {
      setBusyProvider(provider);
      setNotice(null);
      activateDefaultSourcesForProvider(provider);
      const useNative = opts?.forceNative || !backendAvailable;
      try {
        if (useNative) {
          const syncResult =
            provider === 'kitsu'
              ? await syncKitsuDirect()
              : provider === 'mal'
                ? await syncMalDirect()
                : await syncAniListDirect();
          const summary = onSyncTrackerEntries
            ? await onSyncTrackerEntries(provider, syncResult.entries)
            : { importedCount: syncResult.entries.length, pushedCount: 0 };
          const nativeStatuses = buildStandaloneNativeStatuses();
          setStatuses(nativeStatuses);
          syncIntoStore(nativeStatuses);
          setNotice({
            provider,
            kind: 'success',
            text: formatSyncSuccessText(provider, summary.importedCount, summary.pushedCount),
          });
          return;
        }

        const resp = await fetch(`${apiBase}/api/trackers/${provider}/sync`, {
          method: 'POST',
          credentials: 'include',
        });
        const data = await parseJsonResponseSafe<{
          ok?: boolean;
          entries?: SyncedTrackerEntry[];
          error?: string;
        }>(resp);
        if (!resp.ok || !data?.ok) {
          setNotice({
            provider,
            kind: 'error',
            text: data?.error || 'Não foi possível sincronizar agora.',
          });
          await fetchStatuses();
          return;
        }
        const entries = Array.isArray(data.entries) ? data.entries : [];
        const summary = onSyncTrackerEntries
          ? await onSyncTrackerEntries(provider, entries)
          : { importedCount: entries.length, pushedCount: 0 };
        setNotice({
          provider,
          kind: 'success',
          text: formatSyncSuccessText(provider, summary.importedCount, summary.pushedCount),
        });
      } catch (err) {
        await fetchStatuses();
        setNotice({
          provider,
          kind: 'error',
          text:
            err instanceof Error && err.message
              ? err.message
              : 'Sessão expirada ou sem conexão. Reconecte sua conta se persistir.',
        });
      } finally {
        setBusyProvider(null);
      }
    },
    [
      activateDefaultSourcesForProvider,
      apiBase,
      backendAvailable,
      fetchStatuses,
      onSyncTrackerEntries,
      syncIntoStore,
    ],
  );

  // Escuta mensagem same-origin estrita do popup OAuth (MAL / AniList)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== expectedOAuthOrigin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as { type?: string; provider?: ProviderId; error?: string } | null;
      if (!data?.type || !data.provider) return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        stopPopupPolling();
        popupRef.current = null;
        setBusyProvider(null);
        activateDefaultSourcesForProvider(data.provider);
        setNotice({
          provider: data.provider,
          kind: 'success',
          text: `${PROVIDER_LABEL[data.provider]} conectado! Sincronizando sua biblioteca...`,
        });
        void fetchStatuses().then(() => handleSyncNow(data.provider!));
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        stopPopupPolling();
        popupRef.current = null;
        setBusyProvider(null);
        setNotice({
          provider: data.provider,
          kind: 'error',
          text: data.error || 'Não foi possível concluir a autenticação.',
        });
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPopupPolling();
    };
  }, [activateDefaultSourcesForProvider, expectedOAuthOrigin, fetchStatuses, handleSyncNow, stopPopupPolling]);

  const processedCallbackUrlsRef = useRef<Set<string>>(new Set());

  const processNativeOAuthUrl = useCallback(
    async (callbackUrl: string) => {
      if (processedCallbackUrlsRef.current.has(callbackUrl)) return;
      processedCallbackUrlsRef.current.add(callbackUrl);
      const parsed = parseNativeOAuthCallbackUrl(callbackUrl);
      if (!parsed) return;
      setBusyProvider(parsed.provider);
      setNotice(null);
      try {
        const result = await completeNativeOAuthCallback(callbackUrl);
        const nativeStatuses = buildStandaloneNativeStatuses();
        setStatuses(nativeStatuses);
        syncIntoStore(nativeStatuses);
        setNotice({
          provider: result.provider,
          kind: 'success',
          text: `${PROVIDER_LABEL[result.provider]} conectado (${result.session.username})! Sincronizando...`,
        });
        await handleSyncNow(result.provider, { forceNative: true });
      } catch (err) {
        setNotice({
          provider: parsed.provider,
          kind: 'error',
          text:
            err instanceof Error && err.message
              ? err.message
              : 'Não foi possível concluir a autenticação.',
        });
      } finally {
        setBusyProvider(null);
      }
    },
    [handleSyncNow, syncIntoStore],
  );

  // Escuta retorno via deep link (animix://auth/callback/...) no APK Android
  useEffect(() => {
    const pendingUrl = consumePendingOAuthCallback();
    if (pendingUrl) {
      void processNativeOAuthUrl(pendingUrl);
    }
    const unsub = onNativeOAuthCallback((url) => {
      void processNativeOAuthUrl(url);
    });
    return unsub;
  }, [processNativeOAuthUrl]);

  const startStandaloneOAuth = (provider: 'mal' | 'anilist') => {
    setBusyProvider(provider);
    setNotice(null);
    const res = startNativeMobileOAuth(provider);
    if (!res.started) {
      setBusyProvider(null);
      setNotice({
        provider,
        kind: 'info',
        text: res.error || `Configure o cliente Android de ${PROVIDER_LABEL[provider]}.`,
        redirectUri: res.redirectUri,
      });
      return;
    }
    // Se o usuário voltar ao app sem concluir no navegador, libera o botão
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        window.setTimeout(() => {
          setBusyProvider((cur) => (cur === provider ? null : cur));
        }, 1200);
        document.removeEventListener('visibilitychange', onResume);
      }
    };
    document.addEventListener('visibilitychange', onResume);
  };

  const handleConnectOAuth = async (provider: 'mal' | 'anilist') => {
    if (!backendAvailable) {
      startStandaloneOAuth(provider);
      return;
    }

    setBusyProvider(provider);
    setNotice(null);

    try {
      const resp = await fetch(`${apiBase}/api/auth/url/${provider}`, {
        credentials: 'include',
      });
      const data = await parseJsonResponseSafe<{
        url?: string;
        code?: string;
        error?: string;
        redirectUri?: string;
        requiredEnv?: string[];
      }>(resp);

      if (!data) {
        setBusyProvider(null);
        setBackendAvailable(false);
        startStandaloneOAuth(provider);
        return;
      }

      if (!resp.ok || !data.url) {
        setBusyProvider(null);
        const originBase = apiBase || window.location.origin;
        const fallbackUri = `${originBase}/auth/callback/${provider}`;
        setNotice({
          provider,
          kind: 'info',
          text:
            data.error ||
            `Configure as credenciais de ${PROVIDER_LABEL[provider]} nos Secrets do ambiente para ativar o login OAuth.`,
          redirectUri: data.redirectUri || fallbackUri,
        });
        return;
      }

      const authWin = window.open(
        data.url,
        `animix_oauth_${provider}`,
        'width=600,height=700',
      );
      if (!authWin) {
        setBusyProvider(null);
        setNotice({
          provider,
          kind: 'error',
          text: 'Popups estão bloqueados neste navegador. Permita popups para conectar sua conta.',
        });
        return;
      }

      popupRef.current = authWin;
      stopPopupPolling();
      pollRef.current = window.setInterval(() => {
        if (!authWin.closed) return;
        stopPopupPolling();
        popupRef.current = null;
        setBusyProvider(null);
        void fetchStatuses();
      }, 500);
    } catch {
      setBusyProvider(null);
      setNotice({
        provider,
        kind: 'error',
        text: `Não foi possível contactar o servidor de autenticação do ${PROVIDER_LABEL[provider]}.`,
      });
    }
  };

  const handleConnectKitsu = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = kitsuUsername.trim();
    if (!user || !kitsuPassword) {
      setNotice({
        provider: 'kitsu',
        kind: 'info',
        text: 'Informe seu e-mail ou usuário e a senha da sua conta Kitsu.',
      });
      return;
    }

    setBusyProvider('kitsu');
    setNotice(null);
    try {
      if (backendAvailable) {
        const resp = await fetch(`${apiBase}/api/trackers/kitsu/connect`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: user, password: kitsuPassword }),
        });
        const data = await parseJsonResponseSafe<{
          connected?: boolean;
          username?: string;
          error?: string;
        }>(resp);

        if (data) {
          if (!resp.ok || !data.connected) {
            setNotice({
              provider: 'kitsu',
              kind: 'error',
              text: data.error || 'Usuário ou senha do Kitsu inválidos.',
            });
            return;
          }
          setKitsuPassword('');
          setKitsuFormOpen(false);
          setNotice({
            provider: 'kitsu',
            kind: 'success',
            text: `Kitsu conectado (${data.username || user})! Sincronizando...`,
          });
          await fetchStatuses();
          await handleSyncNow('kitsu');
          return;
        }
        setBackendAvailable(false);
      }

      const session = await connectKitsuDirect(user, kitsuPassword);
      setKitsuPassword('');
      setKitsuFormOpen(false);
      const nativeStatuses = buildStandaloneNativeStatuses();
      setStatuses(nativeStatuses);
      syncIntoStore(nativeStatuses);
      setNotice({
        provider: 'kitsu',
        kind: 'success',
        text: `Kitsu conectado (${session.username})! Sincronizando...`,
      });
      await handleSyncNow('kitsu', { forceNative: true });
    } catch (err) {
      setNotice({
        provider: 'kitsu',
        kind: 'error',
        text:
          err instanceof Error && err.message
            ? err.message
            : 'Não foi possível conectar ao Kitsu agora.',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDisconnect = async (provider: ProviderId) => {
    setBusyProvider(provider);
    setNotice(null);
    try {
      writeNativeSession(provider, null);
      if (provider === 'kitsu') {
        setKitsuPassword('');
      }
      if (backendAvailable) {
        await fetch(`${apiBase}/api/trackers/${provider}/disconnect`, {
          method: 'POST',
          credentials: 'include',
        });
      }
      const sourceReset: Partial<IntegrationState> = {};
      if (integrations.librarySource === provider) sourceReset.librarySource = 'animix';
      if (integrations.progressSource === provider) sourceReset.progressSource = 'animix';
      if (Object.keys(sourceReset).length > 0) {
        onUpdateIntegrations(sourceReset);
      }
      await fetchStatuses();
      setNotice({ provider, kind: 'info', text: 'Conta desconectada.' });
    } catch {
      setNotice({ provider, kind: 'error', text: 'Não foi possível desconectar agora.' });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleCopyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const librarySource: SyncSourceId = sanitizeSource(integrations.librarySource);
  const progressSource: SyncSourceId = sanitizeSource(integrations.progressSource);

  const isSourceAvailable = (id: SyncSourceId) => {
    if (id === 'animix') return true;
    return statuses[id].connected;
  };

  const effectiveLibLabel = isSourceAvailable(librarySource)
    ? SOURCE_OPTIONS.find((o) => o.id === librarySource)?.libLabel ?? 'Biblioteca do Animix'
    : 'Biblioteca do Animix';
  const effectiveProgLabel = isSourceAvailable(progressSource)
    ? SOURCE_OPTIONS.find((o) => o.id === progressSource)?.progLabel ?? 'Animix Sync'
    : 'Animix Sync';

  const renderNotice = (provider: ProviderId) => {
    if (!notice || notice.provider !== provider) return null;
    return (
      <div
        className={`mt-3 rounded-xl px-3.5 py-2.5 text-[12px] leading-relaxed border animate-nuvio-fade ${
          notice.kind === 'success'
            ? 'bg-[#22c55e]/15 border-[#22c55e]/35 text-[#86efac]'
            : notice.kind === 'error'
              ? 'bg-[#E52338]/15 border-[#E52338]/35 text-[#fca5a5]'
              : 'bg-black/35 border-white/15 text-white/90'
        }`}
      >
        <p>{notice.text}</p>
        {notice.redirectUri && (
          <div className="mt-2 flex items-center gap-2 bg-black/45 rounded-lg px-2.5 py-1.5 border border-white/10">
            <span className="text-[10.5px] font-mono-num text-white/85 truncate flex-1">
              {notice.redirectUri}
            </span>
            <button
              type="button"
              onClick={() => handleCopyText(`uri-${provider}`, notice.redirectUri!)}
              className="text-white/80 hover:text-white shrink-0 cursor-pointer"
              title="Copiar URL de callback"
            >
              {copiedKey === `uri-${provider}` ? (
                <Check className="w-3.5 h-3.5 text-[#22c55e]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderConnectedActions = (provider: ProviderId) => {
    const busy = busyProvider === provider;
    return (
      <div className="flex items-center gap-2 mt-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSyncNow(provider)}
          className="flex-1 h-11 rounded-2xl bg-white text-[#090909] text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition hover:opacity-92 disabled:opacity-60"
        >
          {busy ? <AnimixLoader variant="inline" /> : <RefreshCw className="w-4 h-4" />}
          Sincronizar agora
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDisconnect(provider)}
          className="h-11 px-4 rounded-2xl bg-black/35 hover:bg-black/50 border border-white/20 text-[12.5px] font-medium text-white cursor-pointer transition disabled:opacity-60"
        >
          Desconectar
        </button>
      </div>
    );
  };

  const renderOAuthActions = (provider: 'mal' | 'anilist', connectLabel: string) => {
    const st = statuses[provider];
    const busy = busyProvider === provider;

    if (st.connected) return renderConnectedActions(provider);

    return (
      <div className="mt-4">
        <button
          type="button"
          disabled={busy || loadingStatus}
          onClick={() => void handleConnectOAuth(provider)}
          className="w-full h-12 rounded-2xl bg-white text-[#090909] text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition hover:opacity-92 disabled:opacity-65"
        >
          {busy && <AnimixLoader variant="inline" />}
          {connectLabel}
        </button>
      </div>
    );
  };

  const renderStatusText = (provider: ProviderId) => {
    if (loadingStatus) return 'Verificando status...';
    const st = statuses[provider];
    if (st.connected) {
      return st.username ? `Conectado · ${st.username}` : 'Conectado';
    }
    return 'Não conectado';
  };

  return (
    <div className="space-y-4">
      {/* Card MyAnimeList (MAL) */}
      <div
        className="rounded-3xl p-5 border border-white/12 overflow-hidden relative"
        style={{
          background: 'linear-gradient(145deg, #2E51A2 0%, #1E3A7A 55%, #11224D 100%)',
        }}
      >
        <button
          type="button"
          onClick={() => setExpanded((prev) => ({ ...prev, mal: !prev.mal }))}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="px-2.5 h-9 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center font-display font-black text-[15px] tracking-tight text-white shrink-0">
              MAL
            </div>
            <div>
              <div className="font-display text-[20px] font-bold text-white leading-tight">
                MyAnimeList
              </div>
              <div className="text-[12px] text-white/85 inline-flex items-center gap-1.5">
                {statuses.mal.connected && <CheckCircle2 className="w-3.5 h-3.5 text-[#86efac]" />}
                {renderStatusText('mal')}
              </div>
            </div>
          </div>
          {expanded.mal ? (
            <ChevronUp className="w-5 h-5 text-white/80 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-white/80 shrink-0" />
          )}
        </button>

        {expanded.mal && (
          <div className="mt-4">
            <p className="text-[13.5px] text-white/90 leading-relaxed">
              Sincronize sua lista de animes, episódios assistidos, notas pessoais e histórico direto com o MyAnimeList.
            </p>
            {renderOAuthActions('mal', 'Conectar ao MyAnimeList')}
            {renderNotice('mal')}
            <a
              href="https://myanimelist.net/apiconfig"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/90 hover:text-white"
            >
              Acessar o MyAnimeList
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>
        )}
      </div>

      {/* Card AniList */}
      <div
        className="rounded-3xl p-5 border border-[#02A9FF]/25 overflow-hidden relative"
        style={{
          background: 'linear-gradient(145deg, #12263A 0%, #0C1A29 55%, #07101A 100%)',
        }}
      >
        <button
          type="button"
          onClick={() => setExpanded((prev) => ({ ...prev, anilist: !prev.anilist }))}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#02A9FF]/20 border border-[#02A9FF]/40 flex items-center justify-center font-display font-black text-[15px] text-[#4FC3FF] shrink-0">
              AL
            </div>
            <div>
              <div className="font-display text-[20px] font-bold text-white leading-tight">
                AniList
              </div>
              <div className="text-[12px] text-white/80 inline-flex items-center gap-1.5">
                {statuses.anilist.connected && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#86efac]" />
                )}
                {renderStatusText('anilist')}
              </div>
            </div>
          </div>
          {expanded.anilist ? (
            <ChevronUp className="w-5 h-5 text-white/80 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-white/80 shrink-0" />
          )}
        </button>

        {expanded.anilist && (
          <div className="mt-4">
            <p className="text-[13.5px] text-[#D1D5DB] leading-relaxed">
              Conecte sua conta AniList para manter sua biblioteca, progresso por temporada e favoritos sincronizados.
            </p>
            {renderOAuthActions('anilist', 'Conectar ao AniList')}
            {renderNotice('anilist')}
            <a
              href="https://anilist.co/settings/developer"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#7DD3FC] hover:text-white"
            >
              Acessar o AniList
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>
        )}
      </div>

      {/* Card Kitsu */}
      <div
        className="rounded-3xl p-5 border border-white/12 overflow-hidden relative"
        style={{
          background: 'linear-gradient(145deg, #D95738 0%, #A93822 55%, #5C1C12 100%)',
        }}
      >
        <button
          type="button"
          onClick={() => setExpanded((prev) => ({ ...prev, kitsu: !prev.kitsu }))}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center font-display font-black text-[18px] text-white shrink-0">
              K
            </div>
            <div>
              <div className="font-display text-[20px] font-bold text-white leading-tight">
                Kitsu
              </div>
              <div className="text-[12px] text-white/85 inline-flex items-center gap-1.5">
                {statuses.kitsu.connected && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#86efac]" />
                )}
                {renderStatusText('kitsu')}
              </div>
            </div>
          </div>
          {expanded.kitsu ? (
            <ChevronUp className="w-5 h-5 text-white/80 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-white/80 shrink-0" />
          )}
        </button>

        {expanded.kitsu && (
          <div className="mt-4">
            <p className="text-[13.5px] text-white/90 leading-relaxed">
              Sincronize sua biblioteca e o progresso dos episódios com o Kitsu usando sua conta oficial.
            </p>

            {statuses.kitsu.connected ? (
              renderConnectedActions('kitsu')
            ) : !kitsuFormOpen ? (
              <div className="mt-4">
                <button
                  type="button"
                  disabled={loadingStatus}
                  onClick={() => {
                    setNotice(null);
                    setKitsuFormOpen(true);
                  }}
                  className="w-full h-12 rounded-2xl bg-white text-[#090909] text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition hover:opacity-92 disabled:opacity-65"
                >
                  Conectar ao Kitsu
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleConnectKitsu(e)}
                className="mt-4 rounded-2xl bg-black/35 border border-white/15 p-3.5 space-y-2.5 animate-nuvio-fade"
              >
                <input
                  type="text"
                  autoComplete="username"
                  value={kitsuUsername}
                  onChange={(e) => setKitsuUsername(e.target.value)}
                  placeholder="E-mail ou usuário do Kitsu"
                  className="w-full h-10 px-3 rounded-xl bg-black/55 border border-white/15 text-[13px] text-white placeholder-white/45 outline-none focus:border-white/50"
                />
                <input
                  type="password"
                  autoComplete="current-password"
                  value={kitsuPassword}
                  onChange={(e) => setKitsuPassword(e.target.value)}
                  placeholder="Senha do Kitsu"
                  className="w-full h-10 px-3 rounded-xl bg-black/55 border border-white/15 text-[13px] text-white placeholder-white/45 outline-none focus:border-white/50"
                />
                <p className="text-[11px] text-white/75 leading-snug">
                  Sua senha é usada apenas para autenticar no servidor oficial do Kitsu e nunca é salva.
                </p>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={busyProvider === 'kitsu'}
                    className="flex-1 h-10 rounded-xl bg-white text-[#090909] text-[12.5px] font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                  >
                    {busyProvider === 'kitsu' && <AnimixLoader variant="inline" />}
                    Entrar e conectar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setKitsuFormOpen(false);
                      setKitsuPassword('');
                    }}
                    className="h-10 px-3.5 rounded-xl bg-white/12 hover:bg-white/20 text-[12px] text-white cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}

            {renderNotice('kitsu')}
            <a
              href="https://kitsu.app"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/90 hover:text-white"
            >
              Acessar o Kitsu
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>
        )}
      </div>

      {/* Seção Fontes */}
      <div className="pt-2 space-y-2.5">
        <h2 className="text-[13px] font-semibold text-[#A3A3A8] px-1">Fontes</h2>

        <div className="rounded-3xl bg-[#171717] border border-white/10 divide-y divide-white/[0.08] overflow-hidden">
          {/* Fonte da biblioteca */}
          <div className="p-4">
            <button
              type="button"
              onClick={() =>
                setOpenSourcePicker((prev) => (prev === 'library' ? null : 'library'))
              }
              className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-white">Fonte da biblioteca</div>
                <p className="text-[12px] text-[#A3A3A8] mt-0.5 leading-relaxed">
                  Escolha qual biblioteca usar para salvar e visualizar sua coleção.
                </p>
                {librarySource !== 'animix' && !isSourceAvailable(librarySource) && (
                  <p className="text-[11.5px] text-[#D1D1D6]/80 mt-1">
                    {PROVIDER_LABEL[librarySource]} está indisponível. Usando Biblioteca do Animix até que reconecte.
                  </p>
                )}
              </div>
              <span className="text-[12.5px] font-medium text-white shrink-0 whitespace-nowrap">
                {effectiveLibLabel}
              </span>
            </button>

            {openSourcePicker === 'library' && (
              <div className="mt-3 grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/8">
                {SOURCE_OPTIONS.map((opt) => {
                  const selected = librarySource === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onUpdateIntegrations({ librarySource: opt.id });
                        setOpenSourcePicker(null);
                        if (opt.id !== 'animix' && statuses[opt.id].connected) {
                          void handleSyncNow(opt.id);
                        }
                      }}
                      className={`h-9 px-2 rounded-lg text-[11.5px] font-medium cursor-pointer transition truncate ${
                        selected
                          ? 'bg-white text-[#090909] font-semibold'
                          : 'text-[#A3A3A8] hover:text-white'
                      }`}
                    >
                      {opt.id === 'animix' ? 'Animix' : opt.libLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Progresso de reprodução */}
          <div className="p-4">
            <button
              type="button"
              onClick={() =>
                setOpenSourcePicker((prev) => (prev === 'progress' ? null : 'progress'))
              }
              className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-white">Progresso de reprodução</div>
                <p className="text-[12px] text-[#A3A3A8] mt-0.5 leading-relaxed">
                  Escolha qual fonte controla retomar e continuar assistindo.
                </p>
                {progressSource !== 'animix' && !isSourceAvailable(progressSource) && (
                  <p className="text-[11.5px] text-[#D1D1D6]/80 mt-1">
                    {PROVIDER_LABEL[progressSource]} está indisponível. Usando Animix Sync até que reconecte.
                  </p>
                )}
              </div>
              <span className="text-[12.5px] font-medium text-white shrink-0 whitespace-nowrap">
                {effectiveProgLabel}
              </span>
            </button>

            {openSourcePicker === 'progress' && (
              <div className="mt-3 grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/8">
                {SOURCE_OPTIONS.map((opt) => {
                  const selected = progressSource === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onUpdateIntegrations({ progressSource: opt.id });
                        setOpenSourcePicker(null);
                      }}
                      className={`h-9 px-2 rounded-lg text-[11.5px] font-medium cursor-pointer transition truncate ${
                        selected
                          ? 'bg-white text-[#090909] font-semibold'
                          : 'text-[#A3A3A8] hover:text-white'
                      }`}
                    >
                      {opt.id === 'animix' ? 'Animix' : opt.progLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Preferência local: alertas de episódios e atualizações */}
      <div className="rounded-2xl bg-[#171717] border border-white/10 p-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[13.5px] font-medium text-white">
            Alertas de novos episódios
          </div>
          <p className="text-[11.5px] text-[#A3A3A8] mt-0.5">
            Notifica lançamentos do calendário e da lista Assistindo
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onUpdateIntegrations({
              episodeNotificationsEnabled: !integrations.episodeNotificationsEnabled,
            })
          }
          className={`w-11 h-6 rounded-full p-0.5 transition flex items-center shrink-0 cursor-pointer ${
            integrations.episodeNotificationsEnabled ? 'justify-end' : 'justify-start'
          }`}
          style={{
            backgroundColor: integrations.episodeNotificationsEnabled
              ? 'var(--nuvio-accent)'
              : '#323236',
          }}
          aria-pressed={integrations.episodeNotificationsEnabled}
        >
          <span className="w-5 h-5 rounded-full bg-white shadow" />
        </button>
      </div>

      {/* Preferência local: desfocar miniaturas não vistas */}
      <div className="rounded-2xl bg-[#171717] border border-white/10 p-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[13.5px] font-medium text-white">
            Desfocar miniaturas não vistas
          </div>
          <p className="text-[11.5px] text-[#A3A3A8] mt-0.5">
            Evita spoilers nos cartões de Continuar assistindo
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onUpdateIntegrations({
              blurUnwatchedThumbnails: !integrations.blurUnwatchedThumbnails,
            })
          }
          className={`w-11 h-6 rounded-full p-0.5 transition flex items-center shrink-0 cursor-pointer ${
            integrations.blurUnwatchedThumbnails ? 'justify-end' : 'justify-start'
          }`}
          style={{
            backgroundColor: integrations.blurUnwatchedThumbnails
              ? 'var(--nuvio-accent)'
              : '#323236',
          }}
          aria-pressed={integrations.blurUnwatchedThumbnails}
        >
          <span className="w-5 h-5 rounded-full bg-white shadow" />
        </button>
      </div>
    </div>
  );
};
