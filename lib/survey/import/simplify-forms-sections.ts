import type { QuestionBranching, BranchDestination } from "@/lib/survey/branching";
import type {
  SurveyLayoutItem,
  SurveyQuestion,
  SurveyRecord,
} from "@/lib/survey/catalog";
import { deriveLayout } from "@/lib/survey/layout";
import type { InstrumentImportWarning } from "./parse-instrument-text";

function firstQuestionInSection(
  questions: SurveyQuestion[],
  sectionId: string,
): SurveyQuestion | undefined {
  return questions.find((question) => question.sectionId === sectionId);
}

function questionsInSection(
  questions: SurveyQuestion[],
  sectionId: string,
): SurveyQuestion[] {
  return questions.filter((question) => question.sectionId === sectionId);
}

function isGateQuestion(question: SurveyQuestion): boolean {
  if (question.type !== "single_choice") {
    return false;
  }
  if (question.options.length < 2 || question.options.length > 4) {
    return false;
  }
  const normalized = question.options.map((option) => option.trim().toLowerCase());
  const hasYes = normalized.some((option) => /^(yes)\b/.test(option));
  const hasNo = normalized.some((option) => /^(no)\b/.test(option));
  return hasYes && hasNo;
}

function looksLikeGateSectionTitle(title: string): boolean {
  return /consent|participant|screener|screening|eligibility|right kind/i.test(title);
}

function looksLikeEndSectionTitle(title: string): boolean {
  return /thanks?|thank you|end\b|wrong kind|provide your consent|closed/i.test(title);
}

function rewriteDestination(
  destination: BranchDestination,
  questions: SurveyQuestion[],
  removedEmptySectionIds: Set<string>,
): BranchDestination {
  if (destination.kind !== "section") {
    return destination;
  }
  if (removedEmptySectionIds.has(destination.sectionId)) {
    return { kind: "end" };
  }
  const first = firstQuestionInSection(questions, destination.sectionId);
  if (first) {
    return { kind: "question", questionId: first.id };
  }
  return { kind: "end" };
}

function rewriteBranching(
  branching: QuestionBranching[],
  questions: SurveyQuestion[],
  removedEmptySectionIds: Set<string>,
): QuestionBranching[] {
  return branching.map((entry) => ({
    ...entry,
    rules: entry.rules.map((rule) => ({
      ...rule,
      destination: rewriteDestination(rule.destination, questions, removedEmptySectionIds),
    })),
    defaultDestination: entry.defaultDestination
      ? rewriteDestination(entry.defaultDestination, questions, removedEmptySectionIds)
      : undefined,
  }));
}

/**
 * Collapse Google-Forms-style scaffolding:
 * - empty thank-you / end sections
 * - intro-only sections (fold text into survey description)
 * - consecutive single Yes/No gate sections → one Screening section
 */
