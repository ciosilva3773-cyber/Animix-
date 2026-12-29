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
  return value === 'trakt' || value === 'simkl';
}

function isTrackerProvider(value: string): value is TrackerProvider {
  return value === 'trakt' || value === 'simkl' || value === 'mdblist';
}

function getProviderConfig(provider: OAuthProvider) {
  if (provider === 'trakt') {
    return {
      clientId: (process.env['TRAKT_CLIENT_ID'] || '').trim(),
      clientSecret: (process.env['TRAKT_CLIENT_SECRET'] || '').trim(),
      authorizeUrl: 'https://trakt.tv/oauth/authorize',
      tokenUrl: 'https://api.trakt.tv/oauth/token',
      requiredEnv: ['TRAKT_CLIENT_ID', 'TRAKT_CLIENT_SECRET'],
    };
  }
  return {
    clientId: (process.env['SIMKL_CLIENT_ID'] || '').trim(),
    clientSecret: (process.env['SIMKL_CLIENT_SECRET'] || '').trim(),
    authorizeUrl: 'https://simkl.com/oauth/authorize',
    tokenUrl: 'https://api.simkl.com/oauth/token',
    requiredEnv: ['SIMKL_CLIENT_ID', 'SIMKL_CLIENT_SECRET'],
  };
}

