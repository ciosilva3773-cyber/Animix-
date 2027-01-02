import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  removeProviderToken,
  renderOAuthCallbackHtml,
  upsertProviderToken,
  type OAuthProvider,
  type TrackerProvider,
} from './server/oauthHelpers.ts';
import {
  APP_RELEASE,
  compareSemver,
  isRemoteReleaseNewer,
  parseExplicitVersionCode,
  parseReleaseNotes,
  resolveRemoteVersionCode,
  type VersionCheckResponse,
} from './src/data/appVersion.ts';
import {
  attachWatchPartyWebSocket,
  registerWatchPartyRoutes,
} from './server/watchPartyServer.ts';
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
} from './src/services/trackerLibraryNormalizer.ts';
import type { LibraryStatus, SyncedTrackerEntry } from './src/types/nuvio.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function isOAuthProvider(value: string): value is OAuthProvider {
  return value === 'mal' || value === 'anilist';
}

function isTrackerProvider(value: string): value is TrackerProvider {
  return value === 'mal' || value === 'anilist' || value === 'kitsu';
}

function getProviderConfig(provider: OAuthProvider) {
  if (provider === 'mal') {
    return {
      clientId: (process.env['MAL_CLIENT_ID'] || '').trim(),
      clientSecret: (process.env['MAL_CLIENT_SECRET'] || '').trim(),
      authorizeUrl: 'https://myanimelist.net/v1/oauth2/authorize',
      tokenUrl: 'https://myanimelist.net/v1/oauth2/token',
      requiredEnv: ['MAL_CLIENT_ID', 'MAL_CLIENT_SECRET'],
    };
  }
  return {
    clientId: (process.env['ANILIST_CLIENT_ID'] || '').trim(),
    clientSecret: (process.env['ANILIST_CLIENT_SECRET'] || '').trim(),
    authorizeUrl: 'https://anilist.co/api/v2/oauth/authorize',
    tokenUrl: 'https://anilist.co/api/v2/oauth/token',
    requiredEnv: ['ANILIST_CLIENT_ID', 'ANILIST_CLIENT_SECRET'],
  };
}

async function fetchMalProfile(accessToken: string): Promise<{ username?: string; userId?: string }> {
  const meResp = await fetch('https://api.myanimelist.net/v2/users/@me', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!meResp.ok) throw new Error('Sessão MyAnimeList expirada.');
  const data = (await meResp.json()) as { id?: number; name?: string };
  return {
    username: data.name,
    userId: typeof data.id === 'number' ? String(data.id) : undefined,
  };
}

async function fetchAniListProfile(accessToken: string): Promise<{ username?: string; userId?: string }> {
  const meResp = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ query: '{ Viewer { id name } }' }),
    signal: AbortSignal.timeout(8000),
  });
  if (!meResp.ok) throw new Error('Sessão AniList expirada.');
  const payload = (await meResp.json()) as {
    data?: { Viewer?: { id?: number; name?: string } };
  };
  const viewer = payload.data?.Viewer;
  return {
    username: viewer?.name,
    userId: typeof viewer?.id === 'number' ? String(viewer.id) : undefined,
  };
}

