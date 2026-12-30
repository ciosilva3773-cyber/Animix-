export interface GifRepoItem {
  id: string;
  url: string;
  reaction: string;
  label: string;
}

export interface GifCategoryDef {
  id: string;
  label: string;
  reactions: string[];
}

export const GIF_CATEGORIES: GifCategoryDef[] = [
  {
    id: 'trending',
    label: 'Em alta',
    reactions: ['celebrate', 'laugh', 'surprised', 'clap', 'cry', 'woah', 'happy', 'facepalm'],
  },
  {
    id: 'hype',
    label: 'Hype',
    reactions: ['celebrate', 'yay', 'shout', 'headbang', 'dance', 'cheers', 'thumbsup', 'cool'],
  },
  {
    id: 'funny',
    label: 'Rindo',
    reactions: ['laugh', 'evillaugh', 'smile', 'smug', 'nyah', 'roll', 'bleh', 'wink'],
  },
  {
    id: 'shock',
    label: 'Choque',
    reactions: ['surprised', 'woah', 'huh', 'confused', 'scared', 'stare', 'sweat', 'nervous'],
  },
  {
    id: 'sad',
    label: 'Triste',
    reactions: ['cry', 'sad', 'sigh', 'pout', 'sorry', 'tired', 'sleep', 'yawn'],
  },
  {
    id: 'action',
    label: 'Ação',
    reactions: ['punch', 'slap', 'smack', 'run', 'mad', 'angrystare', 'stop', 'brofist'],
  },
  {
    id: 'social',
    label: 'Reações',
    reactions: ['clap', 'slowclap', 'facepalm', 'shrug', 'sip', 'peek', 'love', 'hug', 'pat', 'wave', 'yes', 'no'],
  },
];

const REACTION_PT_LABELS: Record<string, string> = {
  airkiss: 'Beijo no ar',
  angrystare: 'Olhar bravo',
  bite: 'Mordida',
  bleh: 'Língua de fora',
  blush: 'Corado',
  brofist: 'Toca aqui',
  celebrate: 'Comemorando',
  cheers: 'Brinde',
  clap: 'Aplausos',
  confused: 'Confuso',
  cool: 'Estiloso',
  cry: 'Chorando',
  cuddle: 'Aconchego',
  dance: 'Dançando',
  drool: 'Babando',
  evillaugh: 'Risada maligna',
  facepalm: 'Mão no rosto',
  handhold: 'Mãos dadas',
  happy: 'Feliz',
  headbang: 'Empolgado',
  hug: 'Abraço',
  huh: 'Hã?',
  kiss: 'Beijo',
  laugh: 'Rindo muito',
  love: 'Amei',
  mad: 'Bravo',
  nervous: 'Nervoso',
  no: 'Não',
  nom: 'Comendo',
  nosebleed: 'Choque total',
  nuzzle: 'Carinho',
  nyah: 'Nyah',
  pat: 'Cafuné',
  peek: 'Espiando',
  pinch: 'Beliscão',
  poke: 'Cutucada',
  pout: 'Emburrado',
  punch: 'Soco',
  roll: 'Rolando',
  run: 'Correndo',
  sad: 'Triste',
  scared: 'Assustado',
  shout: 'Gritando',
  shrug: 'Tanto faz',
  shy: 'Tímido',
  sigh: 'Suspiro',
  sing: 'Cantando',
  sip: 'Tomando chá',
  slap: 'Tapa',
  sleep: 'Dormindo',
  slowclap: 'Palmas lentas',
  smack: 'Pancada',
  smile: 'Sorriso',
  smug: 'Convencido',
  sorry: 'Desculpa',
  stare: 'Encarando',
  stop: 'Para!',
  surprised: 'Surpreso',
  sweat: 'Suando frio',
  thumbsup: 'Aprovado',
  tired: 'Cansado',
  wave: 'Tchau',
  wink: 'Piscada',
  woah: 'Uau!',
  yawn: 'Bocejo',
  yay: 'Eba!',
  yes: 'Sim!',
};

