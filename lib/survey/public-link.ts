/**
 * Participant-facing link names ("public slugs").
 *
 * The survey `id` stays the stable internal key (API paths, responses, uploads).
 * A public slug is an optional, editable, human-friendly alias used in `/s/{slug}`.
 * Old links keep working: the survey id and any previous slug always resolve.
 */

export const PUBLIC_SLUG_MIN_LENGTH = 3;
export const PUBLIC_SLUG_MAX_LENGTH = 48;
/** Target length for auto-suggested slugs (cut at a word boundary). */
export const PUBLIC_SLUG_SUGGESTED_LENGTH = 32;

const RESERVED_SLUGS = new Set([
  "api",
  "admin",
  "researcher",
  "login",
  "logout",
  "new",
  "survey",
  "surveys",
  "s",
  "www",
  "static",
  "_next",
]);

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "to",
  "and",
  "or",
  "for",
  "with",
  "without",
  "in",
  "on",
  "at",
  "by",
  "from",
  "your",
  "our",
  "is",
  "are",
]);

/** Lowercase, collapse anything that is not a-z/0-9 into single hyphens, trim hyphens. */
export function slugifyText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Cut a slug to at most `max` characters without splitting a word when possible. */
export function truncateSlugAtWord(slug: string, max: number): string {
  if (slug.length <= max) {
    return slug;
  }
  const words = slug.split("-");
  let result = "";
  for (const word of words) {
    const next = result ? `${result}-${word}` : word;
    if (next.length > max) {
      break;
    }
    result = next;
  }
  if (result) {
    return result;
  }
  // First word alone is longer than the limit.
  return slug.slice(0, max).replace(/-+$/g, "");
}

/** Short, readable default derived from a title (never ends mid-word). */
export function suggestPublicSlug(title: string): string {
  const full = slugifyText(title);
  if (!full) {
    return "survey";
  }
  if (full.length <= PUBLIC_SLUG_SUGGESTED_LENGTH) {
    return full;
  }
  const words = full.split("-");
  const meaningful = words.filter((word) => !STOPWORDS.has(word));
  const source = meaningful.length >= 2 ? meaningful : words;
  return truncateSlugAtWord(source.join("-"), PUBLIC_SLUG_SUGGESTED_LENGTH) || "survey";
}

/** Clean user input into slug shape (does not enforce length/reserved rules). */
export function normalizePublicSlugInput(input: string): string {
  return slugifyText(input);
}

export function validatePublicSlug(slug: string): string | null {
  if (slug.length < PUBLIC_SLUG_MIN_LENGTH) {
    return `Use at least ${PUBLIC_SLUG_MIN_LENGTH} characters for the public link.`;
  }
  if (slug.length > PUBLIC_SLUG_MAX_LENGTH) {
    return `Public link can be at most ${PUBLIC_SLUG_MAX_LENGTH} characters.`;
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return "Use only lowercase letters, numbers and single hyphens in the public link.";
  }
  if (RESERVED_SLUGS.has(slug)) {
    return `“${slug}” is reserved. Pick a different public link.`;
  }
  return null;
}

type SlugHolder = {
  id: string;
  publicSlug?: string;
  previousPublicSlugs?: string[];
};

export type PublicSlugUpdate =
  | { ok: true; publicSlug?: string; previousPublicSlugs?: string[] }
  | { ok: false; message: string };

/**
 * Decide the new publicSlug/previousPublicSlugs for a survey save.
 * - `requested === undefined`: keep as is (older clients that do not send it).
 * - `""`: clear the slug (the survey id link remains).
 * - otherwise: validate, check uniqueness via `isTaken`, and retire the old slug
 *   into `previousPublicSlugs` so previously shared links keep working.
 */
export function resolvePublicSlugUpdate(
  existing: SlugHolder,
  requested: unknown,
  isTaken: (slug: string) => boolean,
): PublicSlugUpdate {
  const previous = existing.previousPublicSlugs ?? [];
  if (requested === undefined || requested === null) {
    return {
      ok: true,
      publicSlug: existing.publicSlug,
      previousPublicSlugs: previous.length > 0 ? previous : undefined,
    };
  }
  if (typeof requested !== "string") {
    return { ok: false, message: "Invalid public link." };
  }

  const next = normalizePublicSlugInput(requested);
  const current = existing.publicSlug;

  if (next === (current ?? "")) {
    return {
      ok: true,
      publicSlug: current,
      previousPublicSlugs: previous.length > 0 ? previous : undefined,
    };
  }

  if (next !== "") {
    const problem = validatePublicSlug(next);
    if (problem) {
      return { ok: false, message: problem };
    }
    if (next !== existing.id && isTaken(next)) {
      return {
        ok: false,
        message: `The public link “${next}” is already used by another survey.`,
      };
    }
  }

  const retired = [...previous, ...(current ? [current] : [])].filter(
    (slug, index, all) => slug !== next && all.indexOf(slug) === index,
  );
  return {
    ok: true,
    publicSlug: next === "" ? undefined : next,
    previousPublicSlugs: retired.length > 0 ? retired : undefined,
  };
}
