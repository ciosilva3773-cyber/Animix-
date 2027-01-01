export interface AppReleaseInfo {
  appId: string;
  appName: string;
  version: string;
  versionCode: number;
  channel: 'stable' | 'beta';
  releaseDate: string;
  releaseTitle: string;
  minAndroidSdk: number;
  targetAndroidSdk: number;
  changelog: string[];
}

export const APP_RELEASE: AppReleaseInfo = {
  appId: 'app.animix.mobile',
  appName: 'Animix',
  version: '1.0.7',
  versionCode: 8,
  channel: 'stable',
  releaseDate: '2027-01-01',
  releaseTitle: 'Animix v1.0.7 · Busca Cinemeta Anime, Temporadas IMDb/TVDB Exatas e UI Refinada',
  minAndroidSdk: 24,
  targetAndroidSdk: 35,
  changelog: [
    'Busca via Cinemeta filtrada exclusivamente para animes e filmes principais',
    'Episódios completos via Cinemeta/TVDB sem saltos de numeração ou redirecionamentos',
    'Roteamento exato de fontes por temporada do IMDb/TVDB com filtro contra obras erradas',
    'Limpeza visual do destaque na tela inicial sem selo de áudio duplicado',
  ],
};

export function getBundledGithubRepo(): string {
  try {
    const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
    const envRepo = (metaEnv?.['VITE_UPDATE_GITHUB_REPO'] || '').trim();
    return envRepo || 'ciosilva3773-cyber/Animix-';
  } catch {
    return 'ciosilva3773-cyber/Animix-';
  }
}

export interface VersionCheckResponse {
  checkedAt: number;
  currentVersion: string;
  currentVersionCode: number;
  appId: string;
  channel: string;
  source: 'local' | 'github' | 'manifest';
  githubRepo: string | null;
  remoteVersion: string;
  remoteVersionCode: number;
  hasUpdate: boolean;
  apkUrl: string | null;
  apkFileName: string | null;
  apkSizeBytes: number | null;
  releaseUrl: string | null;
  publishedAt: string | null;
  notes: string[];
  error?: string;
}

export function compareSemver(a: string, b: string): number {
  const clean = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function parseExplicitVersionCode(body: string): number | null {
  if (!body) return null;
  const match =
    body.match(/\bversionCode\s*[:=]\s*(\d+)\b/i) ||
    body.match(/\bbuild\s*[:=#]\s*(\d+)\b/i);
  if (match?.[1]) {
    const parsed = parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export function resolveRemoteVersionCode(
  remoteVer: string,
  explicitRemoteCode: number | null,
): number {
  if (explicitRemoteCode !== null) return explicitRemoteCode;
  if (compareSemver(remoteVer, APP_RELEASE.version) === 0) {
    return APP_RELEASE.versionCode;
  }
  return 0;
}

export function isRemoteReleaseNewer(
  remoteVer: string,
  explicitRemoteCode: number | null,
): boolean {
  const cmp = compareSemver(remoteVer, APP_RELEASE.version);
  if (cmp > 0) return true;
  if (cmp < 0) return false;
  return explicitRemoteCode !== null && explicitRemoteCode > APP_RELEASE.versionCode;
}

export function parseReleaseNotes(
  body: string,
  fallbackNotes: string[] = APP_RELEASE.changelog,
): string[] {
  if (!body) return fallbackNotes;
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const rawLine of body.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#') || trimmed.startsWith('<!--') || /^[-*_]{3,}$/.test(trimmed)) {
      continue;
    }

    let line = trimmed
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/^(?:[-*•+]\s+)+/, '')
      .replace(/^\d+\.\s+/, '')
      .replace(/\*+/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!line) continue;
    if (
      /^what'?s changed\b/i.test(line) ||
      /^new contributors\b/i.test(line) ||
      /^full changelog\b/i.test(line) ||
      /^https?:\/\/github\.com\/[^/]+\/[^/]+\/compare\//i.test(line) ||
      /made their first contribution in/i.test(line) ||
      /^versionCode\s*[:=]/i.test(line)
    ) {
      continue;
    }

    // Remove referência de PR/autor no final se vier do auto-notes do GitHub
    line = line.replace(/\s+by\s+@\S+\s+in\s+https?:\/\/\S+$/i, '').trim();
    if (!line) continue;

    const dedupeKey = line.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    cleaned.push(line);

    if (cleaned.length >= 10) break;
  }

  return cleaned.length > 0 ? cleaned : fallbackNotes;
}