async function fetchKitsuProfile(accessToken: string): Promise<{ username?: string; userId?: string }> {
  const meResp = await fetch('https://kitsu.io/api/edge/users?filter[self]=true', {
    headers: {
      Accept: 'application/vnd.api+json',
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!meResp.ok) throw new Error('Sessão Kitsu expirada.');
  const payload = (await meResp.json()) as {
    data?: Array<{ id?: string; attributes?: { name?: string; slug?: string } }>;
  };
  const user = payload.data?.[0];
  return {
    username: user?.attributes?.name || user?.attributes?.slug,
    userId: user?.id,
  };
}

// Status real de configuração e conexão para MyAnimeList, AniList e Kitsu
app.get('/api/trackers/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);

  const malCfg = getProviderConfig('mal');
  const anilistCfg = getProviderConfig('anilist');

  const malToken = session?.providers.mal;
  const anilistToken = session?.providers.anilist;
  const kitsuToken = session?.providers.kitsu;

  res.json({
    mal: {
      configured: Boolean(malCfg.clientId && malCfg.clientSecret),
      connected: Boolean(malToken),
      username: malToken?.username || null,
      connectedAt: malToken?.connectedAt || null,
      redirectUri: getRedirectUri('mal'),
      requiredEnv: malCfg.requiredEnv,
    },
    anilist: {
      configured: Boolean(anilistCfg.clientId && anilistCfg.clientSecret),
      connected: Boolean(anilistToken),
      username: anilistToken?.username || null,
      connectedAt: anilistToken?.connectedAt || null,
      redirectUri: getRedirectUri('anilist'),
      requiredEnv: anilistCfg.requiredEnv,
    },
    kitsu: {
      configured: true,
      connected: Boolean(kitsuToken),
      username: kitsuToken?.username || null,
      connectedAt: kitsuToken?.connectedAt || null,
      redirectUri: null,
      requiredEnv: [],
    },
  });
});

// Gera a URL de autorização oficial do provedor (popup direto no provedor)
app.get('/api/auth/url/:provider', (req, res) => {
  const rawProvider = String(req.params['provider'] || '').toLowerCase();
  if (!isOAuthProvider(rawProvider)) {
    res.status(400).json({ error: 'Provedor OAuth inválido.' });
    return;
  }

  const cfg = getProviderConfig(rawProvider);
  if (!cfg.clientId || !cfg.clientSecret) {
    res.status(400).json({
      code: 'NOT_CONFIGURED',
      error: `Configure ${cfg.requiredEnv.join(' e ')} nos Secrets do ambiente.`,
      requiredEnv: cfg.requiredEnv,
      redirectUri: getRedirectUri(rawProvider),
    });
    return;
  }

  const { state, nonce, codeVerifier } = createOAuthState(rawProvider);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: getRedirectUri(rawProvider),
    state,
  });
  if (rawProvider === 'mal' && codeVerifier) {
    params.set('code_challenge', codeVerifier);
    params.set('code_challenge_method', 'plain');
  }

  res.json({ url: `${cfg.authorizeUrl}?${params.toString()}` });
});

// Callback OAuth (registrado com e sem barra final)
app.get(['/auth/callback/:provider', '/auth/callback/:provider/'], async (req, res) => {
  const rawProvider = String(req.params['provider'] || '').toLowerCase();
  if (!isOAuthProvider(rawProvider)) {
    res.status(400).type('html').send(renderOAuthCallbackHtml('mal', false, 'Provedor inválido.'));
    return;
  }

  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const consumed = consumeOAuthState(rawProvider, state, stateNonce);
  if (error || !code || !consumed.valid) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(rawProvider, false, error || 'Estado OAuth inválido ou expirado.'));
    return;
  }

  const cfg = getProviderConfig(rawProvider);
  if (!cfg.clientId || !cfg.clientSecret) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(rawProvider, false, 'Credenciais OAuth não configuradas no servidor.'));
    return;
  }

  try {
    let tokenResp: Response;
    if (rawProvider === 'mal') {
      const formBody = new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri('mal'),
      });
      if (consumed.codeVerifier) {
        formBody.set('code_verifier', consumed.codeVerifier);
      }
      tokenResp = await fetch(cfg.tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: formBody,
        signal: AbortSignal.timeout(10000),
      });
    } else {
      tokenResp = await fetch(cfg.tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          redirect_uri: getRedirectUri('anilist'),
          code,
        }),
        signal: AbortSignal.timeout(10000),
      });
    }

    const tokenText = await tokenResp.text();
    let tokenData: {
      access_token?: string;
      refresh_token?: string;
      error?: string;
      error_description?: string;
      message?: string;
    } = {};
    try {
      tokenData = JSON.parse(tokenText) as typeof tokenData;
    } catch {
      throw new Error('Resposta inválida do servidor de autenticação.');
    }

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(
        tokenData.error_description || tokenData.message || tokenData.error || 'Falha ao trocar o código OAuth.',
      );
    }

    let username: string | undefined;
    let userId: string | undefined;
    try {
      const profile =
        rawProvider === 'mal'
          ? await fetchMalProfile(tokenData.access_token)
          : await fetchAniListProfile(tokenData.access_token);
      username = profile.username;
      userId = profile.userId;
    } catch {
      // mantém conectado mesmo se o perfil opcional falhar
    }

    const prevSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionId = upsertProviderToken(prevSid, rawProvider, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      username,
      userId,
      connectedAt: Date.now(),
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(rawProvider, true));
  } catch (err) {
    console.error(`OAuth callback error (${rawProvider}):`, err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(rawProvider, false, 'Não foi possível finalizar a conexão.'));
  }
});

