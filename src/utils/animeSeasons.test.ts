import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterReleasedSeasons,
  isCompatibleSeasonRelation,
  parseAnimeSeasonFromTitle,
  type SeasonRelationMedia,
} from './animeSeasons';

test('parseAnimeSeasonFromTitle accurately parses seasons from popular formats', () => {
  assert.equal(parseAnimeSeasonFromTitle('Kusuriya no Hitorigoto 3rd Season'), 3);
  assert.equal(parseAnimeSeasonFromTitle('Kusuriya no Hitorigoto 2nd Season'), 2);
  assert.equal(parseAnimeSeasonFromTitle('Re:ZERO -Starting Life in Another World- Season 3'), 3);
  assert.equal(parseAnimeSeasonFromTitle('Boku no Hero Academia 7th Season'), 7);
  assert.equal(parseAnimeSeasonFromTitle('Mob Psycho 100 III'), 3);
  assert.equal(parseAnimeSeasonFromTitle('Overlord IV'), 4);
  assert.equal(parseAnimeSeasonFromTitle('Bleach: Thousand-Year Blood War Part 3'), 3);
  assert.equal(parseAnimeSeasonFromTitle('Attack on Titan The Final Season Part 2'), 2);
  assert.equal(parseAnimeSeasonFromTitle('Solo Leveling Season 2: Arise from the Shadow'), 2);
  assert.equal(parseAnimeSeasonFromTitle('Jujutsu Kaisen 2nd Season'), 2);
  assert.equal(parseAnimeSeasonFromTitle('Vinland Saga Season 2'), 2);
  assert.equal(parseAnimeSeasonFromTitle('Kimetsu no Yaiba: 2ª Temporada'), 2);
  assert.equal(parseAnimeSeasonFromTitle('Dr. STONE: 3ª Temporada'), 3);
  assert.equal(parseAnimeSeasonFromTitle('One Piece'), null);
  assert.equal(parseAnimeSeasonFromTitle('Detective Conan'), null);
});

const blackCloverS1: SeasonRelationMedia = {
  id: 97940,
  type: 'ANIME',
  format: 'TV',
  status: 'FINISHED',
  seasonYear: 2017,
  startDate: { year: 2017 },
  title: { english: 'Black Clover', romaji: 'Black Clover' },
};

const blackCloverS2: SeasonRelationMedia = {
  id: 195604,
  type: 'ANIME',
  format: 'TV',
  status: 'FINISHED',
  seasonYear: 2026,
  startDate: { year: 2026 },
  title: { english: 'Black Clover Season 2', romaji: 'Black Clover 2nd Season' },
};

const blackCloverFinalUnreleased: SeasonRelationMedia = {
  id: 221654,
  type: 'ANIME',
  format: 'TV',
  status: 'NOT_YET_RELEASED',
  seasonYear: null,
  startDate: { year: null },
  title: { english: 'Black Clover Final Season', romaji: 'Black Clover Final Season' },
};

test('isCompatibleSeasonRelation accepts released sequel and rejects NOT_YET_RELEASED sequel', () => {
  assert.equal(isCompatibleSeasonRelation(blackCloverS1, blackCloverS2, 'SEQUEL'), true);
  assert.equal(
    isCompatibleSeasonRelation(blackCloverS2, blackCloverFinalUnreleased, 'SEQUEL'),
    false,
  );
  assert.equal(
    isCompatibleSeasonRelation(blackCloverS1, { ...blackCloverFinalUnreleased, status: 'CANCELLED' }, 'SEQUEL'),
    false,
  );
});

test('filterReleasedSeasons keeps only aired/releasing seasons when available', () => {
  const mixed = filterReleasedSeasons([
    blackCloverS1,
    blackCloverS2,
    blackCloverFinalUnreleased,
  ]);
  assert.equal(mixed.hasUnreleasedOnly, false);
  assert.deepEqual(
    mixed.seasons.map((s) => s.id),
    [97940, 195604],
  );
});

test('filterReleasedSeasons flags hasUnreleasedOnly when all entries are NOT_YET_RELEASED', () => {
  const upcomingOnly = filterReleasedSeasons([blackCloverFinalUnreleased]);
  assert.equal(upcomingOnly.hasUnreleasedOnly, true);
  assert.equal(upcomingOnly.seasons.length, 1);
});

