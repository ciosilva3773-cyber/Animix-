import {
  isNativeAndroidApp,
  nativeMalOAuthRequest,
  openExternalBrowserNative,
} from '../utils/nativeBridge';
import type { LibraryStatus, SyncedTrackerEntry } from '../types/nuvio';
import {
  ANILIST_LIST_GRAPHQL,
  enrichMalEntriesWithAniList,
  mapLibraryStatusToRemote,
  normalizeAniListPayload,
  normalizeKitsuListPayload,
  normalizeMalListPayload,
  type AniListCollectionEntryRaw,
  type KitsuLibraryPayloadRaw,
  type MalAnimelistItemRaw,
} from './trackerLibraryNormalizer';

export type ProviderId = 'mal' | 'anilist' | 'kitsu';

export interface ProviderStatus {
  configured: boolean;
  connected: boolean;
  username: string | null;
  connectedAt: number | null;
  redirectUri: string | null;
  requiredEnv: string[];
}

export type TrackerStatusMap = Record<ProviderId, ProviderStatus>;

export interface NativeTrackerSession {
  accessToken: string;
  refreshToken?: string;
  username: string;
  userId?: string;
  clientId?: string;
  expiresAt?: number;
  connectedAt: number;
}

export interface NativeOAuthPending {
  provider: 'mal' | 'anilist';
  clientId: string;
  state: string;
  codeVerifier?: string;
  expiresAt: number;
}

export interface ParsedNativeOAuthCallback {
  provider: 'mal' | 'anilist';
  code?: string;
  state?: string;
  accessToken?: string;
  expiresIn?: number;
  error?: string;
}

export const MOBILE_MAL_REDIRECT_URI = 'animix://auth/callback/mal';
export const MOBILE_ANILIST_REDIRECT_URI = 'animix://auth/callback/anilist';

const NATIVE_SESSION_KEYS: Record<ProviderId, string> = {
  mal: 'animix_mal_native_session_v1',
  anilist: 'animix_anilist_native_session_v1',
  kitsu: 'animix_kitsu_native_session_v1',
};

const NATIVE_PENDING_KEY = 'animix_oauth_native_pending_v1';

export function getNativeOAuthClientIds(): { malClientId: string; anilistClientId: string } {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const malClientId = (
    metaEnv?.['VITE_MAL_NATIVE_CLIENT_ID'] ||
    metaEnv?.['VITE_MAL_CLIENT_ID'] ||
    ''
  ).trim();
  const anilistClientId = (
    metaEnv?.['VITE_ANILIST_NATIVE_CLIENT_ID'] ||
    metaEnv?.['VITE_ANILIST_CLIENT_ID'] ||
    ''
  ).trim();
  return { malClientId, anilistClientId };
}

export function createDefaultTrackerStatuses(): TrackerStatusMap {
  return {
    mal: {
      configured: false,
      connected: false,
      username: null,
      connectedAt: null,
      redirectUri: null,
      requiredEnv: ['MAL_CLIENT_ID', 'MAL_CLIENT_SECRET'],
    },
    anilist: {
      configured: false,
      connected: false,
      username: null,
      connectedAt: null,
      redirectUri: null,
      requiredEnv: ['ANILIST_CLIENT_ID', 'ANILIST_CLIENT_SECRET'],
    },
    kitsu: {
      configured: true,
      connected: false,
      username: null,
      connectedAt: null,
      redirectUri: null,
      requiredEnv: [],
    },
  };
}

export function resolveTrackerApiBase(
  configuredApiBase?: string,
  isNative = isNativeAndroidApp(),
): { apiBase: string; hasBackend: boolean } {
  const clean = (configuredApiBase || '').trim().replace(/\/+$/, '');
  if (clean) {
    return { apiBase: clean, hasBackend: true };
  }
  if (isNative) {
    return { apiBase: '', hasBackend: false };
  }
  return { apiBase: '', hasBackend: true };
}

export function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  return contentType.toLowerCase().includes('application/json');
}