const SEARCH_SYNONYMS: Array<{ keys: string[]; reactions: string[] }> = [
  { keys: ['rir', 'risada', 'rs', 'kkk', 'engracado', 'engraçado', 'laugh', 'funny'], reactions: ['laugh', 'evillaugh', 'roll', 'smile'] },
  { keys: ['chorar', 'choro', 'triste', 'sad', 'cry', 'lagrima', 'lágrima'], reactions: ['cry', 'sad', 'sigh', 'pout'] },
  { keys: ['choque', 'chocado', 'surpresa', 'surpreso', 'uau', 'omg', 'shock', 'wow', 'plot'], reactions: ['surprised', 'woah', 'huh', 'stare', 'sweat'] },
  { keys: ['hype', 'festa', 'comemorar', 'animado', 'eba', 'parabens', 'parabéns', 'yay'], reactions: ['celebrate', 'yay', 'dance', 'cheers', 'headbang'] },
  { keys: ['palmas', 'aplauso', 'aplausos', 'cinema', 'bravo', 'clap', 'gg'], reactions: ['clap', 'slowclap', 'thumbsup', 'cool'] },
  { keys: ['soco', 'luta', 'porrada', 'bater', 'acao', 'ação', 'tapa', 'punch', 'slap'], reactions: ['punch', 'slap', 'smack', 'mad', 'run'] },
  { keys: ['raiva', 'bravo', 'odio', 'ódio', 'mad', 'angry'], reactions: ['mad', 'angrystare', 'punch', 'pout'] },
  { keys: ['amor', 'amei', 'coracao', 'coração', 'abraco', 'abraço', 'fofo', 'love', 'hug'], reactions: ['love', 'hug', 'blush', 'pat', 'happy'] },
  { keys: ['medo', 'susto', 'assustado', 'nervoso', 'scared'], reactions: ['scared', 'nervous', 'sweat', 'run'] },
  { keys: ['sono', 'dormir', 'cansado', 'tedio', 'tédio', 'sleep', 'tired'], reactions: ['sleep', 'yawn', 'tired', 'sigh'] },
  { keys: ['confuso', 'duvida', 'dúvida', 'nao entendi', 'não entendi', 'wtf'], reactions: ['confused', 'huh', 'shrug', 'facepalm'] },
  { keys: ['vergonha', 'timido', 'tímido', 'corado', 'shy', 'blush'], reactions: ['blush', 'shy', 'peek'] },
  { keys: ['sim', 'ok', 'concordo', 'yes', 'joinha'], reactions: ['yes', 'thumbsup', 'brofist'] },
  { keys: ['nao', 'não', 'nunca', 'para', 'stop', 'no'], reactions: ['no', 'stop', 'facepalm'] },
  { keys: ['danca', 'dança', 'musica', 'música', 'op', 'abertura', 'dance'], reactions: ['dance', 'sing', 'headbang'] },
  { keys: ['oi', 'ola', 'olá', 'tchau', 'wave', 'hi', 'bye'], reactions: ['wave', 'wink', 'smile'] },
  { keys: ['cha', 'chá', 'cafe', 'café', 'pipoca', 'sip', 'nom'], reactions: ['sip', 'nom', 'peek'] },
];

const ALL_REACTIONS = Object.keys(REACTION_PT_LABELS);

const categoryCache = new Map<string, GifRepoItem[]>();

export function matchReactionsForQuery(query: string): string[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return GIF_CATEGORIES[0].reactions;

  const matched = new Set<string>();
  for (const syn of SEARCH_SYNONYMS) {
    if (syn.keys.some((k) => clean.includes(k) || k.includes(clean))) {
      syn.reactions.forEach((r) => matched.add(r));
    }
  }
  for (const reaction of ALL_REACTIONS) {
    const pt = REACTION_PT_LABELS[reaction].toLowerCase();
    if (reaction.includes(clean) || pt.includes(clean)) {
      matched.add(reaction);
    }
  }

  return matched.size > 0 ? Array.from(matched).slice(0, 8) : [];
}

async function fetchSingleReactionGif(reaction: string): Promise<GifRepoItem | null> {
  try {
    const res = await fetch(
      `https://api.otakugifs.xyz/gif?reaction=${encodeURIComponent(reaction)}&format=webp`,
      { signal: AbortSignal.timeout(7000) },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: string };
    if (!data?.url || typeof data.url !== 'string' || !/^https?:\/\//i.test(data.url)) {
      return null;
    }
    const idTail =
      data.url.split('/').pop()?.replace(/\.(gif|webp)$/i, '') ||
      Math.random().toString(36).slice(2, 8);
    return {
      id: `${reaction}_${idTail}`,
      url: data.url,
      reaction,
      label: REACTION_PT_LABELS[reaction] || reaction,
    };
  } catch {
    return null;
  }
}

export async function fetchGifBatch(
  cacheKey: string,
  reactions: string[],
  options?: { count?: number; forceRefresh?: boolean },
): Promise<GifRepoItem[]> {
  const count = Math.max(4, Math.min(10, options?.count ?? 6));
  if (!options?.forceRefresh && categoryCache.has(cacheKey)) {
    return categoryCache.get(cacheKey)!;
  }
  if (reactions.length === 0) return [];

  const picks: string[] = [];
  for (let i = 0; i < count; i++) {
    picks.push(reactions[i % reactions.length]);
  }

  // Busca em lotes pequenos (2 por vez) para evitar rate-limit e acelerar resposta inicial
  const dedup = new Map<string, GifRepoItem>();
  for (let i = 0; i < picks.length; i += 2) {
    const chunk = picks.slice(i, i + 2);
    const results = await Promise.allSettled(chunk.map((r) => fetchSingleReactionGif(r)));
    results.forEach((r) => {
      if (r.status === 'fulfilled' && r.value && !dedup.has(r.value.url)) {
        dedup.set(r.value.url, r.value);
      }
    });
    if (i + 2 < picks.length) {
      await new Promise((ok) => setTimeout(ok, 90));
    }
  }

  const list = Array.from(dedup.values());
  if (list.length > 0) {
    categoryCache.set(cacheKey, list);
  }
  return list;
}
