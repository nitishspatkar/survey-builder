/** Unfinished drafts are kept this long so a participant can return during a typical open period. */
export const DRAFT_RETENTION_DAYS = 90;

export const DRAFT_TTL_MS = DRAFT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function isDraftExpired(updatedAt: string, now = Date.now()): boolean {
  const updated = Date.parse(updatedAt);
  return Number.isFinite(updated) && now - updated > DRAFT_TTL_MS;
}
