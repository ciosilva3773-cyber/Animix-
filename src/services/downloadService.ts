import { EpisodeVideo, MetaPreview, StreamItem } from '../types/nuvio';
import {
  AnimixDownloadProgressEvent,
  getNativeDownloadsDirPath,
  getNativeLocalPlaybackUrl,
  requestNativeStoragePermission,
} from '../utils/nativeBridge';

export const OFFLINE_MEDIA_CACHE_NAME = 'animix-offline-media-v1';

const activeWebControllers = new Map<string, AbortController>();

export function parseSizeLabelToBytes(sizeLabel?: string): number {
  if (!sizeLabel) return 0;
  const match = sizeLabel.replace(',', '.').match(/([\d.]+)\s*(TB|GB|MB|KB|B)\b/i);
  if (!match) return 0;
  const val = parseFloat(match[1]);
  if (!Number.isFinite(val) || val <= 0) return 0;
  const unit = match[2].toUpperCase();
  if (unit === 'TB') return Math.round(val * 1024 ** 4);
  if (unit === 'GB') return Math.round(val * 1024 ** 3);
  if (unit === 'MB') return Math.round(val * 1024 ** 2);
  if (unit === 'KB') return Math.round(val * 1024);
  return Math.round(val);
}

export function detectExtensionAndMime(url: string): { ext: string; mime: string } {
  const cleanPath = url.split('?')[0].split('#')[0].toLowerCase();
  if (cleanPath.endsWith('.mkv')) return { ext: '.mkv', mime: 'video/x-matroska' };
  if (cleanPath.endsWith('.webm')) return { ext: '.webm', mime: 'video/webm' };
  if (cleanPath.endsWith('.avi')) return { ext: '.avi', mime: 'video/x-msvideo' };
  if (cleanPath.endsWith('.mov')) return { ext: '.mov', mime: 'video/quicktime' };
  return { ext: '.mp4', mime: 'video/mp4' };
}