export async function parseJsonResponseSafe<T>(resp: Response): Promise<T | null> {
  const contentType = resp.headers?.get?.('content-type') ?? null;
  if (!isJsonContentType(contentType)) {
    return null;
  }
  try {
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

export function readNativeSession(provider: ProviderId): NativeTrackerSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(NATIVE_SESSION_KEYS[provider]);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeTrackerSession>;
    if (!parsed || typeof parsed.accessToken !== 'string' || !parsed.accessToken) {
      return null;
    }
    const fallbackLabel =
      provider === 'mal' ? 'MyAnimeList' : provider === 'anilist' ? 'AniList' : 'Kitsu';
    return {
      accessToken: parsed.accessToken,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : undefined,
      username:
        typeof parsed.username === 'string' && parsed.username ? parsed.username : fallbackLabel,
      userId: typeof parsed.userId === 'string' ? parsed.userId : undefined,
      clientId: typeof parsed.clientId === 'string' ? parsed.clientId : undefined,
      expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : undefined,
      connectedAt: typeof parsed.connectedAt === 'number' ? parsed.connectedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function writeNativeSession(
  provider: ProviderId,
  session: NativeTrackerSession | null,
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = NATIVE_SESSION_KEYS[provider];
    if (!session) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(
      key,
      JSON.stringify({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        username: session.username,
        userId: session.userId,
        clientId: session.clientId,
        expiresAt: session.expiresAt,
        connectedAt: session.connectedAt,
      }),
    );
  } catch {
    // ignora erro de armazenamento
  }
}

export function readNativeKitsuSession(): NativeTrackerSession | null {
  return readNativeSession('kitsu');
}

export function writeNativeKitsuSession(session: NativeTrackerSession | null): void {
  writeNativeSession('kitsu', session);
}

export function buildStandaloneNativeStatuses(): TrackerStatusMap {
  const { malClientId, anilistClientId } = getNativeOAuthClientIds();
  const malSession = readNativeSession('mal');
  const anilistSession = readNativeSession('anilist');
  const kitsuSession = readNativeSession('kitsu');

  return {
    mal: {
      configured: Boolean(malClientId),
      connected: Boolean(malSession),
      username: malSession?.username || null,
      connectedAt: malSession?.connectedAt || null,
      redirectUri: MOBILE_MAL_REDIRECT_URI,
      requiredEnv: ['VITE_MAL_NATIVE_CLIENT_ID'],
    },
    anilist: {
      configured: Boolean(anilistClientId),
      connected: Boolean(anilistSession),
      username: anilistSession?.username || null,
      connectedAt: anilistSession?.connectedAt || null,
      redirectUri: MOBILE_ANILIST_REDIRECT_URI,
      requiredEnv: ['VITE_ANILIST_NATIVE_CLIENT_ID'],
    },
    kitsu: {
      configured: true,
      connected: Boolean(kitsuSession),
      username: kitsuSession?.username || null,
      connectedAt: kitsuSession?.connectedAt || null,
      redirectUri: null,
      requiredEnv: [],
    },
  };
}

function randomUrlSafeString(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function saveNativePendingOAuth(pending: NativeOAuthPending | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!pending) {
      window.localStorage.removeItem(NATIVE_PENDING_KEY);
      return;
    }
    window.localStorage.setItem(NATIVE_PENDING_KEY, JSON.stringify(pending));
  } catch {
    // ignora erro de armazenamento
  }
}

function consumeNativePendingOAuth(expectedProvider: 'mal' | 'anilist'): NativeOAuthPending | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(NATIVE_PENDING_KEY);
    window.localStorage.removeItem(NATIVE_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeOAuthPending>;
    if (
      !parsed ||
      parsed.provider !== expectedProvider ||
      typeof parsed.expiresAt !== 'number' ||
      parsed.expiresAt <= Date.now()
    ) {
      return null;
    }
    if (typeof parsed.clientId !== 'string' || typeof parsed.state !== 'string') {
      return null;
    }
    return {
      provider: expectedProvider,
      clientId: parsed.clientId,
      state: parsed.state,
      codeVerifier: typeof parsed.codeVerifier === 'string' ? parsed.codeVerifier : undefined,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function startNativeMobileOAuth(provider: 'mal' | 'anilist'): {
  started: boolean;
  redirectUri: string;
  error?: string;
} {
  const { malClientId, anilistClientId } = getNativeOAuthClientIds();

  if (provider === 'mal') {
    if (!malClientId) {
      return {
        started: false,
        redirectUri: MOBILE_MAL_REDIRECT_URI,
        error:
          'Para conectar o MyAnimeList direto no APK, crie um app do tipo "android" em myanimelist.net/apiconfig com a URL de redirecionamento abaixo e defina VITE_MAL_NATIVE_CLIENT_ID nas Variables do GitHub Actions.',
      };
    }

    const state = randomUrlSafeString(24);
    const codeVerifier = randomUrlSafeString(48);
    saveNativePendingOAuth({
      provider: 'mal',
      clientId: malClientId,
      state,
      codeVerifier,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: malClientId,
      code_challenge: codeVerifier,
      code_challenge_method: 'plain',
      redirect_uri: MOBILE_MAL_REDIRECT_URI,
      state,
    });
    const authUrl = `https://myanimelist.net/v1/oauth2/authorize?${params.toString()}`;
    const opened = openExternalBrowserNative(authUrl);
    if (!opened) {
      return {
        started: false,
        redirectUri: MOBILE_MAL_REDIRECT_URI,
        error: 'Não foi possível abrir o navegador externo para autenticar no MyAnimeList.',
      };
    }
    return { started: true, redirectUri: MOBILE_MAL_REDIRECT_URI };
  }

  if (!anilistClientId) {
    return {
      started: false,
      redirectUri: MOBILE_ANILIST_REDIRECT_URI,
      error:
        'Para conectar o AniList direto no APK, crie um cliente em anilist.co/settings/developer com a URL de redirecionamento abaixo e defina VITE_ANILIST_NATIVE_CLIENT_ID nas Variables do GitHub Actions.',
    };
  }

  const state = randomUrlSafeString(24);
  saveNativePendingOAuth({
    provider: 'anilist',
    clientId: anilistClientId,
    state,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: anilistClientId,
    response_type: 'token',
  });
  const authUrl = `https://anilist.co/api/v2/oauth/authorize?${params.toString()}`;
  const opened = openExternalBrowserNative(authUrl);
  if (!opened) {
    return {
      started: false,
      redirectUri: MOBILE_ANILIST_REDIRECT_URI,
      error: 'Não foi possível abrir o navegador externo para autenticar no AniList.',
    };
  }
  return { started: true, redirectUri: MOBILE_ANILIST_REDIRECT_URI };
}

export function parseNativeOAuthCallbackUrl(rawUrl: string): ParsedNativeOAuthCallback | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'animix:' || parsed.hostname !== 'auth') {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    let provider: 'mal' | 'anilist' | null = null;
    if (cleanPath === '/callback/mal') provider = 'mal';
    if (cleanPath === '/callback/anilist') provider = 'anilist';
    if (!provider) return null;

    const searchParams = parsed.searchParams;
    const hashParams = new URLSearchParams(
      parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash,
    );

    const error =
      searchParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error_description') ||
      hashParams.get('error') ||
      undefined;

    const code = searchParams.get('code') || undefined;
    const state = searchParams.get('state') || hashParams.get('state') || undefined;
    const accessToken = hashParams.get('access_token') || searchParams.get('access_token') || undefined;
    const expiresRaw = hashParams.get('expires_in') || searchParams.get('expires_in');
    const expiresIn = expiresRaw && Number.isFinite(Number(expiresRaw)) ? Number(expiresRaw) : undefined;

    return {
      provider,
      code,
      state,
      accessToken,
      expiresIn,
      error,
    };
  } catch {
    return null;
  }
}

export async function fetchAniListProfileDirect(
  accessToken: string,
): Promise<{ username?: string; userId?: string }> {
  const meResp = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ query: '{ Viewer { id name } }' }),
  });
  if (meResp.status === 401 || meResp.status === 403) {
    throw new Error('ANILIST_EXPIRED');
  }
  if (!meResp.ok) {
    throw new Error('Falha ao validar sessão do AniList.');
  }
  const payload = (await meResp.json()) as {
    data?: { Viewer?: { id?: number; name?: string } };
  };
  const viewer = payload.data?.Viewer;
  if (!viewer?.name && typeof viewer?.id !== 'number') {
    throw new Error('ANILIST_EXPIRED');
  }
  return {
    username: viewer?.name,
    userId: typeof viewer?.id === 'number' ? String(viewer.id) : undefined,
  };
}

