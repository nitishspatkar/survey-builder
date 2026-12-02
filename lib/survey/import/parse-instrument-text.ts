import type { QuestionBranching } from "@/lib/survey/branching";
import type {
  SurveyLayoutItem,
  SurveyQuestion,
  SurveySection,
} from "@/lib/survey/catalog";
import { DEFAULT_SURVEY_SETTINGS, type SurveySettings } from "@/lib/survey/settings";
import { deriveLayout } from "@/lib/survey/layout";
import { looksLikeBinaryYesNo } from "@/lib/survey/toggle-choice";

export type InstrumentImportWarning = {
  severity: "info" | "warning";
  message: string;
};

export type ParsedInstrumentSurvey = {
  title: string;
  description: string;
  settings: Partial<SurveySettings>;
  sections: SurveySection[];
  questions: SurveyQuestion[];
  branching: QuestionBranching[];
  layout: SurveyLayoutItem[];
  warnings: InstrumentImportWarning[];
};

type BranchHint = {
  optionValue: string;
  target:
    | { kind: "section"; number: number }
    | { kind: "end" };
};

type ParsedQuestion = {
  prompt: string;
  required: boolean;
  type:
    | "single_choice"
    | "multiple_choice"
    | "likert"
    | "short_text"
    | "long_text";
  options: string[];
  allowOther?: boolean;
  minSelections?: number;
  maxSelections?: number;
  scaleMin?: number;
  scaleMax?: number;
  minLabel?: string;
  maxLabel?: string;
  textFormat?: "plain" | "email";
  branchHints: BranchHint[];
};

type ParsedSection = {
  number: number | null;
  title: string;
  introLines: string[];
  questions: ParsedQuestion[];
};

const TYPE_ANNOTATION_RE =
  /\(([^)]*(?:single[\s-]?select|multiple[\s-]?choice|select all|select up to|select at least|likert|open[\s-]?text|short[\s-]?text|long[\s-]?text|email)[^)]*)\)/i;

const SECTION_RE = /^section\s+(\d+)\s*[:.–\-]?\s*(.*)$/i;
const TITLE_RE = /^title\s*:\s*(.+)$/i;
const BULLET_RE = /^(?:[•●▪◦\-*]|\d+[.)])\s+(.+)$/;
const BRANCH_RE =
  /^(.+?)\s*(?:→|->|=>)\s*(?:continue to\s+|go to\s+)?(?:section\s+(\d+)|(end)\b.*)$/i;
const STANDALONE_BRANCH_RE =
  /^(?:→|->|=>)\s*(?:continue to\s+|go to\s+)?(?:section\s+(\d+)|(end)\b.*)$/i;
