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
    // Do not re-append unused sections. Layout is the editor source of truth;
    // empty leftovers (e.g. deleted "Imported content") must not reappear.
    return cleaned;
  }

  return deriveLayout(survey.questions, sections);
}

/** Keep only sections that still appear as layout markers. */
export function pruneSectionsToLayout(
  sections: SurveySection[],
  layout: SurveyLayoutItem[],
): SurveySection[] {
  const keep = new Set(
    layout.filter((item) => item.type === "section").map((item) => item.id),
  );
  return sections.filter((section) => keep.has(section.id));
}

/**
 * Collapse duplicate section ids (same id twice in sections[]).
 * Prefers a non-"Imported content" title when both exist.
 */
export function dedupeSectionsById(sections: SurveySection[]): SurveySection[] {
  const byId = new Map<string, SurveySection>();
  const order: string[] = [];
  for (const section of sections) {
    const existing = byId.get(section.id);
    if (!existing) {
      order.push(section.id);
      byId.set(section.id, section);
      continue;
    }
    const existingImported = /^imported content$/i.test(existing.title.trim());
    const nextImported = /^imported content$/i.test(section.title.trim());
    if (existingImported && !nextImported) {
      byId.set(section.id, section);
    } else if (!existingImported && nextImported) {
      // keep existing
    } else {
      byId.set(section.id, section);
    }
  }
  return order.map((id) => byId.get(id)!);
}

/**
 * Sync questions/layout/sections so Preview and Edit agree.
 * Layout wins for membership; orphan/duplicate section records are dropped.
 */
export function reconcileSurveyStructure(survey: SurveyRecord): {
  questions: SurveyQuestion[];
  layout: SurveyLayoutItem[];
  sections: SurveySection[];
} {
  const dedupedSurvey: SurveyRecord = {
    ...survey,
    sections: dedupeSectionsById(survey.sections ?? []),
  };
  const layout = normalizeSurveyLayout(dedupedSurvey);
  const questions = applyLayoutToQuestions(dedupedSurvey.questions, layout);
  const sections = pruneSectionsToLayout(dedupedSurvey.sections ?? [], layout);
  return { questions, layout, sections };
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

/**
 * Inclusive start / exclusive end of a section marker plus the questions that
 * currently follow it (until the next section or end of layout).
 */
export function sectionBlockRange(
  layout: SurveyLayoutItem[],
  sectionIndex: number,
): { start: number; end: number } | null {
  const item = layout[sectionIndex];
  if (!item || item.type !== "section") {
    return null;
  }
  let end = sectionIndex + 1;
  while (end < layout.length && layout[end]?.type === "question") {
    end += 1;
  }
  return { start: sectionIndex, end };
}

/**
 * Valid insert indices for a whole section block: start, before any section
 * marker, or end. Dropping mid-question-run would reassign another section's
 * questions, so those slots are excluded.
 */
export function sectionBlockInsertIndices(
  layout: SurveyLayoutItem[],
): number[] {
  const indices = [0];
  for (let i = 0; i < layout.length; i += 1) {
    if (layout[i]?.type === "section") {
      indices.push(i);
    }
  }
  indices.push(layout.length);
  return [...new Set(indices)].sort((a, b) => a - b);
}

/** Snap a raw drop index to the nearest valid section-block boundary. */
export function snapSectionDropIndex(
  layout: SurveyLayoutItem[],
  toIndex: number,
): number {
  const candidates = sectionBlockInsertIndices(layout);
  if (candidates.length === 0) {
    return 0;
  }
  if (candidates.includes(toIndex)) {
    return toIndex;
  }
  // Inside another section's questions → place after that whole block so we
  // never splice a header between a section and its children.
  for (let i = 0; i < layout.length; i += 1) {
    if (layout[i]?.type !== "section") {
      continue;
    }
    const range = sectionBlockRange(layout, i);
    if (!range) {
      continue;
    }
    if (toIndex > range.start && toIndex < range.end) {
      return range.end;
    }
  }
  let best = candidates[0]!;
  let bestDist = Math.abs(toIndex - best);
  for (const candidate of candidates) {
    const dist = Math.abs(toIndex - candidate);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Move a section marker together with the questions currently under it so the
 * block stays intact. `toIndex` is interpreted in the original list (before
 * removal); prefer snapping with snapSectionDropIndex first.
 */
export function moveLayoutSectionBlock(
  layout: SurveyLayoutItem[],
  fromIndex: number,
  toIndex: number,
): SurveyLayoutItem[] {
  const range = sectionBlockRange(layout, fromIndex);
  if (!range) {
    return layout;
  }
  const { start, end } = range;
  const blockLength = end - start;
  if (
    toIndex < 0 ||
    toIndex > layout.length ||
    // Already sitting in this slot (before block, or immediately after it).
    toIndex === start ||
    toIndex === end
  ) {
    return layout;
  }
  // Drop target lands inside the block itself.
  if (toIndex > start && toIndex < end) {
    return layout;
  }

  const next = [...layout];
  const block = next.splice(start, blockLength);
  const insertAt = toIndex > start ? toIndex - blockLength : toIndex;
  next.splice(insertAt, 0, ...block);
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