export async function fetchMalProfileDirect(
  accessToken: string,
): Promise<{ username?: string; userId?: string }> {
  const res = await nativeMalOAuthRequest({
    url: 'https://api.myanimelist.net/v2/users/@me',
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error('MAL_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(res.error || 'Falha ao consultar perfil do MyAnimeList.');
  }
  const data = JSON.parse(res.body) as { id?: number; name?: string };
  return {
    username: data.name,
    userId: typeof data.id === 'number' ? String(data.id) : undefined,
  };
}

export async function completeNativeOAuthCallback(
  callbackUrl: string,
): Promise<{ provider: 'mal' | 'anilist'; session: NativeTrackerSession }> {
  const parsed = parseNativeOAuthCallbackUrl(callbackUrl);
  if (!parsed) {
    throw new Error('Retorno OAuth inválido.');
  }
  if (parsed.error) {
    throw new Error(parsed.error);
  }

  if (parsed.provider === 'anilist') {
    const pending = consumeNativePendingOAuth('anilist');
    if (!pending) {
      throw new Error('Sessão de login do AniList expirada. Tente conectar novamente.');
    }
    if (!parsed.accessToken) {
      throw new Error('Token de acesso do AniList não retornado.');
    }

    const profile = await fetchAniListProfileDirect(parsed.accessToken);
    const session: NativeTrackerSession = {
      accessToken: parsed.accessToken,
      username: profile.username || 'AniList',
      userId: profile.userId,
      clientId: pending.clientId,
      expiresAt: parsed.expiresIn ? Date.now() + parsed.expiresIn * 1000 : undefined,
      connectedAt: Date.now(),
    };
    writeNativeSession('anilist', session);
    return { provider: 'anilist', session };
  }

  const pending = consumeNativePendingOAuth('mal');
  if (!pending || !pending.codeVerifier || !parsed.state || pending.state !== parsed.state) {
    throw new Error('Validação de segurança do MyAnimeList expirada. Tente conectar novamente.');
  }
  if (!parsed.code) {
    throw new Error('Código de autorização do MyAnimeList não recebido.');
  }

  const tokenRes = await nativeMalOAuthRequest({
    url: 'https://myanimelist.net/v1/oauth2/token',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      client_id: pending.clientId,
      grant_type: 'authorization_code',
      code: parsed.code,
      code_verifier: pending.codeVerifier,
      redirect_uri: MOBILE_MAL_REDIRECT_URI,
    }).toString(),
  });

  let tokenData: {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    message?: string;
  } = {};
  try {
    tokenData = JSON.parse(tokenRes.body || '{}') as typeof tokenData;
  } catch {
    throw new Error('Resposta inválida do servidor do MyAnimeList.');
  }

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.message ||
        tokenData.error ||
        tokenRes.error ||
        'Não foi possível autenticar no MyAnimeList (verifique se o app é do tipo "android").',
    );
  }

  let username = 'MyAnimeList';
  let userId: string | undefined;
  try {
    const profile = await fetchMalProfileDirect(tokenData.access_token);
    if (profile.username) username = profile.username;
    userId = profile.userId;
  } catch {
    // mantém conectado mesmo se a consulta opcional de perfil falhar
  }

  const session: NativeTrackerSession = {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    username,
    userId,
    clientId: pending.clientId,
    expiresAt: tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : undefined,
    connectedAt: Date.now(),
  };
  writeNativeSession('mal', session);
  return { provider: 'mal', session };
}

