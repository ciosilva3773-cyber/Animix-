import crypto from 'node:crypto';

export type TrackerProvider = 'mal' | 'anilist' | 'kitsu';
export type OAuthProvider = 'mal' | 'anilist';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  provider: OAuthProvider;
  nonceHash: string;
  codeVerifier?: string;
  expiresAt: number;
}

export interface ProviderTokenEntry {
  accessToken: string;
  refreshToken?: string;
  username?: string;
  userId?: string;
  connectedAt: number;
}

interface SessionEntry {
  providers: Partial<Record<TrackerProvider, ProviderTokenEntry>>;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __animixOAuthPendingStates?: Map<string, PendingStateEntry>;
  __animixTrackerSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__animixOAuthPendingStates ??= new Map());
const sessions = (globalStore.__animixTrackerSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'animix_tracker_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getRedirectUri(provider: OAuthProvider): string {
  return `${getAppUrl()}/auth/callback/${provider}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function generatePkceVerifier(): string {
  // 43-128 URL-safe characters as required by MAL OAuth 2.0 plain PKCE
  return crypto.randomBytes(48).toString('base64url');
}

export function createOAuthState(provider: OAuthProvider): {
  state: string;
  nonce: string;
  codeVerifier?: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = provider === 'mal' ? generatePkceVerifier() : undefined;
  pendingStates.set(state, {
    provider,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce, codeVerifier };
}

export function consumeOAuthState(
  provider: OAuthProvider,
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: boolean; codeVerifier?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.provider !== provider || entry.expiresAt <= Date.now()) {
    return { valid: false };
  }

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  return valid ? { valid: true, codeVerifier: entry.codeVerifier } : { valid: false };
}

export function getSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function upsertProviderToken(
  existingSessionId: string | undefined,
  provider: TrackerProvider,
  token: ProviderTokenEntry,
): string {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }

  let sessionId = existingSessionId && getSession(existingSessionId) ? existingSessionId : '';
  if (!sessionId) {
    while (sessions.size >= MAX_SESSIONS) {
      const oldestKey = sessions.keys().next().value;
      if (!oldestKey) break;
      sessions.delete(oldestKey);
    }
    sessionId = crypto.randomBytes(32).toString('hex');
    sessions.set(sessionId, { providers: {}, expiresAt: now + SESSION_TTL_MS });
  }

  const session = sessions.get(sessionId)!;
  session.providers[provider] = token;
  session.expiresAt = now + SESSION_TTL_MS;
  return sessionId;
}

export function removeProviderToken(
  sessionId: string | undefined,
  provider: TrackerProvider,
): boolean {
  if (!sessionId) return true;
  const session = sessions.get(sessionId);
  if (!session) return true;
  delete session.providers[provider];
  if (Object.keys(session.providers).length === 0) {
    sessions.delete(sessionId);
    return true;
  }
  return false;
}

export function renderOAuthCallbackHtml(
  provider: OAuthProvider,
  success: boolean,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider }
    : { type: 'OAUTH_AUTH_ERROR', provider, error: errorMessage || 'Falha na autenticação' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const title = success ? 'Conectado com sucesso' : 'Falha na conexão';
  const bodyText = success
    ? 'Autenticação concluída. Esta janela será fechada automaticamente.'
    : 'Não foi possível concluir a autenticação. Você pode fechar esta janela e tentar novamente.';

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${title}</title>
    <style>
      body{margin:0;background:#0b0b0d;color:#f5f5f7;font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center}
      p{max-width:340px;line-height:1.5;color:#a3a3a8;font-size:14px}
      h1{font-size:18px;margin:0 0 8px}
    </style>
  </head>
  <body>
    <main>
      <h1>${title}</h1>
      <p>${bodyText}</p>
    </main>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}
