import type { SurveyLayoutItem, SurveyQuestion, SurveyRecord, SurveySection } from "./catalog";

export function allocateSectionId(existing: SurveySection[]): string {
  let suffix = existing.length + 1;
  while (existing.some((section) => section.id === `s${suffix}`)) {
    suffix += 1;
  }
  return `s${suffix}`;
}

export function deriveLayout(
  questions: SurveyQuestion[],
  sections: SurveySection[],
): SurveyLayoutItem[] {
  const layout: SurveyLayoutItem[] = [];
  const emittedSections = new Set<string>();
  const sectionIds = new Set(sections.map((section) => section.id));

  for (const question of questions) {
    if (
      question.sectionId &&
      sectionIds.has(question.sectionId) &&
      !emittedSections.has(question.sectionId)
    ) {
      layout.push({ type: "section", id: question.sectionId });
      emittedSections.add(question.sectionId);
    }
    layout.push({ type: "question", id: question.id });
  }

  for (const section of sections) {
    if (!emittedSections.has(section.id)) {
      layout.push({ type: "section", id: section.id });
      emittedSections.add(section.id);
    }
  }

  return layout;
}

export function normalizeSurveyLayout(survey: SurveyRecord): SurveyLayoutItem[] {
  const sections = survey.sections ?? [];
  const questionIds = new Set(survey.questions.map((question) => question.id));
  const sectionIds = new Set(sections.map((section) => section.id));

  if (Array.isArray(survey.layout) && survey.layout.length > 0) {
    const seen = new Set<string>();
    const cleaned: SurveyLayoutItem[] = [];
    for (const item of survey.layout) {
      const key = `${item.type}:${item.id}`;
      if (seen.has(key)) {
        continue;
      }
      if (item.type === "question" && !questionIds.has(item.id)) {
        continue;
      }
      if (item.type === "section" && !sectionIds.has(item.id)) {
        continue;
      }
      cleaned.push(item);
      seen.add(key);
    }
    for (const question of survey.questions) {
      const key = `question:${question.id}`;
      if (!seen.has(key)) {
        cleaned.push({ type: "question", id: question.id });
        seen.add(key);
      }
    }
    for (const section of sections) {
      const key = `section:${section.id}`;
      if (!seen.has(key)) {
        cleaned.push({ type: "section", id: section.id });
        seen.add(key);
      }
    }
    return cleaned;
  }

  return deriveLayout(survey.questions, sections);
}

export function applyLayoutToQuestions(
  questions: SurveyQuestion[],
  layout: SurveyLayoutItem[],
): SurveyQuestion[] {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const ordered: SurveyQuestion[] = [];
  let currentSectionId: string | undefined;

  for (const item of layout) {
    if (item.type === "section") {
      currentSectionId = item.id;
      continue;
    }
    const question = byId.get(item.id);
    if (!question) {
      continue;
    }
    ordered.push({
      ...question,
      sectionId: currentSectionId,
    });
    byId.delete(item.id);
  }

  for (const leftover of byId.values()) {
    ordered.push({ ...leftover, sectionId: undefined });
  }

  return ordered;
}

/** Move item at fromIndex so it ends up before toIndex in the original list (toIndex === length = append). */
export function moveLayoutItem(
  layout: SurveyLayoutItem[],
  fromIndex: number,
  toIndex: number,
): SurveyLayoutItem[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= layout.length ||
    toIndex > layout.length
  ) {
    return layout;
  }
  // Already in the requested slot (before self, or before the next item).
  if (toIndex === fromIndex || toIndex === fromIndex + 1) {
    return layout;
  }
  const next = [...layout];
  const [item] = next.splice(fromIndex, 1);
  const insertAt = toIndex > fromIndex ? toIndex - 1 : toIndex;
  next.splice(insertAt, 0, item);
  return next;
}

export function sectionTitleMap(sections: SurveySection[]): Map<string, string> {
  return new Map(sections.map((section) => [section.id, section.title]));
}

export function questionSectionFromLayout(
  layout: SurveyLayoutItem[],
  questionId: string,
): string | undefined {
  let current: string | undefined;
  for (const item of layout) {
    if (item.type === "section") {
      current = item.id;
      continue;
    }
    if (item.id === questionId) {
      return current;
    }
  }
  return undefined;
}
