import { EpisodeVideo, MetaPreview, StreamItem } from '../types/nuvio';
import '../utils/nativeBridge';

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

function detectExtensionAndMime(url: string): { ext: string; mime: string } {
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
  mode: 'native' | 'browser' | 'magnet' | 'hls_unsupported';
  message: string;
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

export function startMediaDownload(
  meta: MetaPreview,
  stream: StreamItem,
  episode?: EpisodeVideo,
): RealDownloadResult {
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
      mode: 'browser',
      message: 'Esta fonte não possui link direto disponível para download.',
    };
  }

  // Magnet direto no campo url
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

  // Playlists HLS (.m3u8) não podem ser salvas como um único arquivo .mp4 pelo DownloadManager
  const lowerClean = targetUrl.split('?')[0].toLowerCase();
  if (lowerClean.endsWith('.m3u8') || lowerClean.endsWith('.mpd')) {
    return {
      success: false,
      filename: buildDownloadFilename(meta, episode, stream.quality),
      url: targetUrl,
      mode: 'hls_unsupported',
      message:
        'Esta fonte é streaming segmentado (HLS) e não pode ser baixada diretamente. Escolha outra fonte (MP4/MKV ou Magnet).',
    };
  }

  const { ext, mime } = detectExtensionAndMime(targetUrl);
  const filename = buildDownloadFilename(meta, episode, stream.quality, ext);

  // 1. App Android nativo (DownloadManager real com barra de notificação)
  if (typeof window !== 'undefined' && window.AnimixNative?.downloadMedia) {
    try {
      const handled = window.AnimixNative.downloadMedia(targetUrl, filename, displayTitle, mime);
      if (handled) {
        return {
          success: true,
          filename,
          url: targetUrl,
          mode: 'native',
          message: `Download iniciado: ${filename}`,
        };
      }
    } catch (err) {
      console.warn('Erro ao chamar download nativo:', err);
    }
  }

  // 2. Navegador web / PWA: dispara download real via âncora
  try {
    const a = document.createElement('a');
    a.href = targetUrl;
    a.download = filename;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    return {
      success: true,
      filename,
      url: targetUrl,
      mode: 'browser',
      message: `Download iniciado: ${filename}`,
    };
  } catch {
    return {
      success: false,
      filename,
      url: targetUrl,
      mode: 'browser',
      message: 'Não foi possível iniciar o download automaticamente. Tente copiar o link.',
    };
  }
}
