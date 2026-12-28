import { ThemeId } from '../types/nuvio';

export interface ThemeDefinition {
  id: ThemeId;
  label: string;
  accent: string;
  accentHover: string;
  accentInk: string;
  accentSoft: string;
  accentGlow: string;
  appIcon: string;
  wordmark: string;
}

export const NUVIO_THEMES: Record<Exclude<ThemeId, 'custom'>, ThemeDefinition> = {
  crimson: {
    id: 'crimson',
    label: 'Crimson',
    accent: '#E52338',
    accentHover: '#FF4D5A',
    accentInk: '#FFFFFF',
    accentSoft: 'rgba(229, 35, 56, 0.16)',
    accentGlow: 'rgba(229, 35, 56, 0.35)',
    appIcon: '/assets/brand/app_icon_original.png',
    wordmark: '/assets/brand/app_logo_wordmark_original.png',
  },
  coral: {
    id: 'coral',
    label: 'Coral Cinema',
    accent: '#FF4D5A',
    accentHover: '#FF6B76',
    accentInk: '#FFFFFF',
    accentSoft: 'rgba(255, 77, 90, 0.16)',
    accentGlow: 'rgba(255, 77, 90, 0.35)',
    appIcon: '/assets/brand/app_icon_rose_gold.png',
    wordmark: '/assets/brand/app_logo_wordmark_rose_gold.png',
  },
  ruby: {
    id: 'ruby',
    label: 'Ruby Dark',
    accent: '#C81E32',
    accentHover: '#DF2B41',
    accentInk: '#FFFFFF',
    accentSoft: 'rgba(200, 30, 50, 0.18)',
    accentGlow: 'rgba(200, 30, 50, 0.35)',
    appIcon: '/assets/brand/app_icon_copper.png',
    wordmark: '/assets/brand/app_logo_wordmark_copper.png',
  },
  original: {
    id: 'original',
    label: 'Original',
    accent: '#F5F5F7',
    accentHover: '#E0E0E6',
    accentInk: '#090909',
    accentSoft: 'rgba(245, 245, 247, 0.14)',
    accentGlow: 'rgba(245, 245, 247, 0.22)',
    appIcon: '/assets/brand/app_icon_original.png',
    wordmark: '/assets/brand/app_logo_wordmark_original.png',
  },
  arctic_blue: {
    id: 'arctic_blue',
    label: 'Arctic Blue',
    accent: '#6CC4FF',
    accentHover: '#8DD1FF',
    accentInk: '#061926',
    accentSoft: 'rgba(108, 196, 255, 0.15)',
    accentGlow: 'rgba(108, 196, 255, 0.28)',
    appIcon: '/assets/brand/app_icon_arctic_blue.png',
    wordmark: '/assets/brand/app_logo_wordmark_arctic_blue.png',
  },
  emerald: {
    id: 'emerald',
    label: 'Jade',
    accent: '#3FD49A',
    accentHover: '#5CE0AD',
    accentInk: '#052116',
    accentSoft: 'rgba(63, 212, 154, 0.15)',
    accentGlow: 'rgba(63, 212, 154, 0.26)',
    appIcon: '/assets/brand/app_icon_emerald.png',
    wordmark: '/assets/brand/app_logo_wordmark_emerald.png',
  },
  rose_gold: {
    id: 'rose_gold',
    label: 'Rose Gold',
    accent: '#E6A79E',
    accentHover: '#EEBAB2',
    accentInk: '#28110E',
    accentSoft: 'rgba(230, 167, 158, 0.16)',
    accentGlow: 'rgba(230, 167, 158, 0.28)',
    appIcon: '/assets/brand/app_icon_rose_gold.png',
    wordmark: '/assets/brand/app_logo_wordmark_rose_gold.png',
  },
  copper: {
    id: 'copper',
    label: 'Copper',
    accent: '#D98B5F',
    accentHover: '#E3A17B',
    accentInk: '#261206',
    accentSoft: 'rgba(217, 139, 95, 0.16)',
    accentGlow: 'rgba(217, 139, 95, 0.28)',
    appIcon: '/assets/brand/app_icon_copper.png',
    wordmark: '/assets/brand/app_logo_wordmark_copper.png',
  },
  graphite: {
    id: 'graphite',
    label: 'Graphite',
    accent: '#B3BAC5',
    accentHover: '#C8CDD6',
    accentInk: '#111317',
    accentSoft: 'rgba(179, 186, 197, 0.15)',
    accentGlow: 'rgba(179, 186, 197, 0.24)',
    appIcon: '/assets/brand/app_icon_graphite.png',
    wordmark: '/assets/brand/app_logo_wordmark_graphite.png',
  },
  gold: {
    id: 'gold',
    label: 'Gold',
    accent: '#E8C15D',
    accentHover: '#F0D07B',
    accentInk: '#241A02',
    accentSoft: 'rgba(232, 193, 93, 0.16)',
    accentGlow: 'rgba(232, 193, 93, 0.28)',
    appIcon: '/assets/brand/app_icon_gold.png',
    wordmark: '/assets/brand/app_logo_wordmark_gold.png',
  },
};

