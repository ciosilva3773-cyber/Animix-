import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  KeyRound,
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
  mode?: 'server' | 'client';
}

type TrackerStatusMap = Record<ProviderId, ProviderStatus>;

interface TrackingViewProps {
  integrations: IntegrationState;
  onUpdateIntegrations: (patch: Partial<IntegrationState>) => void;
}

interface StoredClientAuth {
  token: string;
  username: string;
  connectedAt: number;
  clientId?: string;
  refreshToken?: string;
}

interface DeviceFlowState {
  provider: 'trakt' | 'simkl';
  userCode: string;
  verificationUrl: string;
  expiresAt: number;
  intervalSec: number;
  deviceCode?: string;
  clientId: string;
}

const STORAGE_KEYS = {
  mdblistAuth: 'animix_tracker_mdblist_key_v1',
  traktClientId: 'animix_tracker_trakt_client_id_v1',
  traktAuth: 'animix_tracker_trakt_auth_v1',
  simklClientId: 'animix_tracker_simkl_client_id_v1',
  simklAuth: 'animix_tracker_simkl_auth_v1',
} as const;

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

function readJsonStorage<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

function readStringStorage(key: string): string {
  try {
    return window.localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeStringStorage(key: string, value: string): void {
  try {
    if (!value.trim()) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value.trim());
  } catch {
    // ignore storage errors
  }
}

function readClientAuthMap(): Partial<Record<ProviderId, StoredClientAuth>> {
  const map: Partial<Record<ProviderId, StoredClientAuth>> = {};
  const mdb = readJsonStorage<StoredClientAuth>(STORAGE_KEYS.mdblistAuth);
  if (mdb?.token) map.mdblist = mdb;
  const trakt = readJsonStorage<StoredClientAuth>(STORAGE_KEYS.traktAuth);
  if (trakt?.token) map.trakt = trakt;
  const simkl = readJsonStorage<StoredClientAuth>(STORAGE_KEYS.simklAuth);
  if (simkl?.token) map.simkl = simkl;
  return map;
}

function mergeStatuses(
  serverStatuses: TrackerStatusMap,
  clientAuth: Partial<Record<ProviderId, StoredClientAuth>>,
): TrackerStatusMap {
  const next: TrackerStatusMap = {
    trakt: { ...serverStatuses.trakt },
    simkl: { ...serverStatuses.simkl },
    mdblist: { ...serverStatuses.mdblist },
  };
  (['trakt', 'simkl', 'mdblist'] as ProviderId[]).forEach((id) => {
    if (serverStatuses[id].connected) {
      next[id].mode = 'server';
    } else if (clientAuth[id]?.token) {
      next[id] = {
        ...next[id],
        connected: true,
        username: clientAuth[id]!.username || null,
        connectedAt: clientAuth[id]!.connectedAt,
        mode: 'client',
      };
    }
  });
  return next;
}

export const TrackingView: React.FC<TrackingViewProps> = ({
  integrations,
  onUpdateIntegrations,
}) => {
  const [statuses, setStatuses] = useState<TrackerStatusMap>(() =>
    mergeStatuses(DEFAULT_STATUS, readClientAuthMap()),
  );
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
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [openSourcePicker, setOpenSourcePicker] = useState<'library' | 'progress' | null>(null);

  // Direct client-side connection forms (for standalone APK / preview without server env vars)
  const [directOpen, setDirectOpen] = useState<Partial<Record<ProviderId, boolean>>>({});
  const [traktClientIdInput, setTraktClientIdInput] = useState(() =>
    readStringStorage(STORAGE_KEYS.traktClientId),
  );
  const [simklClientIdInput, setSimklClientIdInput] = useState(() =>
    readStringStorage(STORAGE_KEYS.simklClientId),
  );
  const [mdbApiKeyInput, setMdbApiKeyInput] = useState(
    () => readJsonStorage<StoredClientAuth>(STORAGE_KEYS.mdblistAuth)?.token || '',
  );
  const [deviceFlow, setDeviceFlow] = useState<DeviceFlowState | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);
  const devicePollRef = useRef<number | null>(null);
  const serverAvailableRef = useRef(false);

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
    const clientAuth = readClientAuthMap();
    try {
      const resp = await fetch('/api/trackers/status', { credentials: 'include' });
      if (!resp.ok) throw new Error('status_failed');
      serverAvailableRef.current = true;
      const serverData = (await resp.json()) as TrackerStatusMap;
      const merged = mergeStatuses(serverData, clientAuth);
      setStatuses(merged);
      syncIntoStore(merged);
    } catch {
      serverAvailableRef.current = false;
      const merged = mergeStatuses(DEFAULT_STATUS, clientAuth);
      setStatuses(merged);
      syncIntoStore(merged);
    } finally {
      setLoadingStatus(false);
    }
  }, [syncIntoStore]);

  useEffect(() => {
    void fetchStatuses();
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
      if (devicePollRef.current) window.clearInterval(devicePollRef.current);
    };
  }, [fetchStatuses]);

  const stopDevicePolling = useCallback(() => {
    if (devicePollRef.current) {
      window.clearInterval(devicePollRef.current);
      devicePollRef.current = null;
    }
  }, []);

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

  const startTraktDeviceFlow = async (rawClientId: string) => {
    const clientId = rawClientId.trim();
    if (!clientId) {
      setNotice({
        provider: 'trakt',
        kind: 'info',
        text: 'Cole o Client ID do seu aplicativo Trakt (criado gratuitamente em trakt.tv/oauth/applications).',
      });
      return;
    }
    stopDevicePolling();
    setBusyProvider('trakt');
    setNotice(null);
    writeStringStorage(STORAGE_KEYS.traktClientId, clientId);

    try {
      const resp = await fetch('https://api.trakt.tv/oauth/device/code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'trakt-api-version': '2',
          'trakt-api-key': clientId,
        },
        body: JSON.stringify({ client_id: clientId }),
      });

      if (!resp.ok) {
        setNotice({
          provider: 'trakt',
          kind: 'error',
          text: 'Client ID do Trakt inválido ou recusado. Confira a chave nas configurações do seu app no Trakt.',
        });
        return;
      }

      const data = (await resp.json()) as {
        device_code: string;
        user_code: string;
        verification_url: string;
        expires_in: number;
        interval: number;
      };

      const flow: DeviceFlowState = {
        provider: 'trakt',
        deviceCode: data.device_code,
        userCode: data.user_code,
        verificationUrl: data.verification_url || 'https://trakt.tv/activate',
        expiresAt: Date.now() + (data.expires_in || 600) * 1000,
        intervalSec: Math.max(4, data.interval || 5),
        clientId,
      };
      setDeviceFlow(flow);
      setDirectOpen((prev) => ({ ...prev, trakt: true }));

      devicePollRef.current = window.setInterval(async () => {
        if (Date.now() > flow.expiresAt) {
          stopDevicePolling();
          setDeviceFlow(null);
          setNotice({
            provider: 'trakt',
            kind: 'info',
            text: 'O código expirou. Gere um novo código para conectar ao Trakt.',
          });
          return;
        }
        try {
          const pollResp = await fetch('https://api.trakt.tv/oauth/device/token', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'trakt-api-version': '2',
              'trakt-api-key': clientId,
            },
            body: JSON.stringify({ code: flow.deviceCode, client_id: clientId }),
          });
          if (pollResp.status === 200) {
            const tokenData = (await pollResp.json()) as {
              access_token?: string;
              refresh_token?: string;
            };
            if (tokenData.access_token) {
              stopDevicePolling();
              let username = 'Trakt';
              try {
                const profileResp = await fetch('https://api.trakt.tv/users/settings', {
                  headers: {
                    Authorization: `Bearer ${tokenData.access_token}`,
                    'trakt-api-version': '2',
                    'trakt-api-key': clientId,
                  },
                });
                if (profileResp.ok) {
                  const profile = (await profileResp.json()) as {
                    user?: { username?: string; name?: string };
                  };
                  username = profile.user?.username || profile.user?.name || 'Trakt';
                }
              } catch {
                // mantém nome padrão
              }
              const auth: StoredClientAuth = {
                token: tokenData.access_token,
                refreshToken: tokenData.refresh_token,
                username,
                connectedAt: Date.now(),
                clientId,
              };
              writeJsonStorage(STORAGE_KEYS.traktAuth, auth);
              setDeviceFlow(null);
              setDirectOpen((prev) => ({ ...prev, trakt: false }));
              setNotice({
                provider: 'trakt',
                kind: 'success',
                text: `Trakt conectado (${username})!`,
              });
              await fetchStatuses();
            }
          } else if (pollResp.status === 404 || pollResp.status === 409 || pollResp.status === 410 || pollResp.status === 418) {
            stopDevicePolling();
            setDeviceFlow(null);
            setNotice({
              provider: 'trakt',
              kind: 'info',
              text: 'Autorização cancelada ou expirada no Trakt. Tente gerar outro código.',
            });
          }
        } catch {
          // aguarda próximo ciclo de verificação
        }
      }, flow.intervalSec * 1000);
    } catch {
      setNotice({
        provider: 'trakt',
        kind: 'error',
        text: 'Não foi possível contactar a API do Trakt agora. Verifique sua conexão.',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const startSimklPinFlow = async (rawClientId: string) => {
    const clientId = rawClientId.trim();
    if (!clientId) {
      setNotice({
        provider: 'simkl',
        kind: 'info',
        text: 'Cole o Client ID do seu aplicativo Simkl (simkl.com/settings/developer).',
      });
      return;
    }
    stopDevicePolling();
    setBusyProvider('simkl');
    setNotice(null);
    writeStringStorage(STORAGE_KEYS.simklClientId, clientId);

    try {
      const resp = await fetch(
        `https://api.simkl.com/oauth/pin?client_id=${encodeURIComponent(clientId)}`,
      );
      if (!resp.ok) {
        setNotice({
          provider: 'simkl',
          kind: 'error',
          text: 'Client ID do Simkl inválido ou recusado. Confira sua chave em simkl.com/settings/developer.',
        });
        return;
      }
      const data = (await resp.json()) as {
        result?: string;
        user_code: string;
        verification_url: string;
        expires_in: number;
        interval: number;
      };
      if (!data.user_code) {
        setNotice({
          provider: 'simkl',
          kind: 'error',
          text: 'O Simkl não retornou um código PIN válido.',
        });
        return;
      }

      const flow: DeviceFlowState = {
        provider: 'simkl',
        userCode: data.user_code,
        verificationUrl: data.verification_url || 'https://simkl.com/pin',
        expiresAt: Date.now() + (data.expires_in || 600) * 1000,
        intervalSec: Math.max(4, data.interval || 5),
        clientId,
      };
      setDeviceFlow(flow);
      setDirectOpen((prev) => ({ ...prev, simkl: true }));

      devicePollRef.current = window.setInterval(async () => {
        if (Date.now() > flow.expiresAt) {
          stopDevicePolling();
          setDeviceFlow(null);
          setNotice({
            provider: 'simkl',
            kind: 'info',
            text: 'O código PIN expirou. Gere um novo código para conectar ao Simkl.',
          });
          return;
        }
        try {
          const pollResp = await fetch(
            `https://api.simkl.com/oauth/pin/${encodeURIComponent(flow.userCode)}?client_id=${encodeURIComponent(clientId)}`,
          );
          if (!pollResp.ok) return;
          const pollData = (await pollResp.json()) as {
            result?: string;
            access_token?: string;
          };
          if (pollData.result === 'OK' && pollData.access_token) {
            stopDevicePolling();
            let username = 'Simkl';
            try {
              const profileResp = await fetch('https://api.simkl.com/users/settings', {
                headers: {
                  Authorization: `Bearer ${pollData.access_token}`,
                  'simkl-api-key': clientId,
                },
              });
              if (profileResp.ok) {
                const profile = (await profileResp.json()) as {
                  user?: { name?: string };
                };
                username = profile.user?.name || 'Simkl';
              }
            } catch {
              // mantém nome padrão
            }
            const auth: StoredClientAuth = {
              token: pollData.access_token,
              username,
              connectedAt: Date.now(),
              clientId,
            };
            writeJsonStorage(STORAGE_KEYS.simklAuth, auth);
            setDeviceFlow(null);
            setDirectOpen((prev) => ({ ...prev, simkl: false }));
            setNotice({
              provider: 'simkl',
              kind: 'success',
              text: `Simkl conectado (${username})!`,
            });
            await fetchStatuses();
          }
        } catch {
          // aguarda próximo ciclo
        }
      }, flow.intervalSec * 1000);
    } catch {
      setNotice({
        provider: 'simkl',
        kind: 'error',
        text: 'Não foi possível contactar a API do Simkl agora. Verifique sua conexão.',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleConnectOAuth = async (provider: 'trakt' | 'simkl') => {
    setBusyProvider(provider);
    setNotice(null);

    try {
      const resp = await fetch(`/api/auth/url/${provider}`, { credentials: 'include' });
      const data = (await resp.json()) as {
        url?: string;
        code?: string;
        error?: string;
        redirectUri?: string;
      };

      if (!resp.ok || !data.url) {
        setBusyProvider(null);
        // Fallback automático e limpo para conexão direta estilo Nuvio (Código / PIN)
        setDirectOpen((prev) => ({ ...prev, [provider]: true }));
        const savedClientId =
          provider === 'trakt' ? traktClientIdInput.trim() : simklClientIdInput.trim();
        if (savedClientId) {
          if (provider === 'trakt') void startTraktDeviceFlow(savedClientId);
          else void startSimklPinFlow(savedClientId);
          return;
        }
        setNotice({
          provider,
          kind: 'info',
          text:
            provider === 'trakt'
              ? 'Conecte diretamente no aparelho usando seu Client ID do Trakt (sem depender de servidor externo).'
              : 'Conecte diretamente no aparelho usando seu Client ID do Simkl (fluxo PIN igual ao Nuvio).',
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
        setDirectOpen((prev) => ({ ...prev, [provider]: true }));
        setNotice({
          provider,
          kind: 'info',
          text: 'Popups estão bloqueados neste ambiente. Use a conexão direta por código abaixo.',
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
      setDirectOpen((prev) => ({ ...prev, [provider]: true }));
      const savedClientId =
        provider === 'trakt' ? traktClientIdInput.trim() : simklClientIdInput.trim();
      if (savedClientId) {
        if (provider === 'trakt') void startTraktDeviceFlow(savedClientId);
        else void startSimklPinFlow(savedClientId);
        return;
      }
      setNotice({
        provider,
        kind: 'info',
        text:
          provider === 'trakt'
            ? 'Conexão direta disponível! Cole seu Client ID do Trakt abaixo para gerar o código de ativação.'
            : 'Conexão direta disponível! Cole seu Client ID do Simkl abaixo para gerar o código PIN.',
      });
    }
  };

  const handleConnectMdbListDirect = async (rawKey?: string) => {
    const apiKey = (rawKey ?? mdbApiKeyInput).trim();
    if (!apiKey) {
      setDirectOpen((prev) => ({ ...prev, mdblist: true }));
      setNotice({
        provider: 'mdblist',
        kind: 'info',
        text: 'Cole sua API Key do MDBList (mdblist.com/preferences) para validar e conectar agora.',
      });
      return;
    }

    setBusyProvider('mdblist');
    setNotice(null);
    try {
      const resp = await fetch(
        `https://api.mdblist.com/user?apikey=${encodeURIComponent(apiKey)}`,
      );
      if (!resp.ok) {
        setNotice({
          provider: 'mdblist',
          kind: 'error',
          text: 'Chave do MDBList inválida ou expirada. Gere uma nova em mdblist.com/preferences.',
        });
        return;
      }
      const userData = (await resp.json()) as {
        username?: string;
        name?: string;
        error?: string;
      };
      if (userData.error) {
        setNotice({
          provider: 'mdblist',
          kind: 'error',
          text: userData.error,
        });
        return;
      }
      const username = userData.username || userData.name || 'MDBList';
      writeJsonStorage(STORAGE_KEYS.mdblistAuth, {
        token: apiKey,
        username,
        connectedAt: Date.now(),
      } satisfies StoredClientAuth);
      setDirectOpen((prev) => ({ ...prev, mdblist: false }));
      setNotice({
        provider: 'mdblist',
        kind: 'success',
        text: `MDBList conectado (${username})!`,
      });
      await fetchStatuses();
    } catch {
      setNotice({
        provider: 'mdblist',
        kind: 'error',
        text: 'Não foi possível validar com o MDBList agora. Verifique sua conexão.',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleConnectMdbList = async () => {
    // Se usuário já abriu ou preencheu a chave local, valida direto no aparelho
    if (directOpen.mdblist || mdbApiKeyInput.trim()) {
      await handleConnectMdbListDirect();
      return;
    }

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
      };
      if (resp.ok && data.connected) {
        setNotice({
          provider: 'mdblist',
          kind: 'success',
          text: `MDBList conectado${data.username ? ` (${data.username})` : ''}!`,
        });
        await fetchStatuses();
        return;
      }
      setDirectOpen((prev) => ({ ...prev, mdblist: true }));
      setNotice({
        provider: 'mdblist',
        kind: 'info',
        text: 'Cole sua API Key pessoal do MDBList abaixo para conectar direto no aplicativo.',
      });
    } catch {
      setDirectOpen((prev) => ({ ...prev, mdblist: true }));
      setNotice({
        provider: 'mdblist',
        kind: 'info',
        text: 'Cole sua API Key pessoal do MDBList abaixo para conectar direto no aplicativo.',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDisconnect = async (provider: ProviderId) => {
    setBusyProvider(provider);
    setNotice(null);
    stopDevicePolling();
    if (deviceFlow?.provider === provider) setDeviceFlow(null);

    try {
      if (provider === 'trakt') writeJsonStorage(STORAGE_KEYS.traktAuth, null);
      if (provider === 'simkl') writeJsonStorage(STORAGE_KEYS.simklAuth, null);
      if (provider === 'mdblist') {
        writeJsonStorage(STORAGE_KEYS.mdblistAuth, null);
        setMdbApiKeyInput('');
      }
      if (serverAvailableRef.current) {
        await fetch(`/api/trackers/${provider}/disconnect`, {
          method: 'POST',
          credentials: 'include',
        }).catch(() => {});
      }
      await fetchStatuses();
      setNotice({ provider, kind: 'info', text: 'Conta desconectada.' });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSyncNow = async (provider: ProviderId) => {
    setBusyProvider(provider);
    setNotice(null);
    const st = statuses[provider];
    try {
      if (st.mode === 'client') {
        const clientAuth = readClientAuthMap()[provider];
        if (provider === 'mdblist' && clientAuth?.token) {
          const r = await fetch(
            `https://api.mdblist.com/user?apikey=${encodeURIComponent(clientAuth.token)}`,
          );
          if (!r.ok) throw new Error('invalid_token');
        } else if (provider === 'trakt' && clientAuth?.token && clientAuth.clientId) {
          const r = await fetch('https://api.trakt.tv/users/settings', {
            headers: {
              Authorization: `Bearer ${clientAuth.token}`,
              'trakt-api-version': '2',
              'trakt-api-key': clientAuth.clientId,
            },
          });
          if (!r.ok) throw new Error('invalid_token');
        } else if (provider === 'simkl' && clientAuth?.token && clientAuth.clientId) {
          const r = await fetch('https://api.simkl.com/users/settings', {
            headers: {
              Authorization: `Bearer ${clientAuth.token}`,
              'simkl-api-key': clientAuth.clientId,
            },
          });
          if (!r.ok) throw new Error('invalid_token');
        }
        setNotice({ provider, kind: 'success', text: 'Conta verificada e sincronizada!' });
        return;
      }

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
      setNotice({
        provider,
        kind: 'error',
        text: 'Sessão expirada ou sem conexão. Reconecte sua conta se persistir.',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleCopyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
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
          <div className="mt-2 flex items-center gap-2 bg-black/40 rounded-lg px-2.5 py-1.5 border border-white/10">
            <span className="text-[10.5px] font-mono-num text-white/85 truncate flex-1">
              {notice.redirectUri}
            </span>
            <button
              type="button"
              onClick={() => handleCopyText(`uri-${provider}`, notice.redirectUri!)}
              className="text-white/80 hover:text-white shrink-0 cursor-pointer"
              title="Copiar URL"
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

  const renderDeviceCodePanel = (provider: 'trakt' | 'simkl') => {
    if (!deviceFlow || deviceFlow.provider !== provider) return null;
    return (
      <div className="mt-3 rounded-2xl bg-black/45 border border-white/20 p-4 space-y-3 animate-nuvio-fade">
        <div className="text-[12px] text-white/85 leading-relaxed">
          Abra o link abaixo e digite o código para autorizar sua conta:
        </div>
        <div className="flex items-center justify-between gap-2 bg-black/55 rounded-xl px-3.5 py-2.5 border border-white/12">
          <span className="font-mono-num text-[20px] font-bold tracking-[0.2em] text-white">
            {deviceFlow.userCode}
          </span>
          <button
            type="button"
            onClick={() => handleCopyText(`code-${provider}`, deviceFlow.userCode)}
            className="h-8 px-2.5 rounded-lg bg-white/12 hover:bg-white/20 text-[11.5px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedKey === `code-${provider}` ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#22c55e]" /> Copiado
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" /> Copiar
              </>
            )}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={deviceFlow.verificationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 h-10 rounded-xl bg-white text-[#090909] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5"
          >
            Autorizar no {provider === 'trakt' ? 'Trakt' : 'Simkl'}
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => {
              stopDevicePolling();
              setDeviceFlow(null);
            }}
            className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/18 text-[12px] text-white cursor-pointer"
          >
            Cancelar
          </button>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-white/65">
          <AnimixLoader variant="inline" />
          <span>Aguardando confirmação automática...</span>
        </div>
      </div>
    );
  };

  const renderDirectSetup = (provider: ProviderId) => {
    if (statuses[provider].connected || !directOpen[provider]) return null;
    const busy = busyProvider === provider;

    if (provider === 'mdblist') {
      return (
        <div className="mt-3 rounded-2xl bg-black/35 border border-white/15 p-3.5 space-y-2.5 animate-nuvio-fade">
          <label className="text-[11.5px] text-white/85 flex items-center gap-1.5 font-medium">
            <KeyRound className="w-3.5 h-3.5" />
            Sua API Key do MDBList
          </label>
          <input
            type="password"
            value={mdbApiKeyInput}
            onChange={(e) => setMdbApiKeyInput(e.target.value)}
            placeholder="Cole sua chave de mdblist.com/preferences"
            className="w-full h-10 px-3 rounded-xl bg-black/55 border border-white/15 text-[12.5px] text-white placeholder-white/40 outline-none focus:border-white/50"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnectMdbListDirect()}
              className="flex-1 h-10 rounded-xl bg-white text-[#090909] text-[12.5px] font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
            >
              {busy && <AnimixLoader variant="inline" />}
              Validar e conectar
            </button>
            <a
              href="https://mdblist.com/preferences/"
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-3 rounded-xl bg-white/12 hover:bg-white/18 text-[12px] text-white inline-flex items-center gap-1 shrink-0"
            >
              Pegar chave
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      );
    }

    const isTrakt = provider === 'trakt';
    const clientVal = isTrakt ? traktClientIdInput : simklClientIdInput;
    const setClientVal = isTrakt ? setTraktClientIdInput : setSimklClientIdInput;

    return (
      <div className="mt-3 rounded-2xl bg-black/35 border border-white/15 p-3.5 space-y-2.5 animate-nuvio-fade">
        <label className="text-[11.5px] text-white/85 flex items-center gap-1.5 font-medium">
          <KeyRound className="w-3.5 h-3.5" />
          Client ID do {isTrakt ? 'Trakt' : 'Simkl'} (conexão por código)
        </label>
        <input
          type="text"
          value={clientVal}
          onChange={(e) => setClientVal(e.target.value)}
          placeholder={
            isTrakt
              ? 'Client ID de trakt.tv/oauth/applications'
              : 'Client ID de simkl.com/settings/developer'
          }
          className="w-full h-10 px-3 rounded-xl bg-black/55 border border-white/15 text-[12.5px] text-white placeholder-white/40 outline-none focus:border-white/50 font-mono-num"
        />
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (isTrakt) void startTraktDeviceFlow(clientVal);
              else void startSimklPinFlow(clientVal);
            }}
            className="flex-1 h-10 rounded-xl bg-white text-[#090909] text-[12.5px] font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
          >
            {busy && <AnimixLoader variant="inline" />}
            Gerar código de ativação
          </button>
          <a
            href={
              isTrakt
                ? 'https://trakt.tv/oauth/applications'
                : 'https://simkl.com/settings/developer/'
            }
            target="_blank"
            rel="noopener noreferrer"
            className="h-10 px-3 rounded-xl bg-white/12 hover:bg-white/18 text-[12px] text-white inline-flex items-center gap-1 shrink-0"
          >
            Criar app
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
        {renderDeviceCodePanel(provider)}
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
      <div className="mt-4 space-y-2">
        <button
          type="button"
          disabled={busy || loadingStatus}
          onClick={() => {
            if (provider === 'mdblist') void handleConnectMdbList();
            else void handleConnectOAuth(provider);
          }}
          className="w-full h-12 rounded-2xl bg-white text-[#090909] text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition hover:opacity-92 disabled:opacity-65"
        >
          {busy && <AnimixLoader variant="inline" />}
          {connectLabel}
        </button>
        {!directOpen[provider] && (
          <button
            type="button"
            onClick={() => setDirectOpen((prev) => ({ ...prev, [provider]: true }))}
            className="w-full h-9 rounded-xl bg-black/25 hover:bg-black/40 border border-white/15 text-[12px] font-medium text-white/90 cursor-pointer transition"
          >
            {provider === 'mdblist'
              ? 'Usar minha API Key diretamente'
              : 'Conectar com Client ID (código / PIN)'}
          </button>
        )}
      </div>
    );
  };

  const renderStatusText = (provider: ProviderId) => {
    if (loadingStatus) return 'Verificando status...';
    const st = statuses[provider];
    if (st.connected) {
      const modeTag = st.mode === 'client' ? ' · Direto' : '';
      return st.username ? `Conectado · ${st.username}${modeTag}` : `Conectado${modeTag}`;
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
            {renderDirectSetup('trakt')}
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
            {renderDirectSetup('simkl')}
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
            {renderDirectSetup('mdblist')}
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
