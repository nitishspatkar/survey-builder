import type { PresentationMode, SurveyRecord, SurveyStatus } from "./catalog";
import { surveyIdExists, upsertSurveyRecord } from "./catalog-store";
import { DEMO_SURVEY } from "./demo-survey";
import { DEFAULT_SURVEY_SETTINGS } from "./settings";
import { createEmptyQuestion } from "./survey-draft";

export function slugifySurveyId(input: string): string {
  const slug = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || `survey-${Date.now()}`;
}

export function allocateSurveyId(preferred: string): string {
  const base = slugifySurveyId(preferred);
  if (!surveyIdExists(base)) {
    return base;
  }
  let suffix = 2;
  while (surveyIdExists(`${base}-${suffix}`)) {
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
    supportedModes: input.supportedModes ?? ["all", "single"],
    settings: { ...DEFAULT_SURVEY_SETTINGS },
    sections: [],
    layout: [{ type: "question", id: "q1" }],
    questions: [createEmptyQuestion("short_text", "q1")],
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

  if (input.template === "pilot") {
    return upsertSurveyRecord({
      ...structuredClone(DEMO_SURVEY),
      id,
      title,
      description:
        input.description?.trim() ||
        DEMO_SURVEY.description,
      status: "draft",
    });
  }

  return upsertSurveyRecord(
    buildBlankSurvey({
      id,
      title,
      description: input.description,
      status: "draft",
    }),
  );
}

export function duplicateSurveyRecord(source: SurveyRecord): SurveyRecord {
  const title = `${source.title.trim() || "Untitled survey"} (copy)`;
  const id = allocateSurveyId(`${source.id}-copy`);
  return upsertSurveyRecord({
    ...structuredClone(source),
    id,
    title,
    status: "draft",
  });
}
