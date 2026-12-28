import hypeSticker from '../assets/images/sticker_anime_hype_1798452910049.jpg';
import shockSticker from '../assets/images/sticker_anime_shock_1798452910039.jpg';
import popcornSticker from '../assets/images/sticker_anime_popcorn_1798452910134.jpg';
import crySticker from '../assets/images/sticker_anime_cry_1798452910034.jpg';
import cinemaSticker from '../assets/images/sticker_anime_cinema_1798452910848.jpg';
import laughSticker from '../assets/images/sticker_anime_laugh_1798452911465.jpg';
import { SavedGifItem } from '../types/nuvio';

export interface PartyStickerDef {
  id: string;
  label: string;
  shortText: string;
  kind: 'image' | 'badge';
  imageUrl?: string;
  bgGradient?: string;
  accentColor?: string;
  animationClass: string;
}

export const ANIME_IMAGE_STICKERS: PartyStickerDef[] = [
  {
    id: 'stk_hype',
    label: 'Hype máximo!',
    shortText: 'HYPE!',
    kind: 'image',
    imageUrl: hypeSticker,
    animationClass: 'sticker-pop',
  },
  {
    id: 'stk_shock',
    label: 'Chocado!',
    shortText: 'QUE?!',
    kind: 'image',
    imageUrl: shockSticker,
    animationClass: 'sticker-shake',
  },
  {
    id: 'stk_popcorn',
    label: 'Pipoca pronta',
    shortText: 'PIPOCA',
    kind: 'image',
    imageUrl: popcornSticker,
    animationClass: 'sticker-bounce',
  },
  {
    id: 'stk_cry',
    label: 'Chorando muito',
    shortText: 'CHOREI',
    kind: 'image',
    imageUrl: crySticker,
    animationClass: 'sticker-bounce',
  },
  {
    id: 'stk_cinema',
    label: 'Cinema absoluto',
    shortText: 'CINEMA',
    kind: 'image',
    imageUrl: cinemaSticker,
    animationClass: 'sticker-pop',
  },
  {
    id: 'stk_laugh',
    label: 'Rindo demais',
    shortText: 'KKKKK',
    kind: 'image',
    imageUrl: laughSticker,
    animationClass: 'sticker-shake',
  },
];

export const ANIMATED_BADGE_STICKERS: PartyStickerDef[] = [
  {
    id: 'badge_plot_twist',
    label: 'Plot twist',
    shortText: 'PLOT TWIST!',
    kind: 'badge',
    bgGradient: 'linear-gradient(135deg, #E52338 0%, #8B1120 100%)',
    accentColor: '#FFE4E6',
    animationClass: 'sticker-shake',
  },
  {
    id: 'badge_obra_prima',
    label: 'Obra-prima',
    shortText: 'OBRA-PRIMA',
    kind: 'badge',
    bgGradient: 'linear-gradient(135deg, #D97706 0%, #78350F 100%)',
    accentColor: '#FEF3C7',
    animationClass: 'sticker-pop',
  },
  {
    id: 'badge_spoiler',
    label: 'Sem spoiler!',
    shortText: 'SEM SPOILER',
    kind: 'badge',
    bgGradient: 'linear-gradient(135deg, #334155 0%, #0F172A 100%)',
    accentColor: '#F8FAFC',
    animationClass: 'sticker-shake',
  },
  {
    id: 'badge_replay',
    label: 'Volta essa cena',
    shortText: 'REPLAY!',
    kind: 'badge',
    bgGradient: 'linear-gradient(135deg, #0284C7 0%, #0C4A6E 100%)',
    accentColor: '#E0F2FE',
    animationClass: 'sticker-bounce',
  },
  {
    id: 'badge_abertura',
    label: 'Abertura braba',
    shortText: 'OP BOA DEMAIS',
    kind: 'badge',
    bgGradient: 'linear-gradient(135deg, #16A34A 0%, #14532D 100%)',
    accentColor: '#DCFCE7',
    animationClass: 'sticker-bounce',
  },
  {
    id: 'badge_proximo',
    label: 'Bora pro próximo',
    shortText: 'PRÓXIMO EP',
    kind: 'badge',
    bgGradient: 'linear-gradient(135deg, #4F46E5 0%, #1E1B4B 100%)',
    accentColor: '#E0E7FF',
    animationClass: 'sticker-pop',
  },
];

export const ALL_PARTY_STICKERS: PartyStickerDef[] = [
  ...ANIME_IMAGE_STICKERS,
  ...ANIMATED_BADGE_STICKERS,
];

export function getStickerById(id?: string): PartyStickerDef | undefined {
  if (!id) return undefined;
  return ALL_PARTY_STICKERS.find((s) => s.id === id);
}

export const QUICK_REACTIONS = ['🔥', '😂', '😭', '😱', '👏', '❤️'];

export const QUICK_HYPE_PHRASES = [
  'Que cena absurda!',
  'Essa abertura nunca cansa',
  'Não acredito nisso',
  'Chama o próximo episódio',
  'Calma que agora vai ficar bom',
  'Trilha sonora impecável',
];

export function isSafeMediaUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 10 || trimmed.length > 600) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const SAVED_GIFS_KEY = 'animix_saved_gifs_v1';

export function loadSavedGifs(): SavedGifItem[] {
  try {
    const raw = window.localStorage.getItem(SAVED_GIFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedGifItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as SavedGifItem).id === 'string' &&
          typeof (item as SavedGifItem).url === 'string' &&
          isSafeMediaUrl((item as SavedGifItem).url),
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function persistSavedGifs(items: SavedGifItem[]): void {
  try {
    window.localStorage.setItem(SAVED_GIFS_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // ignore storage errors
  }
}

export function extractRoomCodeFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      const fromQuery = url.searchParams.get('sala') || url.searchParams.get('room');
      if (fromQuery) {
        return fromQuery.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 24);
      }
    }
  } catch {
    // fallback to plain room code parsing
  }
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 24);
}
