export function formatClockHHMM(date: Date = new Date()): string {
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function formatMmSs(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '00:00';
  const total = Math.floor(totalSeconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface EndsAtInfo {
  endTime: string;
  elapsedLabel: string;
  totalLabel: string;
  remainingMin: number;
}

/**
 * Calculates the real-world finish time based on local clock + remaining duration / playback speed.
 */
export function calcEndsAt(
  positionSeconds: number,
  durationSeconds: number,
  playbackSpeed: number = 1,
): EndsAtInfo {
  const safeDuration = Math.max(60, durationSeconds || 58 * 60);
  const clampedPos = Math.max(0, Math.min(safeDuration, positionSeconds || 0));
  const safeSpeed = playbackSpeed > 0 ? playbackSpeed : 1;
  const remainingRealSec = Math.max(0, (safeDuration - clampedPos) / safeSpeed);
  const endDate = new Date(Date.now() + remainingRealSec * 1000);
  return {
    endTime: formatClockHHMM(endDate),
    elapsedLabel: formatMmSs(clampedPos),
    totalLabel: formatMmSs(safeDuration),
    remainingMin: Math.ceil(remainingRealSec / 60),
  };
}