// Conectar Kitsu via proxy server-side (OAuth2 password grant oficial do Kitsu; senha nunca é armazenada)
app.post('/api/trackers/kitsu/connect', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origem não autorizada.' });
    return;
  }

  const body = (req.body ?? {}) as { username?: unknown; password?: unknown };
  const usernameInput = typeof body.username === 'string' ? body.username.trim() : '';
  const passwordInput = typeof body.password === 'string' ? body.password : '';

  if (!usernameInput || !passwordInput || usernameInput.length > 200 || passwordInput.length > 300) {
    res.status(400).json({ error: 'Informe seu e-mail ou usuário e senha do Kitsu.' });
    return;
  }

  try {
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
      signal: AbortSignal.timeout(10000),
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
      res.status(400).json({
        error: tokenData.error_description || 'Usuário ou senha do Kitsu inválidos.',
      });
      return;
    }

    let username = usernameInput;
    let userId: string | undefined;
    try {
      const profile = await fetchKitsuProfile(tokenData.access_token);
      if (profile.username) username = profile.username;
      userId = profile.userId;
    } catch {
      // fallback para nome informado
    }

    const prevSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionId = upsertProviderToken(prevSid, 'kitsu', {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      username,
      userId,
      connectedAt: Date.now(),
    });
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.json({ connected: true, username });
  } catch {
    res.status(500).json({ error: 'Não foi possível conectar ao Kitsu agora.' });
  }
});

// Desconectar provedor
app.post('/api/trackers/:provider/disconnect', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origem não autorizada.' });
    return;
  }

  const rawProvider = String(req.params['provider'] || '').toLowerCase();
  if (!isTrackerProvider(rawProvider)) {
    res.status(400).json({ error: 'Provedor inválido.' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const shouldClearCookie = removeProviderToken(sid, rawProvider);
  if (shouldClearCookie) {
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  }
  res.json({ ok: true });
});

async function fetchMalLibraryServer(accessToken: string): Promise<SyncedTrackerEntry[]> {
  const resp = await fetch(
    'https://api.myanimelist.net/v2/users/@me/animelist?fields=list_status,media_type,num_episodes,start_season,mean,genres,main_picture&limit=500&nsfw=true',
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!resp.ok) throw new Error('Falha ao buscar lista do MyAnimeList.');
  const payload = (await resp.json()) as { data?: MalAnimelistItemRaw[] };
  const normalized = normalizeMalListPayload(payload);
  return enrichMalEntriesWithAniList(normalized);
}

async function fetchAniListLibraryServer(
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
    signal: AbortSignal.timeout(12000),
  });
  if (!resp.ok) throw new Error('Falha ao buscar lista do AniList.');
  const payload = (await resp.json()) as {
    data?: { MediaListCollection?: { lists?: Array<{ entries?: AniListCollectionEntryRaw[] }> } };
  };
  return normalizeAniListPayload(payload);
}

async function fetchKitsuLibraryServer(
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
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!resp.ok) throw new Error('Falha ao buscar biblioteca do Kitsu.');
  const payload = (await resp.json()) as KitsuLibraryPayloadRaw;
  return normalizeKitsuListPayload(payload);
}

// Sincroniza perfil + biblioteca real de animes do provedor conectado
app.post('/api/trackers/:provider/sync', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origem não autorizada.' });
    return;
  }

  const rawProvider = String(req.params['provider'] || '').toLowerCase();
  if (!isTrackerProvider(rawProvider)) {
    res.status(400).json({ error: 'Provedor inválido.' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  const entry = session?.providers[rawProvider];
  if (!entry) {
    res.status(401).json({ error: 'Serviço não conectado.' });
    return;
  }

  try {
    const profile =
      rawProvider === 'mal'
        ? await fetchMalProfile(entry.accessToken)
        : rawProvider === 'anilist'
          ? await fetchAniListProfile(entry.accessToken)
          : await fetchKitsuProfile(entry.accessToken);

    const username = profile.username || entry.username;
    const userId = profile.userId || entry.userId;
    upsertProviderToken(sid, rawProvider, {
      ...entry,
      username,
      userId,
    });

    const entries =
      rawProvider === 'mal'
        ? await fetchMalLibraryServer(entry.accessToken)
        : rawProvider === 'anilist'
          ? await fetchAniListLibraryServer(entry.accessToken, userId, username)
          : await fetchKitsuLibraryServer(entry.accessToken, userId);

    res.json({ ok: true, username, syncedAt: Date.now(), entries });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Falha ao sincronizar com o serviço.',
    });
  }
});