test('isCompatibleSeasonRelation keeps Naruto, Naruto Shippuden, and Boruto as separate series', () => {
  const narutoClassic: SeasonRelationMedia = {
    id: 20,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 220,
    seasonYear: 2002,
    startDate: { year: 2002 },
    title: { english: 'Naruto', romaji: 'NARUTO' },
  };
  const narutoShippuden: SeasonRelationMedia = {
    id: 1735,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 500,
    seasonYear: 2007,
    startDate: { year: 2007 },
    title: { english: 'Naruto: Shippuden', romaji: 'NARUTO: Shippuuden' },
  };
  const boruto: SeasonRelationMedia = {
    id: 97938,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 293,
    seasonYear: 2017,
    startDate: { year: 2017 },
    title: { english: 'Boruto: Naruto Next Generations', romaji: 'BORUTO: NARUTO NEXT GENERATIONS' },
  };

  assert.equal(isCompatibleSeasonRelation(narutoShippuden, narutoClassic, 'PREQUEL'), false);
  assert.equal(isCompatibleSeasonRelation(narutoShippuden, boruto, 'SEQUEL'), false);
  assert.equal(isCompatibleSeasonRelation(narutoClassic, narutoShippuden, 'SEQUEL'), false);
});

test('isCompatibleSeasonRelation keeps Dragon Ball, DBZ, DBS, Daima, and Bleach TYBW separate', () => {
  const dragonBall: SeasonRelationMedia = {
    id: 223,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 153,
    startDate: { year: 1986 },
    title: { english: 'Dragon Ball', romaji: 'Dragon Ball' },
  };
  const dragonBallZ: SeasonRelationMedia = {
    id: 813,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 291,
    startDate: { year: 1989 },
    title: { english: 'Dragon Ball Z', romaji: 'Dragon Ball Z' },
  };
  const dragonBallSuper: SeasonRelationMedia = {
    id: 21175,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 131,
    startDate: { year: 2015 },
    title: { english: 'Dragon Ball Super', romaji: 'Dragon Ball Super' },
  };
  const dragonBallDaima: SeasonRelationMedia = {
    id: 170083,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 20,
    startDate: { year: 2024 },
    title: { english: 'Dragon Ball DAIMA', romaji: 'Dragon Ball DAIMA' },
  };
  const bleachClassic: SeasonRelationMedia = {
    id: 269,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 366,
    startDate: { year: 2004 },
    title: { english: 'Bleach', romaji: 'BLEACH' },
  };
  const bleachTybw1: SeasonRelationMedia = {
    id: 116674,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 13,
    startDate: { year: 2022 },
    title: { english: 'Bleach: Thousand-Year Blood War', romaji: 'BLEACH: Sennen Kessen-hen' },
  };
  const bleachTybw2: SeasonRelationMedia = {
    id: 159322,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 13,
    startDate: { year: 2023 },
    title: {
      english: 'Bleach: Thousand-Year Blood War - The Separation',
      romaji: 'BLEACH: Sennen Kessen-hen - Ketsubetsu-tan',
    },
  };

  assert.equal(isCompatibleSeasonRelation(dragonBallZ, dragonBall, 'PREQUEL'), false);
  assert.equal(isCompatibleSeasonRelation(dragonBallSuper, dragonBallZ, 'PREQUEL'), false);
  assert.equal(isCompatibleSeasonRelation(dragonBallDaima, dragonBallZ, 'PREQUEL'), false);
  assert.equal(isCompatibleSeasonRelation(bleachTybw1, bleachClassic, 'PREQUEL'), false);
  // Continuações diretas do próprio arco TYBW continuam agrupadas
  assert.equal(isCompatibleSeasonRelation(bleachTybw1, bleachTybw2, 'SEQUEL'), true);
});

test('isCompatibleSeasonRelation still groups real multi-season series and arcs (Demon Slayer, JoJo, Fate rejection)', () => {
  const demonSlayerS1: SeasonRelationMedia = {
    id: 101922,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 26,
    startDate: { year: 2019 },
    title: { english: 'Demon Slayer: Kimetsu no Yaiba', romaji: 'Kimetsu no Yaiba' },
  };
  const demonSlayerS2: SeasonRelationMedia = {
    id: 142329,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 11,
    startDate: { year: 2021 },
    title: {
      english: 'Demon Slayer: Kimetsu no Yaiba Entertainment District Arc',
      romaji: 'Kimetsu no Yaiba: Yuukaku-hen',
    },
  };
  const fateZero: SeasonRelationMedia = {
    id: 10087,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 13,
    startDate: { year: 2011 },
    title: { english: 'Fate/Zero', romaji: 'Fate/Zero' },
  };
  const fateStayNight: SeasonRelationMedia = {
    id: 19603,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 12,
    startDate: { year: 2014 },
    title: {
      english: 'Fate/stay night: Unlimited Blade Works',
      romaji: 'Fate/stay night: Unlimited Blade Works',
    },
  };

  assert.equal(isCompatibleSeasonRelation(demonSlayerS1, demonSlayerS2, 'SEQUEL'), true);
  assert.equal(isCompatibleSeasonRelation(fateStayNight, fateZero, 'PREQUEL'), false);
});