export function buildDownloadFilename(
  meta: MetaPreview,
  episode?: EpisodeVideo,
  quality?: string,
  ext = '.mp4',
): string {
  const sanitize = (s: string) =>
    s
      .replace(/[/\\?%*:|"<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const seriesName = sanitize(meta.name || 'Anime');
  const q = quality ? `[${sanitize(quality)}]` : '';

  if (episode) {
    const epNum = episode.absoluteEpisode ?? episode.episode;
    const seasonTag = `S${String(episode.season || 1).padStart(2, '0')}E${String(
      episode.episode || epNum,
    ).padStart(2, '0')}`;
    const epTitle =
      episode.title && !episode.title.startsWith('Episódio') ? ` - ${sanitize(episode.title)}` : '';
    return `${seriesName} - Ep.${epNum} (${seasonTag})${epTitle} ${q}${ext}`.trim();
  }

  return `${seriesName} ${q}${ext}`.trim();
}

export interface RealDownloadResult {
  success: boolean;
  filename: string;
  url: string;
  mode: 'native_in_app' | 'web_in_app' | 'magnet' | 'hls_unsupported';
  message: string;
  folderPath?: string;
  mimeType?: string;
}

export function canStreamBeDownloaded(stream: StreamItem): boolean {
  return Boolean(stream.url || stream.externalUrl || stream.infoHash);
}

export function openMagnetLink(magnetUrl: string, title = 'Torrent'): boolean {
  if (typeof window !== 'undefined' && window.AnimixNative?.downloadMedia) {
    try {
      return window.AnimixNative.downloadMedia(magnetUrl, '', title, '');
    } catch {
      // continua para fallback web
    }
  }
  try {
    const a = document.createElement('a');
    a.href = magnetUrl;
    a.click();
    return true;
  } catch {
    return false;
  }
}

export function getOfflineFolderLabel(): string {
  const nativePath = getNativeDownloadsDirPath();
  if (nativePath) return nativePath;
  return 'Armazenamento interno do app (Animix Offline)';
}

function getWebCacheRequestKey(downloadId: string): string {
  return `https://animix.offline/${encodeURIComponent(downloadId)}`;
}

/**
 * Inicia download dentro do próprio aplicativo (estilo Nuvio):
 * - No Android nativo: solicita permissão de armazenamento, cria a pasta Animix e baixa direto com progresso real + retomada Range.
 * - Na Web/PWA: baixa via stream Fetch para o Cache API offline dedicado do app com progresso real.
 */
export async function startInAppMediaDownload(
  downloadId: string,
  meta: MetaPreview,
  stream: StreamItem,
  episode: EpisodeVideo | undefined,
  onProgress: (ev: AnimixDownloadProgressEvent) => void,
): Promise<RealDownloadResult> {
  const targetUrl = (stream.url || stream.externalUrl || '').trim();
  const displayTitle = episode
    ? `${meta.name} - Ep. ${episode.absoluteEpisode ?? episode.episode}`
    : meta.name;

  if (!targetUrl) {
    if (stream.infoHash) {
      const filename = buildDownloadFilename(meta, episode, stream.quality, '.mp4');
      const magnetUrl = stream.infoHash.startsWith('magnet:')
        ? stream.infoHash
        : `magnet:?xt=urn:btih:${stream.infoHash}&dn=${encodeURIComponent(filename)}`;
      const opened = openMagnetLink(magnetUrl, displayTitle);
      return {
        success: opened,
        filename,
        url: magnetUrl,
        mode: 'magnet',
        message: opened
          ? 'Link magnet enviado para o aplicativo de torrent.'
          : 'Não foi possível abrir o link magnet neste dispositivo.',
      };
    }

    return {
      success: false,
      filename: buildDownloadFilename(meta, episode, stream.quality),
      url: '',
      mode: 'web_in_app',
      message: 'Esta fonte não possui link direto disponível para download.',
    };
  }

  if (targetUrl.startsWith('magnet:')) {
    const filename = buildDownloadFilename(meta, episode, stream.quality, '.mp4');
    const opened = openMagnetLink(targetUrl, displayTitle);
    return {
      success: opened,
      filename,
      url: targetUrl,
      mode: 'magnet',
      message: opened
        ? 'Link magnet enviado para o aplicativo de torrent.'
        : 'Não foi possível abrir o link magnet neste dispositivo.',
    };
  }

  const lowerClean = targetUrl.split('?')[0].toLowerCase();
  if (lowerClean.endsWith('.m3u8') || lowerClean.endsWith('.mpd')) {
    return {
      success: false,
      filename: buildDownloadFilename(meta, episode, stream.quality),
      url: targetUrl,
      mode: 'hls_unsupported',
      message:
        'Esta fonte é streaming segmentado (HLS). Escolha uma fonte MP4/MKV para baixar offline dentro do app.',
    };
  }

  const { ext, mime } = detectExtensionAndMime(targetUrl);
  const filename = buildDownloadFilename(meta, episode, stream.quality, ext);

  // 1. Android Nativo: motor embutido (cria pasta Animix, sem downloader externo)
  if (typeof window !== 'undefined' && window.AnimixNative?.startInAppDownload) {
    try {
      await requestNativeStoragePermission();
      const folderPath = getNativeDownloadsDirPath() ?? 'Downloads/Animix';
      const started = window.AnimixNative.startInAppDownload(
        downloadId,
        targetUrl,
        filename,
        displayTitle,
        mime,
      );
      if (started) {
        return {
          success: true,
          filename,
          url: targetUrl,
          mode: 'native_in_app',
          folderPath,
          mimeType: mime,
          message: `Baixando no Animix (${filename})`,
        };
      }
    } catch (err) {
      console.warn('Erro ao iniciar download interno Android:', err);
    }
  }

  // 2. Web / PWA: download interno com progresso real via Fetch + Cache API offline
  const existingCtrl = activeWebControllers.get(downloadId);
  if (existingCtrl) {
    existingCtrl.abort();
  }
  const controller = new AbortController();
  activeWebControllers.set(downloadId, controller);

  void (async () => {
    try {
      const response = await fetch(targetUrl, {
        signal: controller.signal,
        credentials: 'omit',
      });
      if (!response.ok) {
        throw new Error(`Servidor retornou HTTP ${response.status}`);
      }
      const totalBytes = Number(response.headers.get('content-length') || 0);
      const reader = response.body?.getReader();

      if (!reader) {
        const blob = await response.blob();
        if (typeof caches !== 'undefined') {
          const cache = await caches.open(OFFLINE_MEDIA_CACHE_NAME);
          await cache.put(
            getWebCacheRequestKey(downloadId),
            new Response(blob, { headers: { 'Content-Type': blob.type || mime } }),
          );
        }
        const playbackUrl = URL.createObjectURL(blob);
        onProgress({
          id: downloadId,
          status: 'completed',
          progress: 100,
          downloadedBytes: blob.size,
          totalBytes: blob.size,
          localPath: getWebCacheRequestKey(downloadId),
          playbackUrl,
          folderPath: 'Animix Offline (Cache do App)',
        });
        return;
      }

      const chunks: BlobPart[] = [];
      let received = 0;
      let lastEmit = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          const now = Date.now();
          if (now - lastEmit > 250) {
            lastEmit = now;
            const pct = totalBytes > 0 ? Math.min(99, Math.round((received * 100) / totalBytes)) : 0;
            onProgress({
              id: downloadId,
              status: 'downloading',
              progress: pct,
              downloadedBytes: received,
              totalBytes,
              localPath: '',
              playbackUrl: '',
              folderPath: 'Animix Offline (Cache do App)',
            });
          }
        }
      }

      const blob = new Blob(chunks, { type: response.headers.get('content-type') || mime });
      if (typeof caches !== 'undefined') {
        const cache = await caches.open(OFFLINE_MEDIA_CACHE_NAME);
        await cache.put(
          getWebCacheRequestKey(downloadId),
          new Response(blob, { headers: { 'Content-Type': blob.type || mime } }),
        );
      }
      const playbackUrl = URL.createObjectURL(blob);
      onProgress({
        id: downloadId,
        status: 'completed',
        progress: 100,
        downloadedBytes: blob.size,
        totalBytes: Math.max(blob.size, totalBytes),
        localPath: getWebCacheRequestKey(downloadId),
        playbackUrl,
        folderPath: 'Animix Offline (Cache do App)',
      });
    } catch (err) {
      if (controller.signal.aborted) {
        onProgress({
          id: downloadId,
          status: 'paused',
          progress: 0,
          downloadedBytes: 0,
          totalBytes: 0,
          localPath: '',
          playbackUrl: '',
          folderPath: 'Animix Offline (Cache do App)',
        });
        return;
      }
      const msg =
        err instanceof Error && err.message
          ? `Falha ao salvar no navegador (${err.message}). No app Android o download direto é salvo na pasta Animix.`
          : 'Servidor bloqueou o download offline no navegador. Use o APK Android para salvar localmente.';
      onProgress({
        id: downloadId,
        status: 'failed',
        progress: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        localPath: '',
        playbackUrl: '',
        folderPath: 'Animix Offline (Cache do App)',
        error: msg,
      });
    } finally {
      activeWebControllers.delete(downloadId);
    }
  })();

  return {
    success: true,
    filename,
    url: targetUrl,
    mode: 'web_in_app',
    folderPath: 'Animix Offline (Cache do App)',
    mimeType: mime,
    message: `Baixando offline no Animix: ${filename}`,
  };
}

