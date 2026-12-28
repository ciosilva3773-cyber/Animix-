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
  version: '1.0.1',
  versionCode: 2,
  channel: 'stable',
  releaseDate: '2026-12-28',
  releaseTitle: 'Animix v1.0.1 · Correções Android APK',
  minAndroidSdk: 24,
  targetAndroidSdk: 35,
  changelog: [
    'Rotação horizontal nativa real no player com modo tela cheia imersivo',
    'Respeito às áreas seguras da barra de status, câmera frontal e barra de gestos no Android 15',
    'Popup interno na WebView para login com conta Google funcionar diretamente no APK',
    'Retomada rápida de Continuar Assistindo com busca paralela de fontes e watchdog contra travamentos',
  ],
};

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
