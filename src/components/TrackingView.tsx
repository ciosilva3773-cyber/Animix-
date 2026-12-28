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
import { IntegrationState, SyncSourceId } from '../types/nuvio';
import { AnimixLoader } from './AnimixLoader';

type ProviderId = 'trakt' | 'simkl' | 'mdblist';

interface ProviderStatus {
  configured: boolean;
  connected: boolean;
  username: string | null;
  connectedAt: number | null;
  redirectUri: string | null;
  requiredEnv: string[];
}

type TrackerStatusMap = Record<ProviderId, ProviderStatus>;

interface TrackingViewProps {
  integrations: IntegrationState;
  onUpdateIntegrations: (patch: Partial<IntegrationState>) => void;
}

const DEFAULT_STATUS: TrackerStatusMap = {
  trakt: {
    configured: false,
    connected: false,
    username: null,
    connectedAt: null,
    redirectUri: null,
    requiredEnv: ['TRAKT_CLIENT_ID', 'TRAKT_CLIENT_SECRET'],
  },
  simkl: {
    configured: false,
    connected: false,
    username: null,
    connectedAt: null,
    redirectUri: null,
    requiredEnv: ['SIMKL_CLIENT_ID', 'SIMKL_CLIENT_SECRET'],
  },
  mdblist: {
    configured: false,
    connected: false,
    username: null,
    connectedAt: null,
    redirectUri: null,
    requiredEnv: ['MDBLIST_API_KEY'],
  },
};

const SOURCE_OPTIONS: Array<{ id: SyncSourceId; libLabel: string; progLabel: string }> = [
  { id: 'animix', libLabel: 'Biblioteca do Animix', progLabel: 'Animix Sync' },
  { id: 'trakt', libLabel: 'Trakt', progLabel: 'Trakt' },
  { id: 'simkl', libLabel: 'Simkl', progLabel: 'Simkl' },
];

