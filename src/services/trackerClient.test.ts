import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isJsonContentType,
  parseJsonResponseSafe,
  parseNativeOAuthCallbackUrl,
  resolveTrackerApiBase,
} from './trackerClient.ts';

test('resolveTrackerApiBase disables relative backend on standalone native APK when no API URL is set', () => {
  assert.deepEqual(resolveTrackerApiBase('', true), {
    apiBase: '',
    hasBackend: false,
  });
  assert.deepEqual(resolveTrackerApiBase('https://animix.example.com/', true), {
    apiBase: 'https://animix.example.com',
    hasBackend: true,
  });
  assert.deepEqual(resolveTrackerApiBase('', false), {
    apiBase: '',
    hasBackend: true,
  });
});

test('isJsonContentType and parseJsonResponseSafe reject HTML SPA fallback responses', async () => {
  assert.equal(isJsonContentType('application/json; charset=utf-8'), true);
  assert.equal(isJsonContentType('text/html; charset=utf-8'), false);
  assert.equal(isJsonContentType(null), false);

  const htmlResp = new Response('<!doctype html><html></html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
  assert.equal(await parseJsonResponseSafe(htmlResp), null);

  const jsonResp = new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
  assert.deepEqual(await parseJsonResponseSafe<{ ok: boolean }>(jsonResp), { ok: true });
});

test('parseNativeOAuthCallbackUrl parses MAL code+state and AniList hash access_token', () => {
  const malCb = parseNativeOAuthCallbackUrl('animix://auth/callback/mal?code=abc123&state=xyz789');
  assert.deepEqual(malCb, {
    provider: 'mal',
    code: 'abc123',
    state: 'xyz789',
    accessToken: undefined,
    expiresIn: undefined,
    error: undefined,
  });

  const anilistCb = parseNativeOAuthCallbackUrl(
    'animix://auth/callback/anilist#access_token=jwt_tok&token_type=Bearer&expires_in=31536000',
  );
  assert.deepEqual(anilistCb, {
    provider: 'anilist',
    code: undefined,
    state: undefined,
    accessToken: 'jwt_tok',
    expiresIn: 31536000,
    error: undefined,
  });

  assert.equal(parseNativeOAuthCallbackUrl('https://example.com/auth/callback/mal?code=1'), null);
});
