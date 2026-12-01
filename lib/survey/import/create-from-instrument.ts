import type { SurveyRecord } from "@/lib/survey/catalog";
import { upsertSurveyRecord } from "@/lib/survey/catalog-store";
import { allocateSurveyId } from "@/lib/survey/create-survey";
import { normalizeSurveySettings } from "@/lib/survey/settings";
import { validateSurveyDraft } from "@/lib/survey/survey-draft";
import {
  parseInstrumentText,
  type InstrumentImportWarning,
} from "./parse-instrument-text";

export type CreateSurveyFromInstrumentResult = {
  survey: SurveyRecord;
  warnings: InstrumentImportWarning[];
};

export function createSurveyFromInstrumentText(input: {
  text: string;
  titleOverride?: string;
  id?: string;
}): CreateSurveyFromInstrumentResult {
  const parsed = parseInstrumentText(input.text);
  const title = (input.titleOverride?.trim() || parsed.title).trim() || "Imported survey";
  const id = allocateSurveyId(input.id?.trim() || title);

  const draft = {
    id,
    title,
    description: parsed.description,
    status: "draft" as const,
    supportedModes: ["all", "single", "section"] as const,
    questions: parsed.questions,
    branching: parsed.branching,
    sections: parsed.sections,
    layout: parsed.layout,
    settings: normalizeSurveySettings(parsed.settings, ["all", "single", "section"]),
  };

  const validation = validateSurveyDraft({
    ...draft,
    supportedModes: [...draft.supportedModes],
  });

  const warnings = [...parsed.warnings];
  if (!validation.ok || !validation.survey) {
    for (const issue of validation.issues) {
      warnings.push({
        severity: issue.severity === "error" ? "warning" : "info",
        message: `Import cleanup: ${issue.message}`,
      });
    }
    // Persist a best-effort draft even if branching validation warns/errors —
    // strip invalid branching so the researcher can open and fix in the builder.
    const safeSurvey: SurveyRecord = {
      id,
      title,
      description: parsed.description,
      status: "draft",
      supportedModes: ["all", "single", "section"],
      questions: parsed.questions,
      branching: [],
      sections: parsed.sections,
      layout: parsed.layout,
      settings: draft.settings,
    };
    const retry = validateSurveyDraft({
      ...safeSurvey,
      settings: draft.settings,
    });
    if (!retry.ok || !retry.survey) {
      throw new Error(
        retry.issues.find((issue) => issue.severity === "error")?.message ??
          "Imported document could not be turned into a survey.",
      );
    }
    warnings.push({
      severity: "warning",
      message:
        "Some branching rules were cleared because they did not validate. Re-add them in the Logic map if needed.",
    });
    return {
      survey: upsertSurveyRecord(retry.survey),
      warnings,
    };
  }

  return {
    survey: upsertSurveyRecord(validation.survey),
    warnings,
  };
}