async function fetchMalLibraryDirect(accessToken: string): Promise<SyncedTrackerEntry[]> {
  const res = await nativeMalOAuthRequest({
    url: 'https://api.myanimelist.net/v2/users/@me/animelist?fields=list_status,media_type,num_episodes,start_season,mean,genres,main_picture&limit=500&nsfw=true',
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error('MAL_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(res.error || 'Falha ao buscar lista do MyAnimeList.');
  }
  const payload = JSON.parse(res.body || '{}') as { data?: MalAnimelistItemRaw[] };
  const normalized = normalizeMalListPayload(payload);
  return enrichMalEntriesWithAniList(normalized);
}

async function fetchAniListLibraryDirect(
  accessToken: string,
  userId?: string,
  username?: string,
): Promise<SyncedTrackerEntry[]> {
  const variables: Record<string, unknown> = {};
  if (userId && /^\d+$/.test(userId)) {
    variables.userId = Number(userId);
  } else if (username) {
    variables.userName = username;
  }
  const resp = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ query: ANILIST_LIST_GRAPHQL, variables }),
  });
  if (resp.status === 401 || resp.status === 403) {
    throw new Error('ANILIST_EXPIRED');
  }
  if (!resp.ok) {
    throw new Error('Falha ao buscar biblioteca do AniList.');
  }
  const payload = (await resp.json()) as {
    data?: { MediaListCollection?: { lists?: Array<{ entries?: AniListCollectionEntryRaw[] }> } };
  };
  return normalizeAniListPayload(payload);
}

