import type { StreamItem } from '../types/nuvio';

export type QualitySelectionMode = 'auto' | string; // 'auto', 'hls:0', 'res:1080', etc.

export interface HlsLevelSummary {
  index: number;
  height?: number;
  width?: number;
  bitrate?: number;
  name?: string;
}

export interface QualityOption {
  id: string;
  label: string;
  shortLabel: string;
  height: number;
  bitrateBps?: number;
  sublabel?: string;
  kind: 'hls' | 'stream';
  hlsLevelIndex?: number;
  stream?: StreamItem;
}

export interface NetworkSpeedSnapshot {
  mbps: number | null;
  source: 'hls' | 'measured' | 'network_api' | 'unknown';
  saveData: boolean;
  effectiveType: string | null;
}

interface NetworkInfoLike {
  downlink?: number;
  effectiveType?: string;
  saveData?: boolean;
}

export function formatQualityLabel(height: number): { label: string; shortLabel: string } {
  if (height >= 2000) return { label: '2160p (4K)', shortLabel: '4K' };
  if (height >= 1400) return { label: '1440p (2K)', shortLabel: '1440p' };
  if (height >= 1000) return { label: '1080p (Full HD)', shortLabel: '1080p' };
  if (height >= 700) return { label: '720p (HD)', shortLabel: '720p' };
  if (height >= 460) return { label: '480p (SD)', shortLabel: '480p' };
  if (height >= 340) return { label: '360p', shortLabel: '360p' };
  if (height >= 200) return { label: '240p', shortLabel: '240p' };
  return { label: height > 0 ? `${height}p` : 'HD', shortLabel: height > 0 ? `${height}p` : 'HD' };
}

export function formatBitrateMbps(bitrateBps?: number): string | undefined {
  if (!bitrateBps || !Number.isFinite(bitrateBps) || bitrateBps <= 0) return undefined;
  const mbps = bitrateBps / 1_000_000;
  if (mbps >= 10) return `${mbps.toFixed(0)} Mbps`;
  if (mbps >= 1) return `${mbps.toFixed(1).replace('.', ',')} Mbps`;
  return `${Math.round(bitrateBps / 1000)} kbps`;
}

export function formatNetworkSpeedLabel(mbps: number | null): string {
  if (mbps === null || !Number.isFinite(mbps) || mbps <= 0) return 'Medindo rede...';
  if (mbps >= 100) return `${Math.round(mbps)} Mbps`;
  if (mbps >= 10) return `${mbps.toFixed(1).replace('.', ',')} Mbps`;
  return `${mbps.toFixed(2).replace('.', ',')} Mbps`;
}

export function parseStreamResolutionHeight(stream: StreamItem): number {
  const quality = (stream.quality || '').toUpperCase();
  const hay = `${quality} ${stream.title || ''} ${stream.subtitle || ''}`.toUpperCase();

  if (quality === '4K' || /\b(2160P|4K|UHD)\b/.test(hay)) return 2160;
  if (/\b(1440P|2K|QHD)\b/.test(hay)) return 1440;
  if (quality === '1080P' || /\b(1080P|FHD|FULL\s*HD)\b/.test(hay)) return 1080;
  if (quality === '720P' || /\b720P\b/.test(hay)) return 720;
  if (/\b480P\b/.test(hay)) return 480;
  if (/\b360P\b/.test(hay)) return 360;
  if (/\b240P\b/.test(hay)) return 240;
  if (quality === 'SD') return 480;
  return 720; // 'HD' or unspecified defaults to 720p
}

export function inferAudioBucket(stream: StreamItem): 'dual' | 'dub' | 'sub' {
  const text = `${stream.title || ''} ${stream.subtitle || ''} ${stream.audio || ''}`.toLowerCase();
  if (text.includes('dual')) return 'dual';
  if (text.includes('dub') || text.includes('pt-br') || text.includes('português') || text.includes('portugues')) {
    return 'dub';
  }
  return 'sub';
}

