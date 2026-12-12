import type { SurveyQuestion, SurveyRecord } from "@/lib/survey/catalog";

export type Answers = Record<string, import("@/lib/survey/branching").AnswerValue>;
export type Step = "gate" | "closed" | "welcome" | "questions" | "review" | "done";

export type SectionGroup = {
  key: string;
  title?: string;
  description?: string;
  questions: SurveyQuestion[];
};

export function groupQuestionsBySection(
  questions: SurveyQuestion[],
  sections: SurveyRecord["sections"],
  layout?: SurveyRecord["layout"],
): SectionGroup[] {
  const sectionIdFromLayout = (questionId: string): string | undefined => {
    if (!layout || layout.length === 0) {
      return undefined;
    }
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
  };

  const groups: SectionGroup[] = [];
  for (const question of questions) {
    const sectionId = sectionIdFromLayout(question.id) ?? question.sectionId;
    const key = sectionId ?? `q:${question.id}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.questions.push(question);
      continue;
    }
    const section = sectionId
      ? sections?.find((item) => item.id === sectionId)
      : undefined;
    groups.push({
      key,
      title: section?.title,
      description: section?.description,
      questions: [question],
    });
  }
  return groups;
}
