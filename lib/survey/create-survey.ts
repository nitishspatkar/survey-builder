import type { PresentationMode, SurveyRecord, SurveyStatus } from "./catalog";
import { publicRefTaken, upsertSurveyRecord } from "./catalog-store";
import { DEMO_SURVEY } from "./demo-survey";
import {
  slugifyText,
  suggestPublicSlug,
  truncateSlugAtWord,
} from "./public-link";
import { DEFAULT_SURVEY_SETTINGS } from "./settings";

/** Internal ids are cut at a word boundary so they never end mid-word. */
const SURVEY_ID_MAX_LENGTH = 48;

export function slugifySurveyId(input: string): string {
  const slug = truncateSlugAtWord(slugifyText(input), SURVEY_ID_MAX_LENGTH);
  return slug || `survey-${Date.now()}`;
}

export function allocateSurveyId(preferred: string): string {
  const base = slugifySurveyId(preferred);
  // Avoid ids that collide with another survey's id or public/retired slug.
  if (!publicRefTaken(base)) {
    return base;
  }
  let suffix = 2;
  while (publicRefTaken(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

/** Short default participant link for a new survey (unique across all links). */
export function allocatePublicSlug(title: string, exceptSurveyId?: string): string {
  const base = suggestPublicSlug(title);
  if (!publicRefTaken(base, exceptSurveyId)) {
    return base;
  }
  let suffix = 2;
  while (publicRefTaken(`${base}-${suffix}`, exceptSurveyId)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

export function buildBlankSurvey(input: {
  id: string;
  title: string;
  description?: string;
  status?: SurveyStatus;
  supportedModes?: PresentationMode[];
}): SurveyRecord {
  return {
    id: input.id,
    title: input.title.trim(),
    description: input.description?.trim() ?? "",
    status: input.status ?? "draft",
    supportedModes: input.supportedModes ?? ["all", "single", "section"],
    settings: { ...DEFAULT_SURVEY_SETTINGS },
    sections: [],
    layout: [],
    questions: [],
    branching: [],
  };
}

export function createSurveyRecord(input: {
  id?: string;
  title: string;
  description?: string;
  template?: "blank" | "pilot";
}): SurveyRecord {
  const title = input.title.trim();
  if (!title) {
    throw new Error("Survey title is required.");
  }
  const preferred = input.id?.trim() || title;
  const id = allocateSurveyId(preferred);
  const publicSlug = allocatePublicSlug(title);

  if (input.template === "pilot") {
    return upsertSurveyRecord({
      ...structuredClone(DEMO_SURVEY),
      id,
      title,
      description:
        input.description?.trim() ||
        DEMO_SURVEY.description,
      status: "draft",
      publicSlug,
      previousPublicSlugs: undefined,
    });
  }

  return upsertSurveyRecord({
    ...buildBlankSurvey({
      id,
      title,
      description: input.description,
      status: "draft",
    }),
    publicSlug,
  });
}

export function duplicateSurveyRecord(source: SurveyRecord): SurveyRecord {
  const title = `${source.title.trim() || "Untitled survey"} (copy)`;
  const id = allocateSurveyId(`${source.id}-copy`);
  return upsertSurveyRecord({
    ...structuredClone(source),
    id,
    title,
    status: "draft",
    // Never copy links: slugs must stay unique per survey.
    publicSlug: allocatePublicSlug(title),
    previousPublicSlugs: undefined,
  });
}