export const REDESIGN_ACCENTS = [NUVIO_THEMES.crimson, NUVIO_THEMES.coral, NUVIO_THEMES.ruby];
export const THEME_LIST: ThemeDefinition[] = Object.values(NUVIO_THEMES);

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const valid = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '8');
  const num = parseInt(valid.slice(0, 6), 16);
  if (Number.isNaN(num)) return [229, 35, 56];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function getContrastInk(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#090909' : '#FFFFFF';
}

export function applyNuvioTheme(themeId: ThemeId, amoledEnabled: boolean, customHex: string) {
  const root = document.documentElement;
  if (amoledEnabled) {
    root.style.setProperty('--nuvio-bg', '#000000');
    root.style.setProperty('--nuvio-surface', '#0D0D0F');
    root.style.setProperty('--nuvio-surface-elevated', '#161619');
    root.style.setProperty('--nuvio-surface-glass', 'rgba(10, 10, 12, 0.86)');
    root.style.setProperty('--nuvio-border', 'rgba(255, 255, 255, 0.09)');
  } else {
    root.style.setProperty('--nuvio-bg', '#090909');
    root.style.setProperty('--nuvio-surface', '#171717');
    root.style.setProperty('--nuvio-surface-elevated', '#202020');
    root.style.setProperty('--nuvio-surface-glass', 'rgba(20, 20, 22, 0.72)');
    root.style.setProperty('--nuvio-border', 'rgba(255, 255, 255, 0.08)');
  }

  if (themeId === 'custom') {
    const [r, g, b] = hexToRgb(customHex);
    root.style.setProperty('--nuvio-accent', customHex);
    root.style.setProperty('--nuvio-accent-hover', `rgba(${r}, ${g}, ${b}, 0.86)`);
    root.style.setProperty('--nuvio-accent-ink', getContrastInk(customHex));
    root.style.setProperty('--nuvio-accent-soft', `rgba(${r}, ${g}, ${b}, 0.16)`);
    root.style.setProperty('--nuvio-accent-glow', `rgba(${r}, ${g}, ${b}, 0.35)`);
    return;
  }

  const def = NUVIO_THEMES[themeId] ?? NUVIO_THEMES.crimson;
  root.style.setProperty('--nuvio-accent', def.accent);
  root.style.setProperty('--nuvio-accent-hover', def.accentHover);
  root.style.setProperty('--nuvio-accent-ink', def.accentInk);
  root.style.setProperty('--nuvio-accent-soft', def.accentSoft);
  root.style.setProperty('--nuvio-accent-glow', def.accentGlow);
}

export function getThemeWordmark(themeId: ThemeId): string {
  if (themeId === 'custom') return NUVIO_THEMES.original.wordmark;
  return NUVIO_THEMES[themeId]?.wordmark ?? NUVIO_THEMES.original.wordmark;
}