const LIKERT_OPTION_RE = /^(\d+)\s*[—–\-:.]?\s*(.+)$/;
const OTHER_OPTION_RE = /^other(?:\s*[:(].*)?$/i;

function stripBullet(line: string): string | null {
  const match = line.match(BULLET_RE);
  return match ? match[1].trim() : null;
}

function isLikelyQuestionPrompt(text: string): boolean {
  if (TYPE_ANNOTATION_RE.test(text)) return true;
  if (text.includes("?")) return true;
  const withoutAnnotation = text.replace(TYPE_ANNOTATION_RE, "").trim();
  if (/\*\s*:?\s*$/.test(withoutAnnotation)) return true;
  if (/\bemail\b/i.test(text) && /address|leave|provide|enter/i.test(text)) return true;
  if (/^(briefly describe|tell us|what would|is there anything|kindly leave)\b/i.test(text)) {
    return true;
  }
  return false;
}

/** Option / branch lines that Word/Google often emit without bullets. */
function looksLikeOptionLine(text: string, question?: ParsedQuestion | null): boolean {
  const trimmed = text.trim();
  if (!trimmed || SECTION_RE.test(trimmed) || TITLE_RE.test(trimmed)) {
    return false;
  }
  if (STANDALONE_BRANCH_RE.test(trimmed) || BRANCH_RE.test(trimmed)) {
    return true;
  }
  if (OTHER_OPTION_RE.test(trimmed)) {
    return true;
  }
  if (LIKERT_OPTION_RE.test(trimmed)) {
    return true;
  }
  if (/^(yes|no)\b/i.test(trimmed) && trimmed.length < 80) {
    return true;
  }
  // Don't steal real follow-up prompts as options.
  if (isLikelyQuestionPrompt(trimmed)) {
    return false;
  }
  const choiceContext =
    !question ||
    question.type === "single_choice" ||
    question.type === "multiple_choice" ||
    question.type === "likert" ||
    question.options.length > 0;
  // Short answer-like lines without question marks, after a choice prompt.
  if (
    choiceContext &&
    trimmed.length <= 140 &&
    !trimmed.includes("?") &&
    !TYPE_ANNOTATION_RE.test(trimmed) &&
    !/^(in this section|imagine|please|this survey|participation|definitions?)\b/i.test(
      trimmed,
    )
  ) {
    return true;
  }
  return false;
}

function appendOption(question: ParsedQuestion, raw: string): void {
  const { optionValue, hint } = parseBranchFromOption(raw);
  if (OTHER_OPTION_RE.test(optionValue)) {
    question.allowOther = true;
  } else if (optionValue) {
    // Store cleaned label (branch arrows stripped) so prompts stay clean.
    question.options.push(optionValue);
  }
  if (hint) {
    question.branchHints.push(hint);
  }
}

function startQuestionFromText(
  text: string,
): ParsedQuestion {
  const parsed = parseTypeAnnotation(text);
  return {
    prompt: parsed.prompt.replace(/:\s*$/, "").trim() || parsed.prompt,
    required: parsed.required,
    type: parsed.type,
    options: [],
    minSelections: parsed.minSelections,
    maxSelections: parsed.maxSelections,
    branchHints: [],
  };
}

function parseTypeAnnotation(raw: string): {
  prompt: string;
  required: boolean;
  type: ParsedQuestion["type"];
  minSelections?: number;
  maxSelections?: number;
} {
  let required = false;
  let working = raw.trim();
  const annotationMatch = working.match(TYPE_ANNOTATION_RE);
  let annotation = "";
  if (annotationMatch) {
    annotation = annotationMatch[1].toLowerCase();
    working = working.replace(annotationMatch[0], "").trim();
  }
  if (working.endsWith("*")) {
    required = true;
    working = working.slice(0, -1).trim();
  } else if (/\*$/.test(raw.replace(TYPE_ANNOTATION_RE, "").trim())) {
    required = true;
  }

  let type: ParsedQuestion["type"] = "single_choice";
  let minSelections: number | undefined;
  let maxSelections: number | undefined;

  if (/likert/.test(annotation)) {
    type = "likert";
  } else if (/select all|multiple/.test(annotation)) {
    type = "multiple_choice";
  } else if (/select up to\s*(\d+)/.test(annotation)) {
    type = "multiple_choice";
    maxSelections = Number(annotation.match(/select up to\s*(\d+)/i)?.[1]);
  } else if (/select at least\s*(\d+)/.test(annotation)) {
    type = "multiple_choice";
    minSelections = Number(annotation.match(/select at least\s*(\d+)/i)?.[1]);
  } else if (/email/.test(annotation) || /\bemail\b/i.test(working)) {
    type = "short_text";
  } else if (/long\s*text|open\s*text|briefly describe|describe|what would|is there anything/i.test(annotation + " " + working) && !/single|select all|likert/.test(annotation)) {
    // fall through; refined after options known
    type = "long_text";
  } else if (/single/.test(annotation)) {
    type = "single_choice";
  } else if (!annotation) {
    type = "long_text";
  }

  return { prompt: working, required, type, minSelections, maxSelections };
}

function parseBranchFromOption(text: string): {
  optionValue: string;
  hint: BranchHint | null;
} {
  const match = text.match(BRANCH_RE);
  if (!match) {
    return { optionValue: text.trim(), hint: null };
  }
  const optionValue = match[1].trim().replace(/\s*[—(].*$/, "").trim() || match[1].trim();
  if (match[3]) {
    return { optionValue, hint: { optionValue, target: { kind: "end" } } };
  }
  const sectionNumber = Number(match[2]);
  return {
    optionValue,
    hint: { optionValue, target: { kind: "section", number: sectionNumber } },
  };
}

function looksLikeLikertOptions(options: string[]): {
  ok: boolean;
  scaleMin: number;
  scaleMax: number;
  minLabel?: string;
  maxLabel?: string;
} {
  if (options.length < 3) {
    return { ok: false, scaleMin: 1, scaleMax: 5 };
  }
  const parsed = options.map((option) => option.match(LIKERT_OPTION_RE));
  if (parsed.some((item) => !item)) {
    return { ok: false, scaleMin: 1, scaleMax: 5 };
  }
  const numbers = parsed.map((item) => Number(item![1]));
  const sequential = numbers.every((value, index) =>
    index === 0 ? true : value === numbers[index - 1] + 1,
  );
  if (!sequential) {
    return { ok: false, scaleMin: 1, scaleMax: 5 };
  }
  return {
    ok: true,
    scaleMin: numbers[0],
    scaleMax: numbers[numbers.length - 1],
    minLabel: parsed[0]?.[2]?.trim(),
    maxLabel: parsed[parsed.length - 1]?.[2]?.trim(),
  };
}

function finalizeQuestion(draft: ParsedQuestion): ParsedQuestion {
  const cleanedOptions: string[] = [];
  // Hints were collected while parsing options; avoid re-duplicating from option text.
  const branchHints: BranchHint[] = [...draft.branchHints];
  let allowOther = draft.allowOther;

  for (const option of draft.options) {
    const { optionValue } = parseBranchFromOption(option);
    if (OTHER_OPTION_RE.test(optionValue)) {
      allowOther = true;
      continue;
    }
    if (optionValue && !cleanedOptions.includes(optionValue)) {
      cleanedOptions.push(optionValue);
    }
  }

  // Deduplicate branch hints (same option → same target).
  const uniqueHints: BranchHint[] = [];
  const seenHints = new Set<string>();
  for (const hint of branchHints) {
    const key = `${hint.optionValue}::${hint.target.kind}:${
      hint.target.kind === "section" ? hint.target.number : "end"
    }`;
    if (seenHints.has(key)) continue;
    seenHints.add(key);
    uniqueHints.push(hint);
  }

  let type = draft.type;
  let scaleMin = draft.scaleMin;
  let scaleMax = draft.scaleMax;
  let minLabel = draft.minLabel;
  let maxLabel = draft.maxLabel;

  const likertShape = looksLikeLikertOptions(cleanedOptions);
  if (type === "likert" || (likertShape.ok && cleanedOptions.length >= 4 && /unlikely|easy|valuable|experience|expertise/i.test(draft.prompt))) {
    if (likertShape.ok) {
      type = "likert";
      scaleMin = likertShape.scaleMin;
      scaleMax = likertShape.scaleMax;
      minLabel = likertShape.minLabel;
      maxLabel = likertShape.maxLabel;
    }
  }

  if (cleanedOptions.length === 0) {
    if (/\bemail\b/i.test(draft.prompt)) {
      type = "short_text";
    } else if (type === "single_choice" || type === "multiple_choice" || type === "likert") {
      type = "long_text";
    }
  } else if (type === "long_text" || type === "short_text") {
    type = draft.minSelections || draft.maxSelections ? "multiple_choice" : "single_choice";
  }

  return {
    ...draft,
    type,
    options: type === "likert" ? [] : cleanedOptions,
    allowOther,
    branchHints: uniqueHints,
    scaleMin,
    scaleMax,
    minLabel,
    maxLabel,
    textFormat: type === "short_text" && /\bemail\b/i.test(draft.prompt) ? "email" : draft.textFormat,
  };
}

function slugPart(input: string, fallback: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || fallback;
}

/**
 * Parse a research survey instrument (Word/Google Doc plain text) into a draft survey.
 * Heuristic: sections, typed question annotations, option bullets, and → branch hints.
 */
export function parseInstrumentText(rawText: string): ParsedInstrumentSurvey {
  const warnings: InstrumentImportWarning[] = [];
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\u00a0/g, " ").trim())
    .filter((line, index, all) => !(line === "" && all[index - 1] === ""));

  let title = "Imported survey";
  const sections: ParsedSection[] = [];
  let current: ParsedSection | null = null;
  let currentQuestion: ParsedQuestion | null = null;
  let collectingIntro = false;
  let seenTitle = false;
  let consentLines: string[] = [];
  let collectingConsent = false;

  const flushQuestion = () => {
    if (!current || !currentQuestion) return;
    current.questions.push(finalizeQuestion(currentQuestion));
    currentQuestion = null;
  };

  const startSection = (number: number | null, heading: string): ParsedSection => {
    flushQuestion();
    const next: ParsedSection = {
      number,
      title: heading.trim() || (number != null ? `Section ${number}` : "Section"),
      introLines: [],
      questions: [],
    };
    current = next;
    sections.push(next);
    collectingIntro = true;
    collectingConsent = /consent|data protection/i.test(heading);
    return next;
  };

  const ensureSection = (): ParsedSection => {
    if (current) {
      return current;
    }
    return startSection(null, "Imported content");
  };

  for (const line of lines) {
    if (!line) continue;

    const titleMatch = line.match(TITLE_RE);
    if (titleMatch) {
      title = titleMatch[1].trim();
      seenTitle = true;
      continue;
    }

    const sectionMatch = line.match(SECTION_RE);
    if (sectionMatch) {
      startSection(Number(sectionMatch[1]), sectionMatch[2] || `Section ${sectionMatch[1]}`);
      continue;
    }

    // Skip research-design preamble until Title / first Section.
    if (!seenTitle && sections.length === 0) {
      // Skip research-design notes (Goal / RQ / guidelines / definitions).
      continue;
    }

    const activeSection = ensureSection();

    const bullet = stripBullet(line);
    if (bullet) {
      const standalone = bullet.match(STANDALONE_BRANCH_RE);
      if (standalone && currentQuestion) {
        const target = standalone[2]
          ? ({ kind: "end" } as const)
          : ({ kind: "section", number: Number(standalone[1]) } as const);
        currentQuestion.branchHints.push({
          optionValue: currentQuestion.options[currentQuestion.options.length - 1]
            ? parseBranchFromOption(
                currentQuestion.options[currentQuestion.options.length - 1],
              ).optionValue
            : "Yes",
          target,
        });
        continue;
      }

      // Keep definition / note bullets inside section intro until a real question appears.
      if (collectingIntro && !isLikelyQuestionPrompt(bullet)) {
        activeSection.introLines.push(bullet);
        continue;
      }

      if (isLikelyQuestionPrompt(bullet)) {
        flushQuestion();
        currentQuestion = startQuestionFromText(bullet);
        collectingIntro = false;
        continue;
      }

      // Option under current question
      if (currentQuestion) {
        appendOption(currentQuestion, bullet);
        collectingIntro = false;
        continue;
      }

      // Orphan bullet after questions — treat as soft note on section intro.
      activeSection.introLines.push(bullet);
      continue;
    }

    // Plain option / branch lines after a question (Word/Google often drop bullets).
    if (currentQuestion && looksLikeOptionLine(line, currentQuestion)) {
      const standalone = line.match(STANDALONE_BRANCH_RE);
      if (standalone) {
        const target = standalone[2]
          ? ({ kind: "end" } as const)
          : ({ kind: "section", number: Number(standalone[1]) } as const);
        currentQuestion.branchHints.push({
          optionValue: currentQuestion.options[currentQuestion.options.length - 1] ?? "Yes",
          target,
        });
      } else {
        appendOption(currentQuestion, line);
      }
      collectingIntro = false;
      continue;
    }

    // Non-bullet question prompts (common for email / open text lines).
    if (isLikelyQuestionPrompt(line)) {
      flushQuestion();
      currentQuestion = startQuestionFromText(line);
      collectingIntro = false;
      continue;
    }

    // Multi-line prompt continuation only before options start.
    if (
      currentQuestion &&
      currentQuestion.options.length === 0 &&
      currentQuestion.branchHints.length === 0
    ) {
      if (
        line.length < 160 &&
        !SECTION_RE.test(line) &&
        !looksLikeOptionLine(line, currentQuestion)
      ) {
        currentQuestion.prompt = `${currentQuestion.prompt} ${line}`.trim();
        continue;
      }
    }

    if (collectingConsent || /data protection and consent/i.test(line)) {
      collectingConsent = true;
      consentLines.push(line);
      if (collectingIntro) {
        activeSection.introLines.push(line);
      }
      continue;
    }

    if (collectingIntro) {
      activeSection.introLines.push(line);
      continue;
    }

    if (!currentQuestion) {
      activeSection.introLines.push(line);
    }
  }

  flushQuestion();

  if (sections.length === 0) {
    warnings.push({
      severity: "warning",
      message: "No sections were detected. Created a single imported section.",
    });
    startSection(null, "Imported content");
  }

  // Build catalog entities
  const surveySections: SurveySection[] = [];
  const questions: SurveyQuestion[] = [];
  const branching: QuestionBranching[] = [];
  const sectionNumberToId = new Map<number, string>();
  const sectionNumberHasQuestions = new Map<number, boolean>();

  for (const [index, section] of sections.entries()) {
    const id =
      section.number != null ? `s${section.number}` : `s${index + 1}`;
    if (section.number != null) {
      sectionNumberToId.set(section.number, id);
      sectionNumberHasQuestions.set(section.number, section.questions.length > 0);
    }
    const description = section.introLines.join("\n\n").trim();
    surveySections.push({
      id,
      title: section.title,
      description: description || undefined,
    });
  }

  let questionCounter = 0;
  const pendingBranches: Array<{
    questionId: string;
    hints: BranchHint[];
  }> = [];

  for (const section of sections) {
    const sectionId =
      section.number != null
        ? sectionNumberToId.get(section.number)!
        : surveySections[sections.indexOf(section)]!.id;

    for (const parsed of section.questions) {
      questionCounter += 1;
      const id = `q${questionCounter}_${slugPart(parsed.prompt, "item")}`;
      let question: SurveyQuestion;

      if (parsed.type === "likert") {
        question = {
          id,
          type: "likert",
          prompt: parsed.prompt,
          required: parsed.required,
          sectionId,
          scaleMin: parsed.scaleMin ?? 1,
          scaleMax: parsed.scaleMax ?? 5,
          minLabel: parsed.minLabel,
          maxLabel: parsed.maxLabel,
        };
      } else if (parsed.type === "multiple_choice") {
        question = {
          id,
          type: "multiple_choice",
          prompt: parsed.prompt,
          required: parsed.required,
          sectionId,
          options: parsed.options.length > 0 ? parsed.options.map((o) => parseBranchFromOption(o).optionValue) : ["Option A", "Option B"],
          allowOther: parsed.allowOther,
          minSelections: parsed.minSelections,
          maxSelections: parsed.maxSelections,
        };
      } else if (parsed.type === "single_choice") {
        const options =
          parsed.options.length > 0
            ? parsed.options.map((o) => parseBranchFromOption(o).optionValue)
            : ["Yes", "No"];
        question = {
          id,
          type: "single_choice",
          prompt: parsed.prompt,
          required: parsed.required,
          sectionId,
          options,
          allowOther: parsed.allowOther,
        };
      } else if (parsed.type === "short_text") {
        question = {
          id,
          type: "short_text",
          prompt: parsed.prompt,
          required: parsed.required,
          sectionId,
          textFormat: parsed.textFormat ?? "plain",
          maxLength: 200,
        };
      } else {
        question = {
          id,
          type: "long_text",
          prompt: parsed.prompt,
          required: parsed.required,
          sectionId,
          maxLength: 2000,
        };
      }

      // Re-clean options for choice questions (branch arrows already in branchHints)
      if (question.type === "single_choice" || question.type === "multiple_choice") {
        const cleaned: string[] = [];
        for (const option of parsed.options) {
          const { optionValue } = parseBranchFromOption(option);
          if (!OTHER_OPTION_RE.test(optionValue) && optionValue) {
            cleaned.push(optionValue);
          }
        }
        if (cleaned.length > 0) {
          question.options = cleaned;
        }
        if (parsed.allowOther) {
          question.allowOther = true;
        }
        if (
          question.type === "single_choice" &&
          !question.allowOther &&
          looksLikeBinaryYesNo(question.options)
        ) {
          question.display = "toggle";
        }
      }

      questions.push(question);
      if (parsed.branchHints.length > 0) {
        pendingBranches.push({ questionId: id, hints: parsed.branchHints });
      }
    }
  }

  for (const pending of pendingBranches) {
    const rules = pending.hints.map((hint, index) => {
      let destination: QuestionBranching["rules"][number]["destination"];
      if (hint.target.kind === "end") {
        destination = { kind: "end" };
      } else {
        const targetId = sectionNumberToId.get(hint.target.number);
        const hasQuestions = sectionNumberHasQuestions.get(hint.target.number);
        if (!targetId) {
          warnings.push({
            severity: "warning",
            message: `Branch to Section ${hint.target.number} could not be resolved for a question.`,
          });
          destination = { kind: "end" };
        } else if (!hasQuestions) {
          destination = { kind: "end" };
        } else {
          destination = { kind: "section", sectionId: targetId };
        }
      }
      return {
        id: `${pending.questionId}-rule-${index + 1}`,
        when: {
          combinator: "all" as const,
          conditions: [
            {
              questionId: pending.questionId,
              operator: "equals" as const,
              value: hint.optionValue,
            },
          ],
        },
        destination,
      };
    });
    branching.push({ questionId: pending.questionId, rules });
  }

  if (questions.length === 0) {
    warnings.push({
      severity: "warning",
      message: "No questions were detected. Added a placeholder question so you can edit.",
    });
    const fallbackSection = surveySections[0] ?? { id: "s1", title: "Imported content" };
    if (surveySections.length === 0) {
      surveySections.push(fallbackSection);
    }
    questions.push({
      id: "q1_placeholder",
      type: "long_text",
      prompt: "Imported document — replace this placeholder with your questions.",
      required: false,
      sectionId: fallbackSection.id,
      maxLength: 2000,
    });
  }

  const introSection = sections.find((section) =>
    /introduction/i.test(section.title),
  );
  const description =
    introSection?.introLines.join("\n\n").trim() ||
    sections[0]?.introLines.slice(0, 6).join("\n\n").trim() ||
    "";

  const consentText = consentLines.join(" ").replace(/\s+/g, " ").trim();
  const settings: Partial<SurveySettings> = {
    ...DEFAULT_SURVEY_SETTINGS,
    defaultMode: "section",
  };
  if (consentText) {
    settings.consent = consentText.slice(0, 2000);
  }

  // Drop empty thank-you-only sections from layout noise? Keep them for map clarity.
  warnings.push({
    severity: "info",
    message: `Imported ${questions.length} question(s) across ${surveySections.length} section(s). Review types and branching before piloting.`,
  });

  const layout = deriveLayout(questions, surveySections);

  return {
    title,
    description,
    settings,
    sections: surveySections,
    questions,
    branching,
    layout,
    warnings,
  };
}
