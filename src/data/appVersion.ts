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
  version: '1.0.5',
  versionCode: 6,
  channel: 'stable',
  releaseDate: '2026-12-30',
  releaseTitle: 'Animix v1.0.5 · Novo Player Personalizado, Reprodução Unificada e Sinopses Organizadas',
  minAndroidSdk: 24,
  targetAndroidSdk: 35,
  changelog: [
    'Novo layout do player com controles centralizados, previsão de término e dock de 5 ações',
    'Menu Reprodução unificado com seletor de velocidade (0.75x a 2.0x), qualidade e fontes',
    'Botão Pular abertura posicionado exclusivamente no canto inferior direito',
    'Sinopses divididas em parágrafos com botão Ver mais / Ver menos na página de detalhes',
    'Otimização de GIFs em WebP no chat e toque instantâneo para exibir/ocultar controles do player',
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