export function readBrowserNetworkInfo(): {
  downlinkMbps: number | null;
  effectiveType: string | null;
  saveData: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { downlinkMbps: null, effectiveType: null, saveData: false };
  }
  const nav = navigator as unknown as {
    connection?: NetworkInfoLike;
    mozConnection?: NetworkInfoLike;
    webkitConnection?: NetworkInfoLike;
  };
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  if (!conn) {
    return { downlinkMbps: null, effectiveType: null, saveData: false };
  }
  const downlink =
    typeof conn.downlink === 'number' && Number.isFinite(conn.downlink) && conn.downlink > 0
      ? conn.downlink
      : null;
  const effectiveType = typeof conn.effectiveType === 'string' ? conn.effectiveType : null;
  return {
    downlinkMbps: downlink,
    effectiveType,
    saveData: Boolean(conn.saveData),
  };
}

export function resolveNetworkSpeedSnapshot(
  hlsBandwidthBps?: number | null,
  measuredMbps?: number | null,
  browserInfo?: { downlinkMbps: number | null; effectiveType: string | null; saveData: boolean },
): NetworkSpeedSnapshot {
  const info = browserInfo ?? readBrowserNetworkInfo();

  if (typeof hlsBandwidthBps === 'number' && Number.isFinite(hlsBandwidthBps) && hlsBandwidthBps > 50_000) {
    return {
      mbps: hlsBandwidthBps / 1_000_000,
      source: 'hls',
      saveData: info.saveData,
      effectiveType: info.effectiveType,
    };
  }
  if (typeof measuredMbps === 'number' && Number.isFinite(measuredMbps) && measuredMbps > 0.05) {
    return {
      mbps: measuredMbps,
      source: 'measured',
      saveData: info.saveData,
      effectiveType: info.effectiveType,
    };
  }
  if (info.downlinkMbps !== null) {
    return {
      mbps: info.downlinkMbps,
      source: 'network_api',
      saveData: info.saveData,
      effectiveType: info.effectiveType,
    };
  }
  return {
    mbps: null,
    source: 'unknown',
    saveData: info.saveData,
    effectiveType: info.effectiveType,
  };
}

/**
 * YouTube-inspired conservative target resolution ladder based on real bandwidth (Mbps).
 */
export function pickTargetHeightForNetwork(snapshot: NetworkSpeedSnapshot): number {
  if (snapshot.saveData) return 360;
  const eff = (snapshot.effectiveType || '').toLowerCase();
  if (eff === 'slow-2g' || eff === '2g') return 360;

  const mbps = snapshot.mbps;
  if (mbps === null || !Number.isFinite(mbps) || mbps <= 0) {
    if (eff === '3g') return 480;
    return 1080;
  }

  if (mbps < 1.2) return 360;
  if (mbps < 2.8) return 480;
  if (mbps < 6.0) return 720;
  if (mbps < 16.0) return 1080;
  return 2160;
}

/**
 * Smooth EWMA throughput estimator (avoids erratic jumps between single HLS fragments).
 */
export function smoothBandwidthMbps(prevMbps: number | null, sampleMbps: number): number {
  if (!Number.isFinite(sampleMbps) || sampleMbps <= 0) return prevMbps ?? 0;
  const clamped = Math.max(0.1, Math.min(500, sampleMbps));
  if (prevMbps === null || !Number.isFinite(prevMbps) || prevMbps <= 0) return clamped;
  // Slightly faster reaction to drops so playback stays buffer-free
  const alpha = clamped < prevMbps ? 0.45 : 0.25;
  return prevMbps * (1 - alpha) + clamped * alpha;
}