// Status real de configuração e conexão para Trakt, Simkl e MDBList
app.get('/api/trackers/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);

  const traktCfg = getProviderConfig('trakt');
  const simklCfg = getProviderConfig('simkl');
  const mdblistKey = (process.env['MDBLIST_API_KEY'] || '').trim();

  const traktToken = session?.providers.trakt;
  const simklToken = session?.providers.simkl;
  const mdblistToken = session?.providers.mdblist;

  res.json({
    trakt: {
      configured: Boolean(traktCfg.clientId && traktCfg.clientSecret),
      connected: Boolean(traktToken),
      username: traktToken?.username || null,
      connectedAt: traktToken?.connectedAt || null,
      redirectUri: getRedirectUri('trakt'),
      requiredEnv: traktCfg.requiredEnv,
    },
    simkl: {
      configured: Boolean(simklCfg.clientId && simklCfg.clientSecret),
      connected: Boolean(simklToken),
      username: simklToken?.username || null,
      connectedAt: simklToken?.connectedAt || null,
      redirectUri: getRedirectUri('simkl'),
      requiredEnv: simklCfg.requiredEnv,
    },
    mdblist: {
      configured: Boolean(mdblistKey),
      connected: Boolean(mdblistToken),
      username: mdblistToken?.username || null,
      connectedAt: mdblistToken?.connectedAt || null,
      redirectUri: null,
      requiredEnv: ['MDBLIST_API_KEY'],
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

  const { state, nonce } = createOAuthState(rawProvider);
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

  res.json({ url: `${cfg.authorizeUrl}?${params.toString()}` });
});

// Callback OAuth (registrado com e sem barra final)
app.get(['/auth/callback/:provider', '/auth/callback/:provider/'], async (req, res) => {
  const rawProvider = String(req.params['provider'] || '').toLowerCase();
  if (!isOAuthProvider(rawProvider)) {
    res.status(400).type('html').send(renderOAuthCallbackHtml('trakt', false, 'Provedor inválido.'));
    return;
  }

  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(rawProvider, state, stateNonce)) {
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
    const tokenResp = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(rawProvider === 'trakt'
          ? { 'trakt-api-version': '2', 'trakt-api-key': cfg.clientId }
          : { 'simkl-api-key': cfg.clientId }),
      },
      body: JSON.stringify({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: getRedirectUri(rawProvider),
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(10000),
    });

    const tokenText = await tokenResp.text();
    let tokenData: { access_token?: string; refresh_token?: string; error?: string; error_description?: string } = {};
    try {
      tokenData = JSON.parse(tokenText) as typeof tokenData;
    } catch {
      throw new Error('Resposta inválida do servidor de autenticação.');
    }

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Falha ao trocar o código OAuth.');
    }

    // Busca nome de usuário real da conta conectada
    let username: string | undefined;
    try {
      if (rawProvider === 'trakt') {
        const meResp = await fetch('https://api.trakt.tv/users/settings', {
          headers: {
            'Content-Type': 'application/json',
            'trakt-api-version': '2',
            'trakt-api-key': cfg.clientId,
            Authorization: `Bearer ${tokenData.access_token}`,
          },
          signal: AbortSignal.timeout(7000),
        });
        if (meResp.ok) {
          const meData = (await meResp.json()) as { user?: { username?: string } };
          username = meData.user?.username;
        }
      } else {
        const meResp = await fetch('https://api.simkl.com/users/settings', {
          headers: {
            'Content-Type': 'application/json',
            'simkl-api-key': cfg.clientId,
            Authorization: `Bearer ${tokenData.access_token}`,
          },
          signal: AbortSignal.timeout(7000),
        });
        if (meResp.ok) {
          const meData = (await meResp.json()) as { user?: { name?: string } };
          username = meData.user?.name;
        }
      }
    } catch {
      // mantém conectado mesmo se o perfil opcional falhar
    }

    const prevSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionId = upsertProviderToken(prevSid, rawProvider, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      username,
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

// Conectar MDBList via chave configurada no servidor (MDBLIST_API_KEY)
app.post('/api/trackers/mdblist/connect', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origem não autorizada.' });
    return;
  }

  const apiKey = (process.env['MDBLIST_API_KEY'] || '').trim();
  if (!apiKey) {
    res.status(400).json({
      code: 'NOT_CONFIGURED',
      error: 'Configure MDBLIST_API_KEY nos Secrets do ambiente.',
      requiredEnv: ['MDBLIST_API_KEY'],
    });
    return;
  }

  try {
    const checkResp = await fetch(
      `https://api.mdblist.com/user?apikey=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!checkResp.ok) {
      res.status(400).json({ error: 'Chave MDBLIST_API_KEY recusada pela API do MDBList.' });
      return;
    }
    const userData = (await checkResp.json()) as { username?: string };
    const prevSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionId = upsertProviderToken(prevSid, 'mdblist', {
      accessToken: apiKey,
      username: userData.username || 'MDBList',
      connectedAt: Date.now(),
    });
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.json({ connected: true, username: userData.username || 'MDBList' });
  } catch {
    res.status(500).json({ error: 'Não foi possível validar sua conta MDBList agora.' });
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

// Valida e sincroniza metadados básicos da sessão real conectada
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
    if (rawProvider === 'trakt') {
      const cfg = getProviderConfig('trakt');
      const meResp = await fetch('https://api.trakt.tv/users/settings', {
        headers: {
          'Content-Type': 'application/json',
          'trakt-api-version': '2',
          'trakt-api-key': cfg.clientId,
          Authorization: `Bearer ${entry.accessToken}`,
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!meResp.ok) throw new Error('Sessão Trakt expirada.');
      const data = (await meResp.json()) as { user?: { username?: string } };
      res.json({ ok: true, username: data.user?.username || entry.username, syncedAt: Date.now() });
      return;
    }

    if (rawProvider === 'simkl') {
      const cfg = getProviderConfig('simkl');
      const meResp = await fetch('https://api.simkl.com/users/settings', {
        headers: {
          'Content-Type': 'application/json',
          'simkl-api-key': cfg.clientId,
          Authorization: `Bearer ${entry.accessToken}`,
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!meResp.ok) throw new Error('Sessão Simkl expirada.');
      const data = (await meResp.json()) as { user?: { name?: string } };
      res.json({ ok: true, username: data.user?.name || entry.username, syncedAt: Date.now() });
      return;
    }

    const meResp = await fetch(
      `https://api.mdblist.com/user?apikey=${encodeURIComponent(entry.accessToken)}`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!meResp.ok) throw new Error('Chave MDBList inválida.');
    const data = (await meResp.json()) as { username?: string };
    res.json({ ok: true, username: data.username || entry.username, syncedAt: Date.now() });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Falha ao sincronizar com o serviço.',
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

      const payload: VersionCheckResponse = {
        ...basePayload,
        source: 'manifest',
        remoteVersion: remoteVer,
        remoteVersionCode: remoteCode,
        hasUpdate,
        apkUrl: remote.apkUrl ?? null,
        apkFileName: remote.apkFileName ?? null,
        apkSizeBytes: remote.apkSizeBytes ?? null,
        releaseUrl: remote.releaseUrl ?? null,
        publishedAt: remote.publishedAt ?? APP_RELEASE.releaseDate,
        notes: Array.isArray(remote.notes) && remote.notes.length > 0 ? remote.notes : APP_RELEASE.changelog,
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

      const payload: VersionCheckResponse = {
        ...basePayload,
        source: 'github',
        remoteVersion: remoteVer,
        remoteVersionCode: remoteCode,
        hasUpdate,
        apkUrl: apkAsset?.browser_download_url ?? null,
        apkFileName: apkAsset?.name ?? null,
        apkSizeBytes: typeof apkAsset?.size === 'number' ? apkAsset.size : null,
        releaseUrl: rel.html_url ?? `https://github.com/${activeRepo}/releases`,
        publishedAt: rel.published_at ?? APP_RELEASE.releaseDate,
        notes,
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