// Envia atualização de status/episódio do Animix para o provedor conectado
app.post('/api/trackers/:provider/push-status', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origem não autorizada.' });
    return;
  }

  const rawProvider = String(req.params['provider'] || '').toLowerCase();
  if (!isTrackerProvider(rawProvider)) {
    res.status(400).json({ error: 'Provedor inválido.' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  const entry = session?.providers[rawProvider];
  if (!entry) {
    res.status(401).json({ error: 'Serviço não conectado.' });
    return;
  }

  const body = (req.body ?? {}) as {
    malId?: unknown;
    anilistId?: unknown;
    kitsuId?: unknown;
    status?: unknown;
    progress?: unknown;
  };
  const statusStr = typeof body.status === 'string' ? body.status : '';
  if (statusStr !== 'plan_to_watch' && statusStr !== 'watching' && statusStr !== 'completed') {
    res.status(400).json({ error: 'Status inválido.' });
    return;
  }
  const status = statusStr as LibraryStatus;
  const progress =
    typeof body.progress === 'number' && Number.isFinite(body.progress) && body.progress >= 0
      ? Math.floor(body.progress)
      : undefined;

  try {
    if (rawProvider === 'mal') {
      const malId = Number(body.malId);
      if (!Number.isFinite(malId) || malId <= 0) {
        res.status(400).json({ error: 'ID do MyAnimeList não disponível.' });
        return;
      }
      const params = new URLSearchParams({
        status: mapLibraryStatusToRemote('mal', status),
      });
      if (progress !== undefined) params.set('num_watched_episodes', String(progress));
      const malResp = await fetch(`https://api.myanimelist.net/v2/anime/${malId}/my_list_status`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${entry.accessToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params,
        signal: AbortSignal.timeout(10000),
      });
      if (!malResp.ok) throw new Error('Falha ao atualizar lista no MyAnimeList.');
      res.json({ ok: true });
      return;
    }

    if (rawProvider === 'anilist') {
      const mediaId = Number(body.anilistId);
      if (!Number.isFinite(mediaId) || mediaId <= 0) {
        res.status(400).json({ error: 'ID do AniList não disponível.' });
        return;
      }
      const aniResp = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${entry.accessToken}`,
        },
        body: JSON.stringify({
          query:
            'mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int) { SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress) { id status progress } }',
          variables: {
            mediaId,
            status: mapLibraryStatusToRemote('anilist', status),
            ...(progress !== undefined ? { progress } : {}),
          },
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!aniResp.ok) throw new Error('Falha ao atualizar lista no AniList.');
      res.json({ ok: true });
      return;
    }

    const kitsuAnimeId = typeof body.kitsuId === 'string' ? body.kitsuId.trim() : '';
    const userId = entry.userId;
    if (!kitsuAnimeId || !userId) {
      res.status(400).json({ error: 'ID do Kitsu não disponível.' });
      return;
    }
    const existingResp = await fetch(
      `https://kitsu.io/api/edge/library-entries?filter[userId]=${encodeURIComponent(userId)}&filter[animeId]=${encodeURIComponent(kitsuAnimeId)}`,
      {
        headers: {
          Accept: 'application/vnd.api+json',
          Authorization: `Bearer ${entry.accessToken}`,
        },
        signal: AbortSignal.timeout(10000),
      },
    );
    const existingJson = (await existingResp.json()) as { data?: Array<{ id?: string }> };
    const existingEntryId = existingJson.data?.[0]?.id;
    const attrs: Record<string, unknown> = {
      status: mapLibraryStatusToRemote('kitsu', status),
    };
    if (progress !== undefined) attrs.progress = progress;

    const writeResp = await fetch(
      existingEntryId
        ? `https://kitsu.io/api/edge/library-entries/${encodeURIComponent(existingEntryId)}`
        : 'https://kitsu.io/api/edge/library-entries',
      {
        method: existingEntryId ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/vnd.api+json',
          Accept: 'application/vnd.api+json',
          Authorization: `Bearer ${entry.accessToken}`,
        },
        body: JSON.stringify(
          existingEntryId
            ? { data: { id: existingEntryId, type: 'libraryEntries', attributes: attrs } }
            : {
                data: {
                  type: 'libraryEntries',
                  attributes: attrs,
                  relationships: {
                    anime: { data: { type: 'anime', id: kitsuAnimeId } },
                    user: { data: { type: 'users', id: userId } },
                  },
                },
              },
        ),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!writeResp.ok) throw new Error('Falha ao atualizar biblioteca no Kitsu.');
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Falha ao enviar atualização ao serviço.',
    });
  }
});