export const TrackingView: React.FC<TrackingViewProps> = ({
  integrations,
  onUpdateIntegrations,
}) => {
  const [statuses, setStatuses] = useState<TrackerStatusMap>(DEFAULT_STATUS);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [expanded, setExpanded] = useState<Record<ProviderId, boolean>>({
    trakt: true,
    simkl: true,
    mdblist: true,
  });
  const [busyProvider, setBusyProvider] = useState<ProviderId | null>(null);
  const [notice, setNotice] = useState<{
    provider: ProviderId;
    kind: 'info' | 'error' | 'success';
    text: string;
    redirectUri?: string;
    requiredEnv?: string[];
  } | null>(null);
  const [copiedUri, setCopiedUri] = useState<string | null>(null);
  const [openSourcePicker, setOpenSourcePicker] = useState<'library' | 'progress' | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const syncIntoStore = useCallback(
    (data: TrackerStatusMap) => {
      onUpdateIntegrations({
        traktConnected: data.trakt.connected,
        traktUsername: data.trakt.username || undefined,
        simklConnected: data.simkl.connected,
        simklUsername: data.simkl.username || undefined,
        mdbListConnected: data.mdblist.connected,
        mdbListUsername: data.mdblist.username || undefined,
      });
    },
    [onUpdateIntegrations],
  );

  const fetchStatuses = useCallback(async () => {
    try {
      const resp = await fetch('/api/trackers/status', { credentials: 'include' });
      if (!resp.ok) throw new Error('status_failed');
      const data = (await resp.json()) as TrackerStatusMap;
      setStatuses(data);
      syncIntoStore(data);
    } catch {
      // Mantém estado honesto como desconectado se a API não responder
    } finally {
      setLoadingStatus(false);
    }
  }, [syncIntoStore]);

  useEffect(() => {
    void fetchStatuses();
  }, [fetchStatuses]);

  // Escuta mensagem same-origin do popup OAuth
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source && event.source !== popupRef.current) return;

      const data = event.data as { type?: string; provider?: ProviderId; error?: string } | null;
      if (!data?.type) return;

      if (data.type === 'OAUTH_AUTH_SUCCESS' && data.provider) {
        setBusyProvider(null);
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
        popupRef.current = null;
        setNotice({
          provider: data.provider,
          kind: 'success',
          text: 'Conta conectada com sucesso!',
        });
        void fetchStatuses();
      } else if (data.type === 'OAUTH_AUTH_ERROR' && data.provider) {
        setBusyProvider(null);
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
        popupRef.current = null;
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
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [fetchStatuses]);

  const handleConnectOAuth = async (provider: 'trakt' | 'simkl') => {
    setBusyProvider(provider);
    setNotice(null);
    const fallbackUri = `${window.location.origin}/auth/callback/${provider}`;

    try {
      const resp = await fetch(`/api/auth/url/${provider}`, { credentials: 'include' });
      const data = (await resp.json()) as {
        url?: string;
        code?: string;
        error?: string;
        redirectUri?: string;
        requiredEnv?: string[];
      };

      if (!resp.ok || !data.url) {
        setBusyProvider(null);
        setNotice({
          provider,
          kind: 'info',
          text:
            data.code === 'NOT_CONFIGURED'
              ? `Para conectar de verdade ao ${provider === 'trakt' ? 'Trakt' : 'Simkl'}, adicione as credenciais nos Secrets do projeto.`
              : data.error || 'Falha ao iniciar autenticação.',
          redirectUri: data.redirectUri || fallbackUri,
          requiredEnv: data.requiredEnv || statuses[provider].requiredEnv,
        });
        return;
      }

      const authWin = window.open(
        data.url,
        `animix_oauth_${provider}`,
        'width=560,height=700,noopener=no',
      );
      if (!authWin) {
        setBusyProvider(null);
        setNotice({
          provider,
          kind: 'error',
          text: 'O popup foi bloqueado pelo navegador. Permita popups para este site e tente novamente.',
        });
        return;
      }

      popupRef.current = authWin;
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(() => {
        if (authWin.closed) {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          popupRef.current = null;
          setBusyProvider(null);
          void fetchStatuses();
        }
      }, 600);
    } catch {
      setBusyProvider(null);
      setNotice({
        provider,
        kind: 'error',
        text: 'Servidor de autenticação indisponível no momento.',
      });
    }
  };

  const handleConnectMdbList = async () => {
    setBusyProvider('mdblist');
    setNotice(null);
    try {
      const resp = await fetch('/api/trackers/mdblist/connect', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await resp.json()) as {
        connected?: boolean;
        username?: string;
        code?: string;
        error?: string;
        requiredEnv?: string[];
      };
      if (!resp.ok || !data.connected) {
        setNotice({
          provider: 'mdblist',
          kind: 'info',
          text:
            data.code === 'NOT_CONFIGURED'
              ? 'Para conectar ao MDBList, adicione MDBLIST_API_KEY nos Secrets do projeto.'
              : data.error || 'Não foi possível conectar ao MDBList.',
          requiredEnv: data.requiredEnv || ['MDBLIST_API_KEY'],
        });
        return;
      }
      setNotice({
        provider: 'mdblist',
        kind: 'success',
        text: `MDBList conectado${data.username ? ` (${data.username})` : ''}!`,
      });
      await fetchStatuses();
    } catch {
      setNotice({
        provider: 'mdblist',
        kind: 'error',
        text: 'Erro ao validar a conta MDBList.',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDisconnect = async (provider: ProviderId) => {
    setBusyProvider(provider);
    setNotice(null);
    try {
      await fetch(`/api/trackers/${provider}/disconnect`, {
        method: 'POST',
        credentials: 'include',
      });
      await fetchStatuses();
      setNotice({ provider, kind: 'info', text: 'Conta desconectada.' });
    } catch {
      setNotice({ provider, kind: 'error', text: 'Não foi possível desconectar.' });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSyncNow = async (provider: ProviderId) => {
    setBusyProvider(provider);
    setNotice(null);
    try {
      const resp = await fetch(`/api/trackers/${provider}/sync`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setNotice({
          provider,
          kind: 'error',
          text: data.error || 'Não foi possível sincronizar agora.',
        });
        await fetchStatuses();
        return;
      }
      setNotice({ provider, kind: 'success', text: 'Sincronizado com sucesso!' });
    } catch {
      setNotice({ provider, kind: 'error', text: 'Erro ao sincronizar.' });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleCopyUri = (uri: string) => {
    navigator.clipboard?.writeText(uri).catch(() => {});
    setCopiedUri(uri);
    window.setTimeout(() => setCopiedUri(null), 1600);
  };

  const librarySource: SyncSourceId = integrations.librarySource ?? 'animix';
  const progressSource: SyncSourceId = integrations.progressSource ?? 'animix';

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
        className={`mt-3 rounded-xl px-3.5 py-2.5 text-[12px] leading-relaxed border ${
          notice.kind === 'success'
            ? 'bg-[#22c55e]/15 border-[#22c55e]/35 text-[#86efac]'
            : notice.kind === 'error'
              ? 'bg-[#E52338]/15 border-[#E52338]/35 text-[#fca5a5]'
              : 'bg-black/35 border-white/15 text-white/90'
        }`}
      >
        <p>{notice.text}</p>
        {notice.requiredEnv && notice.requiredEnv.length > 0 && (
          <p className="mt-1.5 text-[11px] text-white/75 font-mono-num">
            Secrets: {notice.requiredEnv.join(', ')}
          </p>
        )}
        {notice.redirectUri && (
          <div className="mt-2 flex items-center gap-2 bg-black/40 rounded-lg px-2.5 py-1.5 border border-white/10">
            <span className="text-[10.5px] font-mono-num text-white/85 truncate flex-1">
              {notice.redirectUri}
            </span>
            <button
              type="button"
              onClick={() => handleCopyUri(notice.redirectUri!)}
              className="text-white/80 hover:text-white shrink-0 cursor-pointer"
              title="Copiar URL de callback"
            >
              {copiedUri === notice.redirectUri ? (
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

  const renderProviderActions = (provider: ProviderId, connectLabel: string) => {
    const st = statuses[provider];
    const busy = busyProvider === provider;

    if (st.connected) {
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
    }

    return (
      <button
        type="button"
        disabled={busy || loadingStatus}
        onClick={() => {
          if (provider === 'mdblist') void handleConnectMdbList();
          else void handleConnectOAuth(provider);
        }}
        className="w-full h-12 mt-4 rounded-2xl bg-white text-[#090909] text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition hover:opacity-92 disabled:opacity-65"
      >
        {busy && <AnimixLoader variant="inline" />}
        {connectLabel}
      </button>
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
      {/* Card Trakt */}
      <div
        className="rounded-3xl p-5 border border-white/12 overflow-hidden relative"
        style={{
          background: 'linear-gradient(145deg, #D91B5C 0%, #9E123B 55%, #5C0B22 100%)',
        }}
      >
        <button
          type="button"
          onClick={() => setExpanded((prev) => ({ ...prev, trakt: !prev.trakt }))}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div>
            <div className="font-display text-[28px] font-black tracking-tighter text-white leading-none lowercase">
              trakt
            </div>
            <div className="text-[12px] text-white/85 mt-1.5 inline-flex items-center gap-1.5">
              {statuses.trakt.connected && <CheckCircle2 className="w-3.5 h-3.5 text-[#86efac]" />}
              {renderStatusText('trakt')}
            </div>
          </div>
          {expanded.trakt ? (
            <ChevronUp className="w-5 h-5 text-white/80 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-white/80 shrink-0" />
          )}
        </button>

        {expanded.trakt && (
          <div className="mt-4">
            <p className="text-[13.5px] text-white/90 leading-relaxed">
              Sincronize sua lista, progresso de reprodução, continuar assistindo, scrobbles e listas pessoais com o Trakt.
            </p>
            {renderProviderActions('trakt', 'Conectar ao Trakt')}
            {renderNotice('trakt')}
            <a
              href="https://trakt.tv"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/90 hover:text-white"
            >
              Acessar o Trakt
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>
        )}
      </div>

      {/* Card Simkl */}
      <div className="rounded-3xl p-5 bg-[#121214] border border-white/10 overflow-hidden relative">
        <button
          type="button"
          onClick={() => setExpanded((prev) => ({ ...prev, simkl: !prev.simkl }))}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div>
            <div className="font-display text-[26px] font-black tracking-wide text-white leading-none uppercase">
              SIMKL<sup className="text-[10px] font-semibold ml-0.5 text-white/65">TM</sup>
            </div>
            <div className="text-[12px] text-[#A3A3A8] mt-1.5 inline-flex items-center gap-1.5">
              {statuses.simkl.connected && <CheckCircle2 className="w-3.5 h-3.5 text-[#22c55e]" />}
              {renderStatusText('simkl')}
            </div>
          </div>
          {expanded.simkl ? (
            <ChevronUp className="w-5 h-5 text-[#A3A3A8] shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[#A3A3A8] shrink-0" />
          )}
        </button>

        {expanded.simkl && (
          <div className="mt-4">
            <p className="text-[13.5px] text-[#D1D1D6] leading-relaxed">
              Conecte o Simkl para sincronizar listas de animes, histórico de visualização, progresso de episódios e scrobbles.
            </p>
            {renderProviderActions('simkl', 'Conectar ao Simkl')}
            {renderNotice('simkl')}
            <a
              href="https://simkl.com"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/90 hover:text-white"
            >
              Acessar o Simkl
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>
        )}
      </div>

      {/* Card MDBList */}
      <div
        className="rounded-3xl p-5 border border-white/12 overflow-hidden relative"
        style={{
          background: 'linear-gradient(145deg, #1E63AD 0%, #134179 55%, #0A2548 100%)',
        }}
      >
        <button
          type="button"
          onClick={() => setExpanded((prev) => ({ ...prev, mdblist: !prev.mdblist }))}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#4FA3FF]/30 border border-white/25 flex items-center justify-center font-black text-[18px] text-white shrink-0">
              M
            </div>
            <div>
              <div className="font-display text-[20px] font-bold text-white leading-tight">
                MDBList
              </div>
              <div className="text-[12px] text-white/80 inline-flex items-center gap-1.5">
                {statuses.mdblist.connected && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#86efac]" />
                )}
                {renderStatusText('mdblist')}
              </div>
            </div>
          </div>
          {expanded.mdblist ? (
            <ChevronUp className="w-5 h-5 text-white/80 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-white/80 shrink-0" />
          )}
        </button>

        {expanded.mdblist && (
          <div className="mt-4">
            <p className="text-[13.5px] text-white/90 leading-relaxed">
              Sincronize o histórico de visualização e traga listas e notas consolidadas entre dispositivos.
            </p>
            {renderProviderActions('mdblist', 'Conectar MDBList')}
            {renderNotice('mdblist')}
            <a
              href="https://mdblist.com"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/90 hover:text-white"
            >
              Acessar MDBList
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>
        )}
      </div>

      {/* Seção Fontes (fiel ao Nuvio) */}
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
                    {librarySource === 'trakt' ? 'Trakt' : 'Simkl'} está indisponível. Usando
                    Biblioteca do Animix até que reconecte.
                  </p>
                )}
              </div>
              <span className="text-[12.5px] font-medium text-white shrink-0 whitespace-nowrap">
                {effectiveLibLabel}
              </span>
            </button>

            {openSourcePicker === 'library' && (
              <div className="mt-3 grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/8">
                {SOURCE_OPTIONS.map((opt) => {
                  const selected = librarySource === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onUpdateIntegrations({ librarySource: opt.id });
                        setOpenSourcePicker(null);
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
                    {progressSource === 'trakt' ? 'Trakt' : 'Simkl'} está indisponível. Usando
                    Animix Sync até que reconecte.
                  </p>
                )}
              </div>
              <span className="text-[12.5px] font-medium text-white shrink-0 whitespace-nowrap">
                {effectiveProgLabel}
              </span>
            </button>

            {openSourcePicker === 'progress' && (
              <div className="mt-3 grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/8">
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
                      {opt.id === 'animix' ? 'Animix Sync' : opt.progLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Preferência real local: desfocar miniaturas não vistas */}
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
