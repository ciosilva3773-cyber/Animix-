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
  version: '1.0.2',
  versionCode: 3,
  channel: 'stable',
  releaseDate: '2026-12-28',
  releaseTitle: 'Animix v1.0.2 · Correções de Login Google e Desempenho',
  minAndroidSdk: 24,
  targetAndroidSdk: 35,
  changelog: [
    'Fallback automático de login Google com redirect para evitar bloqueio de popups na WebView',
    'Correção do layout da barra de título no diálogo de autenticação nativa',
    'Otimização de desempenho e redução de uso de CPU no player de vídeo',
    'Tratamento inteligente de botão voltar do Android em todas as telas e modais',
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