const VERSION_CACHE = new Map<string, { expiresAt: number; payload: VersionCheckResponse }>();
const GITHUB_REPO_RE = /^[a-zA-Z0-9_.-]{1,60}\/[a-zA-Z0-9_.-]{1,80}$/;

app.get('/api/app/version', async (req, res) => {
  const queryRepo = typeof req.query['repo'] === 'string' ? req.query['repo'].trim() : '';
  const envRepo = (process.env['ANIMIX_GITHUB_REPO'] || '').trim();
  const manifestUrl = (process.env['ANIMIX_UPDATE_MANIFEST_URL'] || '').trim();
  const forceRefresh = req.query['force'] === '1';

  const activeRepo = queryRepo || envRepo;
  if (queryRepo && !GITHUB_REPO_RE.test(queryRepo)) {
    res.status(400).json({ error: 'Formato de repositório inválido. Use usuario/repositorio.' });
    return;
  }

  const basePayload: VersionCheckResponse = {
    checkedAt: Date.now(),
    currentVersion: APP_RELEASE.version,
    currentVersionCode: APP_RELEASE.versionCode,
    appId: APP_RELEASE.appId,
    channel: APP_RELEASE.channel,
    source: 'local',
    githubRepo: activeRepo && GITHUB_REPO_RE.test(activeRepo) ? activeRepo : null,
    remoteVersion: APP_RELEASE.version,
    remoteVersionCode: APP_RELEASE.versionCode,
    hasUpdate: false,
    apkUrl: null,
    apkFileName: null,
    apkSizeBytes: null,
    releaseUrl: null,
    publishedAt: APP_RELEASE.releaseDate,
    notes: APP_RELEASE.changelog,
  };

  const cacheKey = manifestUrl ? `manifest:${manifestUrl}` : activeRepo ? `gh:${activeRepo}` : 'local';
  const cached = !forceRefresh ? VERSION_CACHE.get(cacheKey) : undefined;
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ ...cached.payload, checkedAt: Date.now() });
    return;
  }

  try {
    if (manifestUrl && manifestUrl.startsWith('https://')) {
      const resp = await fetch(manifestUrl, { signal: AbortSignal.timeout(8000) });
      if (!resp.ok) throw new Error(`Manifesto remoto retornou HTTP ${resp.status}.`);
      const remote = (await resp.json()) as {
        version?: string;
        versionCode?: number;
        apkUrl?: string | null;
        apkFileName?: string | null;
        apkSizeBytes?: number | null;
        releaseUrl?: string | null;
        publishedAt?: string | null;
        notes?: string[];
      };
      const remoteVer = (remote.version || APP_RELEASE.version).replace(/^v/i, '');
      const explicitRemoteCode =
        typeof remote.versionCode === 'number' && Number.isFinite(remote.versionCode)
          ? remote.versionCode
          : null;
      const remoteCode = resolveRemoteVersionCode(remoteVer, explicitRemoteCode);
      const hasUpdate = isRemoteReleaseNewer(remoteVer, explicitRemoteCode);

      const effectiveRemoteVer = hasUpdate ? remoteVer : APP_RELEASE.version;
      const effectiveRemoteCode = hasUpdate ? remoteCode : APP_RELEASE.versionCode;
      const effectiveApkUrl = hasUpdate
        ? remote.apkUrl ?? null
        : activeRepo
          ? `https://github.com/${activeRepo}/releases/download/v${APP_RELEASE.version}/Animix-v${APP_RELEASE.version}.apk`
          : null;
      const effectiveApkFileName = hasUpdate
        ? remote.apkFileName ?? null
        : `Animix-v${APP_RELEASE.version}.apk`;

      const payload: VersionCheckResponse = {
        ...basePayload,
        source: 'manifest',
        remoteVersion: effectiveRemoteVer,
        remoteVersionCode: effectiveRemoteCode,
        hasUpdate,
        apkUrl: effectiveApkUrl,
        apkFileName: effectiveApkFileName,
        apkSizeBytes: hasUpdate ? remote.apkSizeBytes ?? null : null,
        releaseUrl: remote.releaseUrl ?? null,
        publishedAt: remote.publishedAt ?? APP_RELEASE.releaseDate,
        notes:
          hasUpdate && Array.isArray(remote.notes) && remote.notes.length > 0
            ? remote.notes
            : APP_RELEASE.changelog,
      };
      VERSION_CACHE.set(cacheKey, { expiresAt: Date.now() + 5 * 60 * 1000, payload });
      res.json(payload);
      return;
    }

    if (activeRepo && GITHUB_REPO_RE.test(activeRepo)) {
      const ghResp = await fetch(`https://api.github.com/repos/${activeRepo}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Animix-Updater/1.0',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (ghResp.status === 404) {
        const payload: VersionCheckResponse = {
          ...basePayload,
          source: 'github',
          releaseUrl: `https://github.com/${activeRepo}/releases`,
          notes: APP_RELEASE.changelog,
        };
        res.json(payload);
        return;
      }
      if (!ghResp.ok) {
        throw new Error(`GitHub Releases retornou HTTP ${ghResp.status}.`);
      }

      const rel = (await ghResp.json()) as {
        tag_name?: string;
        html_url?: string;
        published_at?: string;
        body?: string;
        assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
      };
      const remoteVer = (rel.tag_name || APP_RELEASE.version).replace(/^v/i, '');
      const apkAsset = (rel.assets ?? []).find((a) =>
        (a.name || '').toLowerCase().endsWith('.apk'),
      );
      const explicitRemoteCode = parseExplicitVersionCode(rel.body || '');
      const remoteCode = resolveRemoteVersionCode(remoteVer, explicitRemoteCode);
      const hasUpdate = isRemoteReleaseNewer(remoteVer, explicitRemoteCode);
      const notes = parseReleaseNotes(rel.body || '', APP_RELEASE.changelog);

      const effectiveRemoteVer = hasUpdate ? remoteVer : APP_RELEASE.version;
      const effectiveRemoteCode = hasUpdate ? remoteCode : APP_RELEASE.versionCode;
      const effectiveApkUrl = hasUpdate
        ? apkAsset?.browser_download_url ?? null
        : `https://github.com/${activeRepo}/releases/download/v${APP_RELEASE.version}/Animix-v${APP_RELEASE.version}.apk`;
      const effectiveApkFileName = hasUpdate
        ? apkAsset?.name ?? null
        : `Animix-v${APP_RELEASE.version}.apk`;
      const effectiveNotes = hasUpdate ? notes : APP_RELEASE.changelog;

      const payload: VersionCheckResponse = {
        ...basePayload,
        source: 'github',
        remoteVersion: effectiveRemoteVer,
        remoteVersionCode: effectiveRemoteCode,
        hasUpdate,
        apkUrl: effectiveApkUrl,
        apkFileName: effectiveApkFileName,
        apkSizeBytes: hasUpdate && typeof apkAsset?.size === 'number' ? apkAsset.size : null,
        releaseUrl: rel.html_url ?? `https://github.com/${activeRepo}/releases`,
        publishedAt: rel.published_at ?? APP_RELEASE.releaseDate,
        notes: effectiveNotes,
      };
      VERSION_CACHE.set(cacheKey, { expiresAt: Date.now() + 5 * 60 * 1000, payload });
      res.json(payload);
      return;
    }

    res.json(basePayload);
  } catch (err) {
    res.json({
      ...basePayload,
      error: err instanceof Error ? err.message : 'Não foi possível verificar atualizações remotas.',
    });
  }
});

registerWatchPartyRoutes(app);

async function startServer() {
  if (!isProduction) {
    // Desativa e limpa qualquer Service Worker antigo já instalado no navegador/WebView de preview
    app.get(['/dev-sw.js', '/sw.js'], (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      res.type('application/javascript').send(
        `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {}
    try {
      await self.registration.unregister();
    } catch {}
    try {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((client) => client.navigate(client.url));
    } catch {}
  })());
});`,
      );
    });

    app.use((req, res, next) => {
      if (
        req.path === '/' ||
        req.path === '/index.html' ||
        req.path === '/manifest.webmanifest'
      ) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      next();
    });

    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachWatchPartyWebSocket(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Animix server running on port ${PORT}`);
  });
}

void startServer();