export function buildHlsQualityOptions(levels: HlsLevelSummary[]): QualityOption[] {
  if (!levels || levels.length === 0) return [];
  const byHeight = new Map<number, HlsLevelSummary>();

  levels.forEach((lvl) => {
    const inferredHeight =
      lvl.height && lvl.height > 0
        ? lvl.height
        : lvl.width && lvl.width > 0
          ? Math.round((lvl.width * 9) / 16)
          : 0;
    const key = inferredHeight > 0 ? inferredHeight : -(lvl.index + 1);
    const prev = byHeight.get(key);
    if (!prev || (lvl.bitrate || 0) > (prev.bitrate || 0)) {
      byHeight.set(key, { ...lvl, height: inferredHeight });
    }
  });

  return Array.from(byHeight.values())
    .sort((a, b) => {
      const hDiff = (b.height || 0) - (a.height || 0);
      if (hDiff !== 0) return hDiff;
      return (b.bitrate || 0) - (a.bitrate || 0);
    })
    .map((lvl) => {
      const height = lvl.height || 720;
      const { label, shortLabel } = formatQualityLabel(height);
      const bitrateLabel = formatBitrateMbps(lvl.bitrate);
      return {
        id: `hls:${lvl.index}`,
        label: lvl.height && lvl.height > 0 ? label : lvl.name || label,
        shortLabel: lvl.height && lvl.height > 0 ? shortLabel : lvl.name || shortLabel,
        height,
        bitrateBps: lvl.bitrate,
        sublabel: bitrateLabel,
        kind: 'hls' as const,
        hlsLevelIndex: lvl.index,
      };
    });
}

export function buildStreamQualityOptions(
  streams: StreamItem[],
  currentStream: StreamItem | null,
): QualityOption[] {
  const playable = streams.filter((s) => Boolean(s.url && s.isDirectPlayable));
  if (playable.length === 0) return [];

  const targetAudio = currentStream ? inferAudioBucket(currentStream) : null;
  const targetAddon = currentStream?.addonId || null;

  const grouped = new Map<number, StreamItem[]>();
  playable.forEach((st) => {
    const h = parseStreamResolutionHeight(st);
    const list = grouped.get(h) ?? [];
    list.push(st);
    grouped.set(h, list);
  });

  const pickBest = (list: StreamItem[]): StreamItem => {
    const score = (st: StreamItem) => {
      let s = 0;
      if (currentStream && st.url === currentStream.url) s += 100;
      if (targetAudio && inferAudioBucket(st) === targetAudio) s += 25;
      if (targetAddon && st.addonId === targetAddon) s += 15;
      if (st.url && /\.m3u8(\?|$|#)/i.test(st.url)) s += 3;
      return s;
    };
    return [...list].sort((a, b) => score(b) - score(a))[0];
  };

  return Array.from(grouped.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([height, list]) => {
      const best = pickBest(list);
      const { label, shortLabel } = formatQualityLabel(height);
      return {
        id: `res:${height}`,
        label,
        shortLabel,
        height,
        sublabel: best.addonName
          ? list.length > 1
            ? `${best.addonName} · +${list.length - 1} fonte${list.length - 1 > 1 ? 's' : ''}`
            : best.addonName
          : undefined,
        kind: 'stream' as const,
        stream: best,
      };
    });
}

export function selectQualityOptionForHeight(
  options: QualityOption[],
  targetHeight: number,
): QualityOption | null {
  if (options.length === 0) return null;
  const sortedAsc = [...options].sort((a, b) => {
    if (a.height !== b.height) return a.height - b.height;
    return (a.bitrateBps || 0) - (b.bitrateBps || 0);
  });

  // Highest option <= targetHeight
  const fitting = sortedAsc.filter((o) => o.height <= targetHeight);
  if (fitting.length > 0) {
    return fitting[fitting.length - 1];
  }
  // Fallback to lowest available quality so slow networks can still play
  return sortedAsc[0];
}

export function mapDefaultQualityToHeight(
  defaultQuality: 'auto' | '4K' | '1080p' | '720p' | undefined,
): number | null {
  if (!defaultQuality || defaultQuality === 'auto') return null;
  if (defaultQuality === '4K') return 2160;
  if (defaultQuality === '1080p') return 1080;
  if (defaultQuality === '720p') return 720;
  return null;
}
