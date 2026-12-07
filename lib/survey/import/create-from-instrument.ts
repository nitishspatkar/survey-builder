import type { QuestionBranching } from "@/lib/survey/branching";
import type { SurveyRecord } from "@/lib/survey/catalog";
import { upsertSurveyRecord } from "@/lib/survey/catalog-store";
import { allocatePublicSlug, allocateSurveyId } from "@/lib/survey/create-survey";
import { normalizeSurveySettings } from "@/lib/survey/settings";
import { validateSurveyDraft } from "@/lib/survey/survey-draft";
import {
  parseInstrumentText,
  type InstrumentImportWarning,
} from "./parse-instrument-text";
import { simplifyFormsStyleSections } from "./simplify-forms-sections";

export type CreateSurveyFromInstrumentResult = {
  survey: SurveyRecord;
  warnings: InstrumentImportWarning[];
};

function pruneBranching(survey: SurveyRecord): {
  branching: QuestionBranching[];
  changed: boolean;
} {
  const questionIds = new Set(survey.questions.map((question) => question.id));
  const sectionIds = new Set((survey.sections ?? []).map((section) => section.id));
  let changed = false;
  const branching: QuestionBranching[] = [];

  for (const entry of survey.branching) {
    if (!questionIds.has(entry.questionId)) {
      changed = true;
      continue;
    }
    const rules = [];
    for (const rule of entry.rules) {
      const dest = rule.destination;
      if (dest.kind === "question") {
        if (!questionIds.has(dest.questionId)) {
          changed = true;
          continue;
        }
        rules.push(rule);
        continue;
      }
      if (dest.kind === "section") {
        const known =
          sectionIds.has(dest.sectionId) ||
          survey.questions.some((question) => question.sectionId === dest.sectionId);
        if (!known) {
          changed = true;
          continue;
        }
        const hasQuestions = survey.questions.some(
          (question) => question.sectionId === dest.sectionId,
        );
        if (!hasQuestions) {
          // Thank-you / end screens often have no questions — treat as survey end.
          changed = true;
          rules.push({
            ...rule,
            destination: { kind: "end" as const },
          });
          continue;
        }
        rules.push(rule);
        continue;
      }
      rules.push(rule);
    }
    if (rules.length === 0 && !entry.defaultDestination) {
      changed = true;
      continue;
    }
    branching.push({ ...entry, rules });
  }

  return { branching, changed };
}

export function createSurveyFromInstrumentText(input: {
  text: string;
  titleOverride?: string;
  id?: string;
}): CreateSurveyFromInstrumentResult {
  const parsed = parseInstrumentText(input.text);
  const title = (input.titleOverride?.trim() || parsed.title).trim() || "Imported survey";
  const id = allocateSurveyId(input.id?.trim() || title);
  const publicSlug = allocatePublicSlug(title);

  const simplified = simplifyFormsStyleSections({
    id,
    title,
    description: parsed.description,
    status: "draft",
    supportedModes: ["all", "single", "section"],
    questions: parsed.questions,
    sections: parsed.sections,
    layout: parsed.layout,
    branching: parsed.branching,
    settings: normalizeSurveySettings(parsed.settings, ["all", "single", "section"]),
  });

  const draftBase = {
    id,
    title,
    description: simplified.survey.description,
    status: "draft" as const,
    supportedModes: ["all", "single", "section"] as const,
    questions: simplified.survey.questions,
    sections: simplified.survey.sections,
    layout: simplified.survey.layout,
    settings: normalizeSurveySettings(
      simplified.survey.settings,
      ["all", "single", "section"],
    ),
  };

  const warnings = [...parsed.warnings, ...simplified.warnings];
  let branching = simplified.survey.branching;
  const pruned = pruneBranching({
    ...draftBase,
    supportedModes: [...draftBase.supportedModes],
    branching,
  });
  branching = pruned.branching;
  if (pruned.changed) {
    warnings.push({
      severity: "info",
      message:
        "Adjusted some imported branch targets (unknown/empty sections were mapped to end or removed).",
    });
  }

  const validation = validateSurveyDraft({
    ...draftBase,
    supportedModes: [...draftBase.supportedModes],
    branching,
  });

  if (validation.ok && validation.survey) {
    return {
      survey: upsertSurveyRecord({ ...validation.survey, publicSlug }),
      warnings,
    };
  }

  for (const issue of validation.issues) {
    warnings.push({
      severity: issue.severity === "error" ? "warning" : "info",
      message: `Import cleanup: ${issue.message}`,
    });
  }

  // Keep as many rules as possible: drop only branching that still fails validation.
  const branchingErrors = validation.issues.filter(
    (issue) =>
      issue.severity === "error" &&
      /branch|rule|destination|unreachable|loop/i.test(issue.message),
  );
  const safeSurvey: SurveyRecord = {
    ...draftBase,
    supportedModes: ["all", "single", "section"],
    branching: branchingErrors.length > 0 ? [] : branching,
    settings: draftBase.settings,
  };
  if (branchingErrors.length > 0) {
    warnings.push({
      severity: "warning",
      message:
        "Some branching rules were cleared because they did not validate. Re-add them in the Logic map if needed.",
    });
  }

  const retry = validateSurveyDraft({
    ...safeSurvey,
    settings: draftBase.settings,
  });
  if (!retry.ok || !retry.survey) {
    throw new Error(
      retry.issues.find((issue) => issue.severity === "error")?.message ??
        "Imported document could not be turned into a survey.",
    );
  }

  return {
    survey: upsertSurveyRecord({ ...retry.survey, publicSlug }),
    warnings,
  };
}