async function fetchKitsuLibraryDirect(
  accessToken: string,
  userId?: string,
): Promise<SyncedTrackerEntry[]> {
  if (!userId) return [];
  const resp = await fetch(
    `https://kitsu.io/api/edge/library-entries?filter[userId]=${encodeURIComponent(userId)}&filter[kind]=anime&include=anime&page[limit]=200&sort=-progressed_at`,
    {
      headers: {
        Accept: 'application/vnd.api+json',
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
  if (resp.status === 401 || resp.status === 403) {
    throw new Error('KITSU_EXPIRED');
  }
  if (!resp.ok) {
    throw new Error('Falha ao buscar biblioteca do Kitsu.');
  }
  const payload = (await resp.json()) as KitsuLibraryPayloadRaw;
  return normalizeKitsuListPayload(payload);
}

export async function syncMalDirect(): Promise<{
  session: NativeTrackerSession;
  entries: SyncedTrackerEntry[];
}> {
  const existing = readNativeSession('mal');
  if (!existing) {
    throw new Error('Sessão do MyAnimeList não conectada.');
  }
  const runWithToken = async (tokenSession: NativeTrackerSession) => {
    const profile = await fetchMalProfileDirect(tokenSession.accessToken);
    const entries = await fetchMalLibraryDirect(tokenSession.accessToken);
    const updated: NativeTrackerSession = {
      ...tokenSession,
      username: profile.username || tokenSession.username,
      userId: profile.userId || tokenSession.userId,
      connectedAt: Date.now(),
    };
    writeNativeSession('mal', updated);
    return { session: updated, entries };
  };

  try {
    return await runWithToken(existing);
  } catch (err) {
    if (err instanceof Error && err.message === 'MAL_EXPIRED') {
      if (existing.refreshToken && existing.clientId) {
        try {
          const refreshRes = await nativeMalOAuthRequest({
            url: 'https://myanimelist.net/v1/oauth2/token',
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Accept: 'application/json',
            },
            body: new URLSearchParams({
              client_id: existing.clientId,
              grant_type: 'refresh_token',
              refresh_token: existing.refreshToken,
            }).toString(),
          });
          if (refreshRes.ok) {
            const refreshed = JSON.parse(refreshRes.body) as {
              access_token?: string;
              refresh_token?: string;
              expires_in?: number;
            };
            if (refreshed.access_token) {
              const refreshedSession: NativeTrackerSession = {
                ...existing,
                accessToken: refreshed.access_token,
                refreshToken: refreshed.refresh_token || existing.refreshToken,
                expiresAt: refreshed.expires_in
                  ? Date.now() + refreshed.expires_in * 1000
                  : existing.expiresAt,
              };
              return await runWithToken(refreshedSession);
            }
          }
        } catch {
          // cai para expiração abaixo
        }
      }
      writeNativeSession('mal', null);
      throw new Error('Sessão do MyAnimeList expirada. Conecte novamente.');
    }
    throw err;
  }
}

export async function syncAniListDirect(): Promise<{
  session: NativeTrackerSession;
  entries: SyncedTrackerEntry[];
}> {
  const existing = readNativeSession('anilist');
  if (!existing) {
    throw new Error('Sessão do AniList não conectada.');
  }
  try {
    const profile = await fetchAniListProfileDirect(existing.accessToken);
    const userId = profile.userId || existing.userId;
    const username = profile.username || existing.username;
    const entries = await fetchAniListLibraryDirect(existing.accessToken, userId, username);
    const updated: NativeTrackerSession = {
      ...existing,
      username,
      userId,
      connectedAt: Date.now(),
    };
    writeNativeSession('anilist', updated);
    return { session: updated, entries };
  } catch (err) {
    if (err instanceof Error && err.message === 'ANILIST_EXPIRED') {
      writeNativeSession('anilist', null);
      throw new Error('Sessão do AniList expirada. Conecte novamente.');
    }
    throw err;
  }
}

export async function fetchKitsuProfileDirect(
  accessToken: string,
): Promise<{ username?: string; userId?: string }> {
  const meResp = await fetch('https://kitsu.io/api/edge/users?filter[self]=true', {
    headers: {
      Accept: 'application/vnd.api+json',
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (meResp.status === 401 || meResp.status === 403) {
    throw new Error('KITSU_EXPIRED');
  }
  if (!meResp.ok) {
    throw new Error('Falha ao consultar perfil do Kitsu.');
  }
  const payload = (await meResp.json()) as {
    data?: Array<{ id?: string; attributes?: { name?: string; slug?: string } }>;
  };
  const user = payload.data?.[0];
  return {
    username: user?.attributes?.name || user?.attributes?.slug,
    userId: user?.id,
  };
}

export async function connectKitsuDirect(
  usernameInput: string,
  passwordInput: string,
): Promise<NativeTrackerSession> {
  const tokenResp = await fetch('https://kitsu.io/api/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      grant_type: 'password',
      username: usernameInput,
      password: passwordInput,
    }),
  });

  const tokenText = await tokenResp.text();
  let tokenData: {
    access_token?: string;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  } = {};
  try {
    tokenData = JSON.parse(tokenText) as typeof tokenData;
  } catch {
    throw new Error('Resposta inválida da API do Kitsu.');
  }

  if (!tokenResp.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || 'Usuário ou senha do Kitsu inválidos.');
  }

  let username = usernameInput;
  let userId: string | undefined;
  try {
    const profile = await fetchKitsuProfileDirect(tokenData.access_token);
    if (profile.username) username = profile.username;
    userId = profile.userId;
  } catch {
    // mantém nome informado se a consulta de perfil falhar
  }

  const session: NativeTrackerSession = {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    username,
    userId,
    connectedAt: Date.now(),
  };
  writeNativeKitsuSession(session);
  return session;
}

export async function syncKitsuDirect(): Promise<{
  session: NativeTrackerSession;
  entries: SyncedTrackerEntry[];
}> {
  const existing = readNativeKitsuSession();
  if (!existing) {
    throw new Error('Sessão do Kitsu não conectada.');
  }
  try {
    const profile = await fetchKitsuProfileDirect(existing.accessToken);
    const userId = profile.userId || existing.userId;
    const entries = await fetchKitsuLibraryDirect(existing.accessToken, userId);
    const updated: NativeTrackerSession = {
      ...existing,
      username: profile.username || existing.username,
      userId,
      connectedAt: Date.now(),
    };
    writeNativeKitsuSession(updated);
    return { session: updated, entries };
  } catch (err) {
    if (err instanceof Error && err.message === 'KITSU_EXPIRED') {
      writeNativeKitsuSession(null);
      throw new Error('Sessão do Kitsu expirada. Entre novamente para reconectar.');
    }
    throw err;
  }
}

export async function pushTrackerStatusUpdate(options: {
  provider: ProviderId;
  malId?: number;
  anilistId?: number;
  kitsuId?: string;
  status: LibraryStatus;
  progress?: number;
}): Promise<boolean> {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const { apiBase, hasBackend } = resolveTrackerApiBase(metaEnv?.['VITE_API_BASE_URL']);

  if (hasBackend) {
    try {
      const resp = await fetch(`${apiBase}/api/trackers/${options.provider}/push-status`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          malId: options.malId,
          anilistId: options.anilistId,
          kitsuId: options.kitsuId,
          status: options.status,
          progress: options.progress,
        }),
      });
      if (isJsonContentType(resp.headers?.get?.('content-type') ?? null)) {
        return resp.ok;
      }
    } catch {
      return false;
    }
  }

  const session = readNativeSession(options.provider);
  if (!session) return false;

  try {
    if (options.provider === 'mal' && options.malId) {
      const params = new URLSearchParams({
        status: mapLibraryStatusToRemote('mal', options.status),
      });
      if (options.progress !== undefined) {
        params.set('num_watched_episodes', String(Math.floor(options.progress)));
      }
      const res = await nativeMalOAuthRequest({
        url: `https://api.myanimelist.net/v2/anime/${options.malId}/my_list_status`,
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      return res.ok;
    }

    if (options.provider === 'anilist' && options.anilistId) {
      const resp = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify({
          query:
            'mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int) { SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress) { id status } }',
          variables: {
            mediaId: options.anilistId,
            status: mapLibraryStatusToRemote('anilist', options.status),
            ...(options.progress !== undefined ? { progress: Math.floor(options.progress) } : {}),
          },
        }),
      });
      return resp.ok;
    }

    if (options.provider === 'kitsu' && options.kitsuId && session.userId) {
      const existingResp = await fetch(
        `https://kitsu.io/api/edge/library-entries?filter[userId]=${encodeURIComponent(session.userId)}&filter[animeId]=${encodeURIComponent(options.kitsuId)}`,
        {
          headers: {
            Accept: 'application/vnd.api+json',
            Authorization: `Bearer ${session.accessToken}`,
          },
        },
      );
      const existingJson = (await existingResp.json()) as { data?: Array<{ id?: string }> };
      const existingId = existingJson.data?.[0]?.id;
      const attrs: Record<string, unknown> = {
        status: mapLibraryStatusToRemote('kitsu', options.status),
      };
      if (options.progress !== undefined) attrs.progress = Math.floor(options.progress);
      const writeResp = await fetch(
        existingId
          ? `https://kitsu.io/api/edge/library-entries/${encodeURIComponent(existingId)}`
          : 'https://kitsu.io/api/edge/library-entries',
        {
          method: existingId ? 'PATCH' : 'POST',
          headers: {
            'Content-Type': 'application/vnd.api+json',
            Accept: 'application/vnd.api+json',
            Authorization: `Bearer ${session.accessToken}`,
          },
          body: JSON.stringify(
            existingId
              ? { data: { id: existingId, type: 'libraryEntries', attributes: attrs } }
              : {
                  data: {
                    type: 'libraryEntries',
                    attributes: attrs,
                    relationships: {
                      anime: { data: { type: 'anime', id: options.kitsuId } },
                      user: { data: { type: 'users', id: session.userId } },
                    },
                  },
                },
          ),
        },
      );
      return writeResp.ok;
    }
  } catch {
    return false;
  }

  return false;
}
