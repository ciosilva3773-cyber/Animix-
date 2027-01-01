import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAnimeAudioStatus } from './animeAudio';

test('identifies dubbed anime from known PT-BR dubbed catalog', () => {
  const res = resolveAnimeAudioStatus({
    id: 'anilist:1735',
    type: 'series',
    name: 'Naruto: Shippuuden',
    altTitles: ['Naruto Shippuden'],
    year: '2007',
    description: '',
    genres: ['Ação'],
  });
  assert.equal(res.hasDub, true);
  assert.equal(res.badgeLabel, 'Dublado');
  assert.equal(res.tag, 'DUB');
});

test('identifies dubbed anime with punctuation and Portuguese/English/Romaji titles', () => {
  const apothecary = resolveAnimeAudioStatus({
    name: 'The Apothecary Diaries',
    altTitles: ['Kusuriya no Hitorigoto', 'Diários de uma Apotecária'],
  });
  assert.equal(apothecary.hasDub, true);
  assert.equal(apothecary.badgeLabel, 'Dublado');

  const apothecaryPt = resolveAnimeAudioStatus({
    name: 'Diários de uma Apotecária',
  });
  assert.equal(apothecaryPt.hasDub, true);

  const frieren = resolveAnimeAudioStatus({
    name: "Frieren: Beyond Journey's End",
  });
  assert.equal(frieren.hasDub, true);

  const drStone = resolveAnimeAudioStatus({
    name: 'Dr. Stone: New World',
  });
  assert.equal(drStone.hasDub, true);

  const reZero = resolveAnimeAudioStatus({
    name: 'Re:ZERO -Starting Life in Another World- Season 3',
  });
  assert.equal(reZero.hasDub, true);

  const kaiju = resolveAnimeAudioStatus({
    name: 'Kaiju No. 8',
  });
  assert.equal(kaiju.hasDub, true);
});

test('identifies legendado for animes without PT-BR dubbing like Detective Conan', () => {
  const res = resolveAnimeAudioStatus({
    id: 'anilist:235',
    type: 'series',
    name: 'Detective Conan',
    altTitles: ['Meitantei Conan', 'Case Closed'],
    year: '1996',
    description: '',
    genres: ['Mistério'],
  });
  assert.equal(res.hasDub, false);
  assert.equal(res.badgeLabel, 'Legendado');
  assert.equal(res.tag, 'LEG');
});

test('respects explicit DUB audioTag from metadata', () => {
  const res = resolveAnimeAudioStatus({
    id: 'anilist:999999',
    type: 'series',
    name: 'Some Custom Title',
    audioTags: ['DUB'],
    year: '2025',
    description: '',
    genres: ['Ação'],
  });
  assert.equal(res.hasDub, true);
  assert.equal(res.tag, 'DUB');
});

test('detects dubbing from cached stream list if available', () => {
  const res = resolveAnimeAudioStatus(
    {
      id: 'anilist:888888',
      type: 'series',
      name: 'Indie Anime Show',
      year: '2024',
      description: '',
      genres: ['Drama'],
    },
    [
      {
        id: 'st:1',
        addonId: 'addon',
        addonName: 'Test',
        title: 'Indie Anime Show - Ep 01 [Dublado PT-BR 1080p]',
        quality: '1080p',
        audio: 'PT-BR Dublado',
        url: 'https://example.com/video.mp4',
      },
    ],
  );
  assert.equal(res.hasDub, true);
  assert.equal(res.badgeLabel, 'Dublado');
});

test('identifies Saga of Tanya the Evil / Youjo Senki as dubbed in PT-BR', () => {
  const en = resolveAnimeAudioStatus({
    id: 'anilist:21613',
    type: 'series',
    name: 'Saga of Tanya the Evil',
    altTitles: ['Youjo Senki'],
    year: '2017',
    description: '',
    genres: ['Ação'],
  });
  assert.equal(en.hasDub, true);
  assert.equal(en.badgeLabel, 'Dublado');

  const romaji = resolveAnimeAudioStatus({
    name: 'Youjo Senki',
  });
  assert.equal(romaji.hasDub, true);
});

test('does not falsely mark PT-BR Legendado streams as Dublado', () => {
  const res = resolveAnimeAudioStatus(
    {
      id: 'anilist:777777',
      type: 'series',
      name: 'Sub Only Fantasy Anime',
      year: '2026',
      description: '',
      genres: ['Fantasia'],
    },
    [
      {
        id: 'st:sub1',
        addonId: 'addon',
        addonName: 'FenixFlix',
        title: 'FenixFlix 1080p',
        subtitle: 'Sub Only Fantasy Anime · T01 EP01 · 🇧🇷 Legendado PT-BR',
        quality: '1080p',
        url: 'https://example.com/sub.mp4',
      },
    ],
  );
  assert.equal(res.hasDub, false);
  assert.equal(res.badgeLabel, 'Legendado');
});

