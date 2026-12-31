import type { MetaPreview, StreamItem } from '../types/nuvio';

/**
 * Normaliza um título removendo acentos, pontuação e espaços extras para comparação segura.
 */
export function normalizeTitleKey(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Lista curada de animes e franquias com dublagem oficial em português brasileiro (PT-BR)
 * transmitidas/lançadas no Brasil (Crunchyroll, Netflix, HBO Max, Anime Onegai, Prime Video, TV, etc.).
 */
const RAW_DUBBED_ANIMES = [
  // Grandes Franquias Shonen / Ação / Populares
  'naruto',
  'naruto shippuden',
  'naruto shippuuden',
  'boruto',
  'boruto naruto next generations',
  'dragon ball',
  'dragon ball z',
  'dragon ball gt',
  'dragon ball super',
  'dragon ball daima',
  'dragon ball z kai',
  'one piece',
  'bleach',
  'bleach thousand year blood war',
  'bleach sennen kessen hen',
  'attack on titan',
  'shingeki no kyojin',
  'demon slayer',
  'demon slayer kimetsu no yaiba',
  'kimetsu no yaiba',
  'jujutsu kaisen',
  'chainsaw man',
  'my hero academia',
  'boku no hero academia',
  'death note',
  'fullmetal alchemist',
  'fullmetal alchemist brotherhood',
  'hunter x hunter',
  'spy x family',
  'solo leveling',
  'ore dake level up na ken',
  'kaiju no 8',
  'kaijuu 8 gou',
  'tokyo ghoul',
  'black clover',
  'mob psycho 100',
  'fairy tail',
  'sword art online',
  'vinland saga',
  'haikyu',
  'haikyuu',
  'dr stone',
  'overlord',
  're zero',
  're zero starting life in another world',
  're zero kara hajimeru isekai seikatsu',
  'konosuba',
  'kono subarashii sekai ni shukufuku wo',
  'the rising of the shield hero',
  'tate no yuusha no nariagari',
  'that time i got reincarnated as a slime',
  'tensei shitara slime datta ken',
  'mashle',
  'mashle magic and muscles',
  'frieren',
  'frieren beyond journey s end',
  'sousou no frieren',
  'delicious in dungeon',
  'dungeon meshi',
  'hell s paradise',
  'jigokuraku',
  'blue lock',
  'tokyo revengers',
  'yu yu hakusho',
  'saint seiya',
  'os cavaleiros do zodiaco',
  'cavaleiros do zodiaco',
  'sailor moon',
  'sailor moon crystal',
  'inuyasha',
  'yashahime princess half demon',
  'pokemon',
  'digimon adventure',
  'digimon',
  'shaman king',
  'bungo stray dogs',
  'bungou stray dogs',
  'zom 100',
  'cyberpunk edgerunners',
  'beastars',
  'pluto',
  'castlevania',
  'the seven deadly sins',
  'nanatsu no taizai',
  'four knights of the apocalypse',
  'mokushiroku no yonkishi',
  'violet evergarden',
  'neon genesis evangelion',
  'evangelion',
  'cowboy bebop',
  'trigun stampede',
  'trigun',
  'cardcaptor sakura',
  'sakura card captors',
  'kakegurui',
  'erased',
  'boku dake ga inai machi',
  'assassination classroom',
  'ansatsu kyoushitsu',
  'the promised neverland',
  'yakusoku no neverland',
  'fire force',
  'enen no shouboutai',
  'wind breaker',
  'dandadan',
  'dan da dan',
  'ranma 1 2',
  'mushoku tensei',
  'classroom of the elite',
  'youkoso jitsuryoku shijou shugi no kyoushitsu e',
  'danmachi',
  'is it wrong to try to pick up girls in a dungeon',
  'parasyte',
  'kiseijuu',
  'akame ga kill',
  'noragami',
  'toradora',
  'kill la kill',
  'darling in the franxx',

  // Sucessos Recentes & Crunchyroll / Netflix / Max (PT-BR Dub)
  'the apothecary diaries',
  'apothecary diaries',
  'diarios de uma apotecaria',
  'diario de uma apotecaria',
  'kusuriya no hitorigoto',
  'oshi no ko',
  'blue box',
  'ao no hako',
  'sakamoto days',
  'gachiakuta',
  'shangri la frontier',
  'one punch man',
  'jojo s bizarre adventure',
  'jojo no kimyou na bouken',
  'stone ocean',
  'baki',
  'baki hanma',
  'kengan ashura',
  'record of ragnarok',
  'shuumatsu no walkure',
  'hajime no ippo',
  'code geass',
  'steins gate',
  'death parade',
  'kaguya sama',
  'horimiya',
  'my dress up darling',
  'sono bisque doll',
  'bocchi the rock',
  'blue exorcist',
  'ao no exorcist',
  'soul eater',
  'tower of god',
  'kami no tou',
  'the god of high school',
  'noblesse',
  'undead unluck',
  'mission yozakura family',
  'yozakura san chi no daisakusen',
  'wistoria',
  'tsue to tsurugi no wistoria',
  'alya sometimes hides her feelings in russian',
  'roshidere',
  'tokidoki bosotto russia go de dereru tonari no alya san',
  'makeine',
  'too many losing heroines',
  'make heroine ga oosugiru',
  'makeine too many losing heroines',
  'devil may cry',
  'lazarus',
  'witch watch',
  'to be hero x',
  'lord of mysteries',
  'lord of the mysteries',
  'clevatess',
  'tensei shitara ken deshita',
  'reincarnated as a sword',
  'the eminence in shadow',
  'kage no jitsuryokusha ni naritakute',
  'tsukimichi',
  'tsuki ga michibiku isekai douchuu',
  'goblin slayer',
  'sword art online',
  'black butler',
  'kuroshitsuji',
  'fairy tail 100 years quest',
  'drifters',
  'hellsing ultimate',
  'hellsing',
  'yu gi oh',
  'yugioh',
  'inazuma eleven',
  'beyblade',
  'captain tsubasa',
  'super onze',
  'bakugan',
  'the orbital children',
  'great pretender',
  'dorohedoro',
  'komi can t communicate',
  'komi san',
  'my happy marriage',
  'watashi no shiawase na kekkon',
  'a sign of affection',
  'yubisaki to renren',
  'fruits basket',
  'skip and loafer',
  'tonikaku kawaii',
  'tonikawa',
  'rent a girlfriend',
  'kanojo okarishimasu',
  'the quintessential quintuplets',
  'gotoubun no hanayome',
  'uzaki chan',
  'don t toy with me miss nagatoro',
  'ijiranaide nagatoro san',
  'spy classroom',
  'ranking of kings',
  'ousama ranking',
  'to your eternity',
  'fumetsu no anata e',
  '86',
  'eighty six',
  'sk8 the infinity',
  'sk8',
  'odd taxi',
  'vivy',
  'tokyo 24th ward',
  'lycoris recoil',
  'wonder egg priority',
  'sonny boy',
  'link click',
  'shiguang dailiren',
  'hells paradise',
  'heavenly delusion',
  'tengoku daimakyou',
  'summertime rendering',
  'summer time rendering',
  'takt op destiny',
  'the case study of vanitas',
  'vanitas no carte',
  'moriarty the patriot',
  'yuukoku no moriarty',
  'buddy daddies',
  'trigun',
  'revenger',
  'tomo chan is a girl',
  'the ice guy and his cool female colleague',
  'niehime to kemono no ou',
  'my love story with yamada kun at lv999',
  'yamada kun to lv999',
  'hell mode',
  'the wrong way to use healing magic',
  'chiyu mahou no machigatta tsukaikata',
  'metallic rouge',
  'ninja kamui',
  'bucchigiri',
  'solo camping',
  'a condition called love',
  'hananoi kun to koi no yamai',
  'windbreaker',
  'bartender glass of god',
  'viral hit',
  'kenka dokugaku',
  'lookism',
  'spice and wolf',
  'ookami to koushinryou',
  'sentai daishikkaku',
  'go go loser ranger',
  'monogatari',
  'gachiakuta',
  'tougen anki',
  'water magician',
  'clevatess',
  'the fragrant flower blooms with dignity',
  'kaoru hana wa rin to saku',

  // Filmes e Clássicos (PT-BR Dub)
  'your name',
  'kimi no na wa',
  'a silent voice',
  'koe no katachi',
  'suzume',
  'weathering with you',
  'tenki no ko',
  'spirited away',
  'sen to chihiro no kamikakushi',
  'princess mononoke',
  'mononoke hime',
  'my neighbor totoro',
  'tonari no totoro',
  'howl s moving castle',
  'howl no ugoku shiro',
  'the boy and the heron',
  'kimitachi wa dou ikiru ka',
  'akira',
  'ghost in the shell',
  'koukaku kidoutai',
  'perfect blue',
  'grave of the fireflies',
  'hotaru no haka',
  'bubble',
  'drifting home',
  'a whisker away',
  'jujutsu kaisen 0',
  'one piece film red',
  'dragon ball super broly',
  'dragon ball super super hero',
  'demon slayer mugen train',
  'kimetsu no yaiba mugen ressha hen',
  'the first slam dunk',
  'slam dunk',
  'josee the tiger and the fish',
  'i want to eat your pancreas',
  'kimi no suizou wo tabetai',
  'ponyO',
  'kiki s delivery service',
  'castle in the sky',
  'nausicaa',
  'arrietty',
  'whisper of the heart',
  'the cat returns',
  'the wind rises',
];

const NORMALIZED_DUBBED_ANIMES = new Set(
  RAW_DUBBED_ANIMES.map((t) => normalizeTitleKey(t)).filter((t) => t.length >= 2),
);

const NORMALIZED_DUBBED_PREFIXES = Array.from(NORMALIZED_DUBBED_ANIMES).filter(
  (t) => t.length >= 4,
);

export interface AnimeAudioStatus {
  hasDub: boolean;
  badgeLabel: string; // 'Dublado' | 'Legendado'
  tag: 'DUB' | 'LEG';
  description: string;
}

const DUBBED_STATUS: AnimeAudioStatus = {
  hasDub: true,
  badgeLabel: 'Dublado',
  tag: 'DUB',
  description: 'Dublagem em Português (PT-BR) e áudio original',
};

const SUBBED_STATUS: AnimeAudioStatus = {
  hasDub: false,
  badgeLabel: 'Legendado',
  tag: 'LEG',
  description: 'Áudio original com legendas em Português',
};

/**
 * Avalia se o anime tem dublagem em Português Brasileiro (PT-BR) disponível.
 */
export function resolveAnimeAudioStatus(
  meta: Partial<MetaPreview> & { name: string },
  cachedStreams?: StreamItem[] | null,
): AnimeAudioStatus {
  // 1. Verifica se já veio marcado explicitamente com DUB em audioTags
  if (meta.audioTags?.some((t) => /dub|dublado/i.test(t))) {
    return DUBBED_STATUS;
  }

  // 2. Se houver streams carregados no cache, verifica se alguma fonte possui áudio dublado ou dual
  if (cachedStreams && cachedStreams.length > 0) {
    const hasDubStream = cachedStreams.some((st) => {
      const raw = `${st.audio || ''} ${st.title || ''} ${st.subtitle || ''} ${st.providerTag || ''}`.toLowerCase();
      return (
        /\b(dublado|dub|dual|pt-?br|portugu[eê]s|brazilian)\b/i.test(raw) &&
        !/\b(somente legendado|only sub)\b/i.test(raw)
      );
    });
    if (hasDubStream) {
      return DUBBED_STATUS;
    }
  }

  // 3. Verifica correspondência normalizada no catálogo de animes com dublagem oficial brasileira
  const candidates: string[] = [meta.name, ...(meta.altTitles ?? [])];
  for (const title of candidates) {
    if (!title) continue;
    const norm = normalizeTitleKey(title);
    if (!norm) continue;
    if (NORMALIZED_DUBBED_ANIMES.has(norm)) {
      return DUBBED_STATUS;
    }
    for (const known of NORMALIZED_DUBBED_PREFIXES) {
      if (norm === known || norm.startsWith(`${known} `)) {
        return DUBBED_STATUS;
      }
    }
  }

  // Padrão: Legendado (áudio original em Japonês com legendas em português)
  return SUBBED_STATUS;
}
