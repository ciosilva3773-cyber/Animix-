export interface AnimeCharacterAvatar {
  id: string;
  name: string;
  anime: string;
  imageUrl: string;
  accentHex: string;
}

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

const ACCENT_PALETTE = ['#E52338', '#3B82F6', '#8B5CF6', '#10B981', '#E8C15D', '#D98B5F'];

/**
 * Repositório curado com retratos reais de personagens de anime (CDN oficial AniList).
 * Substitui completamente os antigos avatares gerados por IA.
 */
export const ANIME_CHARACTER_AVATARS: AnimeCharacterAvatar[] = [
  { id: 'anilist-127691', name: 'Satoru Gojo', anime: 'Jujutsu Kaisen', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b127691-9zqh1xpIubn7.png', accentHex: '#3B82F6' },
  { id: 'anilist-40', name: 'Monkey D. Luffy', anime: 'ONE PIECE', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b40-MNypXsxSRb1R.png', accentHex: '#E52338' },
  { id: 'anilist-17', name: 'Naruto Uzumaki', anime: 'NARUTO', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b17-phjcWCkRuIhu.png', accentHex: '#D98B5F' },
  { id: 'anilist-126071', name: 'Tanjiro Kamado', anime: 'Kimetsu no Yaiba', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b126071-BTNEc1nRIv68.png', accentHex: '#10B981' },
  { id: 'anilist-176754', name: 'Frieren', anime: 'Sousou no Frieren', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b176754-PCnpqIOkjhFk.png', accentHex: '#8B5CF6' },
  { id: 'anilist-129928', name: 'Sung Jin-Woo', anime: 'Ore dake Level Up na Ken', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b129928-BCEjVaP0AQSw.png', accentHex: '#3B82F6' },
  { id: 'anilist-45627', name: 'Levi', anime: 'Shingeki no Kyojin', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b45627-CR68RyZmddGG.png', accentHex: '#E52338' },
  { id: 'anilist-40882', name: 'Eren Yeager', anime: 'Shingeki no Kyojin', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b40882-dsj7IP943WFF.jpg', accentHex: '#E52338' },
  { id: 'anilist-62', name: 'Roronoa Zoro', anime: 'ONE PIECE', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b62-S7oAeA9WInjV.png', accentHex: '#E52338' },
  { id: 'anilist-246', name: 'Son Goku', anime: 'Dragon Ball Z', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/246-wsRRr6z1kii8.png', accentHex: '#E8C15D' },
  { id: 'anilist-27', name: 'Killua Zoldyck', anime: 'HUNTER×HUNTER (2011)', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b27-Z5O02kQUydpT.jpg', accentHex: '#10B981' },
  { id: 'anilist-14', name: 'Itachi Uchiha', anime: 'NARUTO', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b14-9Kb1E5oel1ke.png', accentHex: '#D98B5F' },
  { id: 'anilist-130102', name: 'Denji', anime: 'Chainsaw Man', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b130102-FO1VHNnEnLlB.png', accentHex: '#E52338' },
  { id: 'anilist-127518', name: 'Nezuko Kamado', anime: 'Kimetsu no Yaiba', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b127518-NRlq1CQ1v1ro.png', accentHex: '#10B981' },
  { id: 'anilist-5', name: 'Ichigo Kurosaki', anime: 'BLEACH', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b5-a7bkJgjhhigE.png', accentHex: '#3B82F6' },
  { id: 'anilist-13', name: 'Sasuke Uchiha', anime: 'NARUTO', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b13-SISLEw1oAD7a.png', accentHex: '#D98B5F' },
  { id: 'anilist-85', name: 'Kakashi Hatake', anime: 'NARUTO', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b85-mkVBh2yjxjmx.png', accentHex: '#D98B5F' },
  { id: 'anilist-913', name: 'Vegeta', anime: 'Dragon Ball Z', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b913-NIFkKazWM8VO.png', accentHex: '#E8C15D' },
  { id: 'anilist-40881', name: 'Mikasa Ackerman', anime: 'Shingeki no Kyojin', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b40881-F3gr1PkreDvj.png', accentHex: '#E52338' },
  { id: 'anilist-87275', name: 'Ken Kaneki', anime: 'Tokyo Ghoul', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b87275-mb13EWZBdbh3.png', accentHex: '#E52338' },
  { id: 'anilist-127212', name: 'Yuji Itadori', anime: 'Jujutsu Kaisen', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b127212-FVm2tD0erQ5B.png', accentHex: '#3B82F6' },
  { id: 'anilist-137080', name: 'Makima', anime: 'Chainsaw Man', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b137080-UHcynYNjb5ZU.png', accentHex: '#E52338' },
  { id: 'anilist-137079', name: 'Power', anime: 'Chainsaw Man', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b137079-6yLEUYR3bmpr.png', accentHex: '#E52338' },
  { id: 'anilist-422', name: 'Guts', anime: 'Berserk', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b422-XTaiTuvRohsV.png', accentHex: '#E52338' },
  { id: 'anilist-10138', name: 'Thorfinn Karlsefni', anime: 'VINLAND SAGA', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b10138-zOPrka0ddZOR.png', accentHex: '#E52338' },
  { id: 'anilist-138100', name: 'Anya Forger', anime: 'SPY×FAMILY', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b138100-4Li0tWRCa5bQ.png', accentHex: '#10B981' },
  { id: 'anilist-138102', name: 'Yor Forger', anime: 'SPY×FAMILY', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b138102-ZOAu9jI2d5ke.png', accentHex: '#10B981' },
  { id: 'anilist-71', name: 'L Lawliet', anime: 'DEATH NOTE', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b71-1W4panC53vfs.png', accentHex: '#8B5CF6' },
  { id: 'anilist-80', name: 'Light Yagami', anime: 'DEATH NOTE', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b80-26EhwSsSqQ50.png', accentHex: '#8B5CF6' },
  { id: 'anilist-417', name: 'Lelouch Lamperouge', anime: 'Code Geass', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b417-gVLmIJu9phcK.png', accentHex: '#D98B5F' },
  { id: 'anilist-73935', name: 'Saitama', anime: 'One Punch Man', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b73935-ON5d0mAcrItd.jpg', accentHex: '#E52338' },
  { id: 'anilist-11', name: 'Edward Elric', anime: 'Fullmetal Alchemist', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b11-TA5Nuk7EDUZG.jpg', accentHex: '#3B82F6' },
  { id: 'anilist-68', name: 'Roy Mustang', anime: 'Fullmetal Alchemist', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b68-moBLY2WO2am3.png', accentHex: '#8B5CF6' },
  { id: 'anilist-30', name: 'Gon Freecss', anime: 'HUNTER×HUNTER (2011)', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b30-lyFExKyDhefc.jpg', accentHex: '#10B981' },
  { id: 'anilist-28', name: 'Kurapika', anime: 'HUNTER×HUNTER (2011)', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b28-ivA7UGnfE40a.png', accentHex: '#10B981' },
  { id: 'anilist-1', name: 'Spike Spiegel', anime: 'Cowboy Bebop', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b1-ChxaldmieFlQ.png', accentHex: '#D98B5F' },
  { id: 'anilist-126635', name: 'Megumi Fushiguro', anime: 'Jujutsu Kaisen', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b126635-L0y3I92JSUkN.png', accentHex: '#3B82F6' },
  { id: 'anilist-129571', name: 'Yuta Okkotsu', anime: 'Jujutsu Kaisen', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b129571-GHJk7gviHOOw.jpg', accentHex: '#3B82F6' },
  { id: 'anilist-162722', name: 'Toji Fushiguro', anime: 'Jujutsu Kaisen', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b162722-btzdghBizxKS.jpg', accentHex: '#8B5CF6' },
  { id: 'anilist-137081', name: 'Aki Hayakawa', anime: 'Chainsaw Man', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b137081-TSrUR3mUJL6r.png', accentHex: '#E52338' },
  { id: 'anilist-129130', name: 'Inosuke Hashibira', anime: 'Kimetsu no Yaiba', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/n129130-SJC0Kn1DU39E.jpg', accentHex: '#10B981' },
  { id: 'anilist-89334', name: 'Arataka Reigen', anime: 'Mob Psycho 100', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b89334-OPj1hCzvrt7X.png', accentHex: '#D98B5F' },
  { id: 'anilist-89616', name: 'Shigeo Kageyama', anime: 'Mob Psycho 100', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b89616-dXmdOc7L6SDi.png', accentHex: '#E52338' },
  { id: 'anilist-126824', name: 'Maomao', anime: 'Kusuriya no Hitorigoto', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b126824-MqsCncTO1qpv.png', accentHex: '#3B82F6' },
  { id: 'anilist-90169', name: 'Violet Evergarden', anime: 'Violet Evergarden', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b90169-4wr1Zehnsac8.png', accentHex: '#8B5CF6' },
  { id: 'anilist-88572', name: 'Emilia', anime: 'Re:Zero', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b88572-IzTwXEHSobRs.jpg', accentHex: '#10B981' },
  { id: 'anilist-88575', name: 'Rem', anime: 'Re:Zero', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b88575-Ayu8UPDA8NS6.png', accentHex: '#E8C15D' },
  { id: 'anilist-88573', name: 'Subaru Natsuki', anime: 'Re:Zero', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b88573-F8yMTK9GhnTA.png', accentHex: '#D98B5F' },
  { id: 'anilist-124381', name: 'Zero Two', anime: 'Darling in the Franxx', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b124381-2gAVq76HPfL2.png', accentHex: '#E52338' },
  { id: 'anilist-89361', name: 'Megumin', anime: 'KonoSuba', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b89361-tq8PQQ4MmF0M.png', accentHex: '#3B82F6' },
  { id: 'anilist-89028', name: 'Izuku Midoriya', anime: 'Boku no Hero Academia', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b89028-8w1I9o1ISHMg.png', accentHex: '#8B5CF6' },
  { id: 'anilist-88892', name: 'Katsuki Bakugo', anime: 'Boku no Hero Academia', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b88892-bdOha3lNcaN6.png', accentHex: '#10B981' },
  { id: 'anilist-89220', name: 'Shoto Todoroki', anime: 'Boku no Hero Academia', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b89220-KNBwaVFAR8FD.png', accentHex: '#E8C15D' },
  { id: 'anilist-89198', name: 'Osamu Dazai', anime: 'Bungou Stray Dogs', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b89198-qKmRTw4Y3PRC.png', accentHex: '#D98B5F' },
  { id: 'anilist-672', name: 'Gintoki Sakata', anime: 'Gintama', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b672-cP5VPriN67xJ.png', accentHex: '#E52338' },
  { id: 'anilist-124142', name: 'Senku Ishigami', anime: 'Dr. STONE', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b124142-XUO1g7wRqkaT.png', accentHex: '#3B82F6' },
  { id: 'anilist-64769', name: 'Shoyo Hinata', anime: 'Haikyuu!!', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b64769-WoWlCMLLgJ14.png', accentHex: '#8B5CF6' },
  { id: 'anilist-13020', name: 'Askeladd', anime: 'VINLAND SAGA', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b13020-ZdiYlNmpRUNS.png', accentHex: '#10B981' },
  { id: 'anilist-34470', name: 'Kurisu Makise', anime: 'Steins;Gate', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b34470-Jw2LXZBL5R8i.png', accentHex: '#E8C15D' },
  { id: 'anilist-35252', name: 'Rintaro Okabe', anime: 'Steins;Gate', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b35252-DY9TW6pusqeh.png', accentHex: '#D98B5F' },
  { id: 'anilist-127222', name: 'Mai Sakurajima', anime: 'Bunny Girl Senpai', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b127222-Jh5hhP7vZ7s1.png', accentHex: '#E52338' },
  { id: 'anilist-120649', name: 'Kaguya Shinomiya', anime: 'Kaguya-sama', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b120649-NPaWaIpWy60E.png', accentHex: '#3B82F6' },
  { id: 'anilist-133676', name: 'Marin Kitagawa', anime: 'Sono Bisque Doll', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b133676-kV2czE3C8Qls.png', accentHex: '#8B5CF6' },
  { id: 'anilist-121103', name: 'Chika Fujiwara', anime: 'Kaguya-sama', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b121103-UGLxT8utLPnq.png', accentHex: '#10B981' },
  { id: 'anilist-123212', name: 'Kiyotaka Ayanokoji', anime: 'Classroom of the Elite', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b123212-ewZgUQr9vvEM.png', accentHex: '#E8C15D' },
  { id: 'anilist-94', name: 'Asuka Langley', anime: 'Evangelion', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b94-d631a3Z2KPvd.png', accentHex: '#D98B5F' },
  { id: 'anilist-6356', name: 'Joseph Joestar', anime: "JoJo's Bizarre Adventure", imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b6356-RImEfUfHpC58.png', accentHex: '#E52338' },
  { id: 'anilist-71121', name: 'Hange Zoe', anime: 'Shingeki no Kyojin', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b71121-7R7CnQd3lHgt.png', accentHex: '#E52338' },
  { id: 'anilist-46494', name: 'Armin Arlert', anime: 'Shingeki no Kyojin', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b46494-g7xYYuBtYPnO.png', accentHex: '#E52338' },
  { id: 'anilist-90107', name: 'Kusuo Saiki', anime: 'Saiki K.', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b90107-ZULW5HlPX1uU.png', accentHex: '#10B981' },
  { id: 'anilist-66173', name: 'Izumi Miyamura', anime: 'Horimiya', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b66173-g8eU1LGWPB8O.png', accentHex: '#E8C15D' },
  { id: 'anilist-121102', name: 'Yu Ishigami', anime: 'Kaguya-sama', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b121102-tiQFxnSEIAwm.png', accentHex: '#D98B5F' },
  { id: 'anilist-22037', name: 'Hitagi Senjougahara', anime: 'Bakemonogatari', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b22037-sY7GWSKYr2Nl.jpg', accentHex: '#E8C15D' },
  { id: 'anilist-23602', name: 'Shinobu Oshino', anime: 'Bakemonogatari', imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b23602-Z4MDNYcoAWZu.png', accentHex: '#D98B5F' },
];

const searchCache = new Map<string, AnimeCharacterAvatar[]>();

/**
 * Busca personagens de anime ao vivo no repositório AniList (com cache em memória).
 */
export async function searchAnimeCharacterAvatars(
  query: string,
  signal?: AbortSignal,
): Promise<AnimeCharacterAvatar[]> {
  const clean = query.trim();
  if (clean.length < 2) return ANIME_CHARACTER_AVATARS;

  const cacheKey = clean.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  const gqlQuery = `query($search: String) {
    Page(page: 1, perPage: 24) {
      characters(search: $search, sort: FAVOURITES_DESC) {
        id
        name { full }
        image { large }
        media(perPage: 1, sort: POPULARITY_DESC) {
          nodes {
            title { userPreferred romaji }
          }
        }
      }
    }
  }`;

  const response = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: gqlQuery, variables: { search: clean } }),
    signal,
  });

  if (!response.ok) {
    throw new Error('Falha ao buscar personagens de anime.');
  }

  const json = (await response.json()) as {
    data?: {
      Page?: {
        characters?: Array<{
          id?: number;
          name?: { full?: string };
          image?: { large?: string };
          media?: { nodes?: Array<{ title?: { userPreferred?: string; romaji?: string } }> };
        }>;
      };
    };
  };

  const rows = json.data?.Page?.characters ?? [];
  const results: AnimeCharacterAvatar[] = [];
  const seen = new Set<number>();

  rows.forEach((c, idx) => {
    const img = c.image?.large;
    if (!c.id || !img || !img.startsWith('https://') || img.includes('default.jpg')) return;
    if (seen.has(c.id)) return;
    seen.add(c.id);
    results.push({
      id: `anilist-${c.id}`,
      name: (c.name?.full || 'Personagem').trim(),
      anime: (
        c.media?.nodes?.[0]?.title?.userPreferred ||
        c.media?.nodes?.[0]?.title?.romaji ||
        'Anime'
      ).trim(),
      imageUrl: img,
      accentHex: ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
    });
  });

  searchCache.set(cacheKey, results);
  return results;
}

export function resolveProfileAvatarUrl(avatarUrl?: string): string | undefined {
  if (!avatarUrl) return undefined;
  const trimmed = avatarUrl.trim();
  if (!trimmed) return undefined;
  // Ignora qualquer chave antiga de avatar de IA removido (preset:...)
  if (trimmed.startsWith('preset:')) return undefined;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return undefined;
}

export function isCloudSyncableAvatarUrl(avatarUrl?: string): boolean {
  if (!avatarUrl) return false;
  const trimmed = avatarUrl.trim();
  if (!trimmed || trimmed.length > 500) return false;
  return trimmed.startsWith('https://');
}

export function isPartyShareableAvatarUrl(avatarUrl?: string): string | undefined {
  if (!avatarUrl) return undefined;
  const trimmed = avatarUrl.trim();
  if (trimmed.length < 8 || trimmed.length > 500) return undefined;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return undefined;
}

/**
 * Redimensiona e recorta (1:1) uma imagem enviada pelo usuário para caber
 * com leveza no navegador (160x160 WebP/JPEG).
 */
export function cropImageFileToDataUrl(file: File, size = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Selecione um arquivo de imagem válido.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem não suportado.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Falha ao processar imagem.'));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - side) / 2);
        const sy = Math.max(0, (img.height - side) / 2);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

        const webp = canvas.toDataURL('image/webp', 0.82);
        if (webp.startsWith('data:image/webp')) {
          resolve(webp);
          return;
        }
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
