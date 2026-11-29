type RateBucket = {
  count: number;
  resetAt: number;
};

const RATE_KEY = "__surveyBuilderSpamBuckets__";
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 8;

function getBuckets(): Map<string, RateBucket> {
  const globalState = globalThis as typeof globalThis & {
    [RATE_KEY]?: Map<string, RateBucket>;
  };
  if (!globalState[RATE_KEY]) {
    globalState[RATE_KEY] = new Map();
  }
  return globalState[RATE_KEY];
}

export function isHoneypotTriggered(value: unknown): boolean {
  return typeof value === "string" ? value.trim().length > 0 : Boolean(value);
}

export function checkSubmissionRateLimit(key: string): {
  ok: boolean;
  message?: string;
} {
  const buckets = getBuckets();
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { ok: true };
  }
  if (existing.count >= MAX_PER_WINDOW) {
    return {
      ok: false,
      message: "Too many submissions from this device. Please try again shortly.",
    };
  }
  existing.count += 1;
  return { ok: true };
}

export function resetSpamGuardForTests(): void {
  getBuckets().clear();
}
