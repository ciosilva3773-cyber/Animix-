import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isJsonContentType,
  parseJsonResponseSafe,
  parseNativeOAuthCallbackUrl,
  resolveTrackerApiBase,
} from './trackerClient.ts';
import {
  findMatchingRemoteEntry,
  normalizeAniListPayload,
  normalizeKitsuListPayload,
  normalizeMalListPayload,
} from './trackerLibraryNormalizer.ts';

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

test('normalizeMalListPayload maps completed, watching, plan_to_watch and skips dropped', () => {
  const entries = normalizeMalListPayload({
    data: [
      {
        node: {
          id: 34572,
          title: 'Black Clover',
          media_type: 'tv',
          num_episodes: 170,
          start_season: { year: 2017 },
          mean: 8.15,
          genres: [{ name: 'Action' }],
          main_picture: { large: 'https://cdn.example/bc.jpg' },
        },
        list_status: {
          status: 'completed',
          num_episodes_watched: 170,
          score: 10,
          updated_at: '2026-12-01T10:00:00Z',
        },
      },
      {
        node: { id: 99, title: 'Dropped Show' },
        list_status: { status: 'dropped', num_episodes_watched: 2 },
      },
    ],
  });

  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.malId, 34572);
  assert.equal(entries[0]?.status, 'completed');
  assert.equal(entries[0]?.episodesWatched, 170);
  assert.equal(entries[0]?.imdbRating, 10);
});

test('normalizeAniListPayload and normalizeKitsuListPayload convert statuses and IDs cleanly', () => {
  const aniEntries = normalizeAniListPayload({
    data: {
      MediaListCollection: {
        lists: [
          {
            entries: [
              {
                status: 'CURRENT',
                progress: 5,
                media: {
                  id: 21,
                  idMal: 21,
                  format: 'TV',
                  title: { userPreferred: 'One Piece' },
                  coverImage: { extraLarge: 'https://cdn.example/op.jpg' },
                },
              },
            ],
          },
        ],
      },
    },
  });
  assert.equal(aniEntries[0]?.remoteId, 'anilist:21');
  assert.equal(aniEntries[0]?.status, 'watching');

  const kitsuEntries = normalizeKitsuListPayload({
    data: [
      {
        id: '1',
        attributes: { status: 'planned', progress: 0 },
        relationships: { anime: { data: { id: '7442' } } },
      },
    ],
    included: [
      {
        id: '7442',
        type: 'anime',
        attributes: {
          canonicalTitle: 'Attack on Titan',
          subtype: 'TV',
          posterImage: { large: 'https://cdn.example/aot.jpg' },
        },
      },
    ],
  });
  assert.equal(kitsuEntries[0]?.remoteId, 'kitsu:7442');
  assert.equal(kitsuEntries[0]?.status, 'plan_to_watch');
});

test('findMatchingRemoteEntry matches by ID and normalized title while ignoring missing items', () => {
  const remote = normalizeMalListPayload({
    data: [
      {
        node: { id: 34572, title: 'Black Clover' },
        list_status: { status: 'completed', num_episodes_watched: 170 },
      },
    ],
  });

  assert.ok(findMatchingRemoteEntry({ metaId: 'mal:34572', name: 'Black Clover' }, remote));
  assert.ok(findMatchingRemoteEntry({ metaId: 'tt7441658', name: 'Black Clover' }, remote));
  assert.equal(
    findMatchingRemoteEntry({ metaId: 'anilist:1735', name: 'Naruto: Shippuden' }, remote),
    undefined,
  );
});