export function simplifyFormsStyleSections(survey: SurveyRecord): {
  survey: SurveyRecord;
  warnings: InstrumentImportWarning[];
} {
  const warnings: InstrumentImportWarning[] = [];
  let sections = [...(survey.sections ?? [])];
  let questions = [...survey.questions];
  let description = survey.description;
  let layout: SurveyLayoutItem[] =
    survey.layout && survey.layout.length > 0
      ? [...survey.layout]
      : deriveLayout(questions, sections);

  const sectionOrder = layout
    .filter((item) => item.type === "section")
    .map((item) => item.id)
    .filter((id, index, all) => all.indexOf(id) === index);

  // 0) Absorb leftover "Imported content" into the next real section when one exists.
  // Keeps questions/edits; only drops the import fallback shell and folds its intro text.
  const importedId = sectionOrder.find((sectionId) => {
    const section = sections.find((item) => item.id === sectionId);
    return section != null && /^imported content$/i.test(section.title);
  });
  if (importedId && sections.length > 1) {
    const imported = sections.find((section) => section.id === importedId)!;
    const importedIndex = sectionOrder.indexOf(importedId);
    const targetId =
      sectionOrder.slice(importedIndex + 1).find((sectionId) => sectionId !== importedId) ??
      sectionOrder.find((sectionId) => sectionId !== importedId);
    if (targetId) {
      if (imported.description?.trim()) {
        description = [imported.description.trim(), description]
          .filter(Boolean)
          .join("\n\n");
      }
      questions = questions.map((question) =>
        question.sectionId === importedId
          ? { ...question, sectionId: targetId }
          : question,
      );
      sections = sections.filter((section) => section.id !== importedId);
      layout = layout.filter(
        (item) => !(item.type === "section" && item.id === importedId),
      );
      warnings.push({
        severity: "info",
        message:
          "Moved questions out of the import fallback section into the next real section.",
      });
    }
  }

  const orderedSectionIds = layout
    .filter((item) => item.type === "section")
    .map((item) => item.id)
    .filter((id, index, all) => all.indexOf(id) === index);

  const removedEmpty = new Set<string>();
  let foldedIntro = false;

  // 1) Fold / remove empty sections (intro + end screens).
  for (const sectionId of orderedSectionIds) {
    const section = sections.find((item) => item.id === sectionId);
    if (!section) continue;
    const kids = questionsInSection(questions, sectionId);
    if (kids.length > 0) continue;

    if (
      section.description?.trim() &&
      (/introduction/i.test(section.title) ||
        (!foldedIntro && !looksLikeEndSectionTitle(section.title)))
    ) {
      description = [description, section.description.trim()]
        .filter(Boolean)
        .join("\n\n");
      foldedIntro = true;
    }
    removedEmpty.add(sectionId);
  }

  if (removedEmpty.size > 0) {
    sections = sections.filter((section) => !removedEmpty.has(section.id));
    layout = layout.filter(
      (item) => !(item.type === "section" && removedEmpty.has(item.id)),
    );
    warnings.push({
      severity: "info",
      message: `Collapsed ${removedEmpty.size} empty Forms-style section(s) (intro/end screens). Branch targets to those screens now end the survey.`,
    });
  }

  // 2) Rewrite section jumps to first question (or end) so merges stay correct.
  let branching = rewriteBranching(survey.branching, questions, removedEmpty);

  // 3) Merge consecutive single-question gate sections into one Screening section.
  const remainingOrder = layout
    .filter((item) => item.type === "section")
    .map((item) => item.id)
    .filter((id, index, all) => all.indexOf(id) === index);

  type Run = { ids: string[] };
  const runs: Run[] = [];
  let currentRun: string[] = [];

  const flushRun = () => {
    if (currentRun.length >= 2) {
      runs.push({ ids: [...currentRun] });
    }
    currentRun = [];
  };

  for (const sectionId of remainingOrder) {
    const section = sections.find((item) => item.id === sectionId);
    const kids = questionsInSection(questions, sectionId);
    const gate =
      kids.length === 1 &&
      isGateQuestion(kids[0]!) &&
      (looksLikeGateSectionTitle(section?.title ?? "") ||
        /consent|participant|right kind/i.test(kids[0]!.prompt));

    if (gate) {
      currentRun.push(sectionId);
    } else {
      flushRun();
    }
  }
  flushRun();

  let mergedGateSections = 0;
  for (const run of runs) {
    const keepId = run.ids[0]!;
    const dropIds = run.ids.slice(1);
    questions = questions.map((question) =>
      question.sectionId && dropIds.includes(question.sectionId)
        ? { ...question, sectionId: keepId }
        : question,
    );
    sections = sections
      .filter((section) => !dropIds.includes(section.id))
      .map((section) =>
        section.id === keepId
          ? {
              ...section,
              title: "Screening",
              description:
                section.description ||
                "Confirm consent and eligibility before continuing.",
              reveal: "progressive" as const,
            }
          : section,
      );
    layout = layout.filter(
      (item) => !(item.type === "section" && dropIds.includes(item.id)),
    );
    mergedGateSections += dropIds.length;
  }

  if (mergedGateSections > 0) {
    warnings.push({
      severity: "info",
      message: `Merged ${mergedGateSections + runs.length} single-question gate section(s) into Screening (Forms-style jumps are not needed as separate sections here).`,
    });
  }

  // Rebuild a clean layout from the simplified structure.
  layout = deriveLayout(questions, sections);

  return {
    survey: {
      ...survey,
      description,
      sections,
      questions,
      branching,
      layout,
    },
    warnings,
  };
}