export function pauseInAppDownload(id: string): void {
  if (typeof window !== 'undefined' && window.AnimixNative?.pauseInAppDownload) {
    window.AnimixNative.pauseInAppDownload(id);
  }
  const ctrl = activeWebControllers.get(id);
  if (ctrl) {
    ctrl.abort();
    activeWebControllers.delete(id);
  }
}

export async function deleteInAppDownload(id: string, localPath?: string): Promise<void> {
  const ctrl = activeWebControllers.get(id);
  if (ctrl) {
    ctrl.abort();
    activeWebControllers.delete(id);
  }
  if (typeof window !== 'undefined' && window.AnimixNative?.deleteInAppDownload) {
    window.AnimixNative.deleteInAppDownload(id, localPath || '');
  }
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(OFFLINE_MEDIA_CACHE_NAME);
      await cache.delete(getWebCacheRequestKey(id));
    } catch {
      // ignora erro ao remover do cache offline
    }
  }
}

/**
 * Resolve a melhor URL reproduzível dentro do Player para um item baixado offline.
 */
export async function resolveOfflinePlaybackUrl(dl: {
  id: string;
  localPath?: string;
  playbackUrl?: string;
  videoUrl?: string;
  isCachedInWeb?: boolean;
}): Promise<string> {
  if (dl.localPath) {
    const nativeUrl = getNativeLocalPlaybackUrl(dl.localPath);
    if (nativeUrl) return nativeUrl;
  }
  if (dl.playbackUrl && (dl.playbackUrl.includes('/_capacitor_file_') || dl.playbackUrl.startsWith('blob:'))) {
    return dl.playbackUrl;
  }
  if ((dl.isCachedInWeb || dl.localPath?.startsWith('https://animix.offline/')) && typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(OFFLINE_MEDIA_CACHE_NAME);
      const res = await cache.match(getWebCacheRequestKey(dl.id));
      if (res) {
        const blob = await res.blob();
        return URL.createObjectURL(blob);
      }
    } catch {
      // fallback abaixo
    }
  }
  return dl.playbackUrl || dl.videoUrl || '';
}

/** Compatibilidade com chamadas existentes */
export function startMediaDownload(
  meta: MetaPreview,
  stream: StreamItem,
  episode?: EpisodeVideo,
): RealDownloadResult {
  const { ext, mime } = detectExtensionAndMime((stream.url || stream.externalUrl || '').trim());
  const filename = buildDownloadFilename(meta, episode, stream.quality, ext);
  return {
    success: Boolean(stream.url || stream.externalUrl || stream.infoHash),
    filename,
    url: (stream.url || stream.externalUrl || '').trim(),
    mode: 'native_in_app',
    mimeType: mime,
    message: `Baixando no Animix: ${filename}`,
  };
}
