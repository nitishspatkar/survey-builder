const MAX_DURATION_MS = 24 * 60 * 60 * 1000;

export function computeDurationMs(
  startedAt: string | undefined,
  submittedAt: string,
): number | undefined {
  if (!startedAt?.trim()) {
    return undefined;
  }
  const start = Date.parse(startedAt);
  const end = Date.parse(submittedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return undefined;
  }
  const durationMs = end - start;
  if (durationMs > MAX_DURATION_MS) {
    return undefined;
  }
  return durationMs;
}

export function formatDurationMinutes(durationMs: number | undefined): string {
  if (durationMs == null || !Number.isFinite(durationMs) || durationMs < 0) {
    return "—";
  }
  const totalSeconds = Math.round(durationMs / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds}s`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes === 0 ? `${hours}h` : `${hours}h ${remMinutes}m`;
}
