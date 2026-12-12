"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  validateBranching,
  type AnswerValue,
  type BranchCondition,
  type BranchDestination,
  type BranchOperator,
  type BranchRule,
  type QuestionBranching,
  type QuestionType,
} from "@/lib/survey/branching";
import type {
  PresentationMode,
  SurveyLayoutItem,
  SurveyQuestion,
  SurveyRecord,
  SurveySection,
  SurveyStatus,
} from "@/lib/survey/catalog";
import { toBranchingSurveyDefinition } from "@/lib/survey/catalog";
import {
  applyLayoutToQuestions,
  pruneSectionsToLayout,
  questionSectionFromLayout,
  reconcileSurveyStructure,
} from "@/lib/survey/layout";
import {
  normalizePublicSlugInput,
  suggestPublicSlug,
  validatePublicSlug,
} from "@/lib/survey/public-link";
import { computeVisibleQuestionIds } from "@/lib/survey/runtime";
import {
  DEFAULT_GDPR_NOTICE,
  SURVEY_CONTACTS_MAX,
  evaluateSurveyAccess,
  normalizeSurveySettings,
  surveyContactIssues,
  type SurveySettings,
} from "@/lib/survey/settings";
import {
  convertQuestionType,
  createEmptyQuestion,
  renumberQuestionsSequentially,
} from "@/lib/survey/survey-draft";
import { statusLabel, statusTone } from "@/components/gitter/brand";
import { EditCanvas } from "./edit-canvas";
import { ResearcherHelpLink } from "@/components/researcher/help-link";
import { SurveyCollaboratorsPanel } from "./survey-collaborators-panel";
import { SurveyPilotInvitesPanel } from "./survey-pilot-invites-panel";

type SurveyBuilderProps = {
  initialSurvey: SurveyRecord;
  responseCount?: number;
};

function canRenumberQuestionIds(status: SurveyStatus): boolean {
  return status === "draft" || status === "pilot";
}

function structureForEditor(survey: SurveyRecord): {
  questions: SurveyQuestion[];
  layout: SurveyLayoutItem[];
  sections: SurveySection[];
  branching: QuestionBranching[];
} {
  const reconciled = reconcileSurveyStructure(survey);
  if (!canRenumberQuestionIds(survey.status)) {
    return {
      questions: reconciled.questions,
      layout: reconciled.layout,
      sections: reconciled.sections,
      branching: survey.branching,
    };
  }
  const renumbered = renumberQuestionsSequentially(
    reconciled.questions,
    reconciled.layout,
    survey.branching,
  );
  return {
    questions: renumbered.questions,
    layout: renumbered.layout,
    sections: reconciled.sections,
    branching: renumbered.branching,
  };
}

type SaveIssue = { severity: "error" | "warning"; message: string };
type EditorTab = "edit" | "map" | "set" | "pub";
type TraceAnswers = Record<string, string>;

const QUESTION_TYPES: Array<{ value: QuestionType; label: string }> = [
  { value: "single_choice", label: "Single choice" },
  { value: "multiple_choice", label: "Multiple choice" },
  { value: "likert", label: "Likert" },
  { value: "numeric", label: "Numeric" },
  { value: "short_text", label: "Short text" },
  { value: "long_text", label: "Long text" },
  { value: "ranking", label: "Ranking" },
  { value: "matrix", label: "Matrix" },
  { value: "file_upload", label: "File upload" },
];

const OPERATOR_LABELS: Record<BranchOperator, string> = {
  equals: "equals",
  not_equals: "does not equal",
  contains_option: "includes",
  not_contains_option: "does not include",
  greater_than: "is greater than",
  greater_or_equal: "is at least",
  less_than: "is less than",
  less_or_equal: "is at most",
  is_answered: "is answered",
  is_not_answered: "is not answered",
};

const EDGE_HUES = [250, 30, 150, 310, 80, 200, 0, 180];

function typeLabel(type: QuestionType): string {
  return QUESTION_TYPES.find((item) => item.value === type)?.label ?? type;
}

/** Keep raw lines while typing so Enter / spaces work in option editors. */
function linesToList(value: string): string[] {
  return value.split("\n");
}

function listToLines(values: string[] | undefined): string {
  return (values ?? []).join("\n");
}

/** Drop blank / whitespace-only lines once the field blurs. */
function normalizeLines(values: string[] | undefined): string[] {
  return (values ?? []).map((line) => line.trim()).filter(Boolean);
}

function shortText(value: string, max = 52): string {
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1)}…`;
}

function operatorsFor(question: SurveyQuestion | undefined): BranchOperator[] {
  if (!question) {
    return ["equals", "not_equals", "is_answered", "is_not_answered"];
  }
  switch (question.type) {
    case "single_choice":
    case "ranking":
      return ["equals", "not_equals", "is_answered", "is_not_answered"];
    case "multiple_choice":
      return [
        "contains_option",
        "not_contains_option",
        "is_answered",
        "is_not_answered",
      ];
    case "likert":
    case "numeric":
      return [
        "equals",
        "not_equals",
        "greater_than",
        "greater_or_equal",
        "less_than",
        "less_or_equal",
        "is_answered",
        "is_not_answered",
      ];
    case "file_upload":
      return ["is_answered", "is_not_answered"];
    default:
      return ["equals", "not_equals", "is_answered", "is_not_answered"];
  }
}

function valueOptionsFor(question: SurveyQuestion | undefined): string[] {
  if (!question) {
    return [];
  }
  if (
    question.type === "single_choice" ||
    question.type === "multiple_choice" ||
    question.type === "ranking"
  ) {
    return question.options;
  }
  if (question.type === "likert") {
    const values: string[] = [];
    for (let value = question.scaleMin; value <= question.scaleMax; value += 1) {
      values.push(String(value));
    }
    return values;
  }
  return [];
}

function needsValue(operator: BranchOperator): boolean {
  return operator !== "is_answered" && operator !== "is_not_answered";
}

function usedEqualsValues(rules: BranchRule[], questionId: string): Set<string> {
  const used = new Set<string>();
  for (const rule of rules) {
    for (const condition of rule.when.conditions) {
      if (
        condition.questionId === questionId &&
        condition.operator === "equals" &&
        condition.value != null &&
        String(condition.value).trim() !== ""
      ) {
        used.add(String(condition.value).trim());
      }
    }
  }
  return used;
}

function defaultCondition(
  questions: SurveyQuestion[],
  sourceQuestionId: string,
  existingRules: BranchRule[] = [],
): BranchCondition {
  const sourceIndex = questions.findIndex((question) => question.id === sourceQuestionId);
  const prior = questions.slice(0, Math.max(0, sourceIndex + 1));
  const target = prior[prior.length - 1] ?? questions[0];
  const operator = operatorsFor(target)[0] ?? "equals";
  const options = valueOptionsFor(target);
  const used = usedEqualsValues(existingRules, target?.id ?? sourceQuestionId);
  const nextOption =
    options.find((option) => !used.has(option.trim())) ?? options[0] ?? "";
  return {
    questionId: target?.id ?? sourceQuestionId,
    operator,
    value: needsValue(operator) ? nextOption : undefined,
  };
}

function emptyRule(
  questions: SurveyQuestion[],
  sourceQuestionId: string,
  existingRules: BranchRule[] = [],
  unconditional = false,
): BranchRule {
  return {
    id: `rule-${sourceQuestionId}-${Date.now()}`,
    when: {
      combinator: "all",
      conditions: unconditional
        ? []
        : [defaultCondition(questions, sourceQuestionId, existingRules)],
    },
    destination: { kind: "next" },
  };
}

function destinationSelectValue(destination: BranchDestination | undefined): string {
  if (!destination) {
    return "linear";
  }
  if (destination.kind === "end") {
    return "end";
  }
  if (destination.kind === "next") {
    return "next";
  }
  if (destination.kind === "section") {
    return `section:${destination.sectionId}`;
  }
  return destination.questionId;
}

function parseOptionalDestination(value: string): BranchDestination | undefined {
  if (value === "linear") {
    return undefined;
  }
  return parseDestination(value);
}

function destinationPhrase(
  rule: BranchRule,
  sections: SurveySection[] = [],
): string {
  const destination = rule.destination;
  if (destination.kind === "end") {
    return "end the survey";
  }
  if (destination.kind === "next") {
    return "go to the next question";
  }
  if (destination.kind === "section") {
    const title =
      sections.find((section) => section.id === destination.sectionId)?.title ||
      destination.sectionId;
    return `go to section “${title}”`;
  }
  return `go to ${destination.questionId}`;
}

function ruleSentence(rule: BranchRule, sections: SurveySection[] = []): string {
  const dest = destinationPhrase(rule, sections);
  if (rule.when.conditions.length === 0) {
    return `Always ${dest}.`;
  }
  const join = rule.when.combinator === "any" ? " or " : " and ";
  const parts = rule.when.conditions.map((condition) => {
    const label = OPERATOR_LABELS[condition.operator] ?? condition.operator;
    if (!needsValue(condition.operator)) {
      return `${condition.questionId} ${label}`;
    }
    return `${condition.questionId} ${label} “${condition.value ?? ""}”`;
  });
  return `If ${parts.join(join)}, ${dest}.`;
}

function destinationKey(rule: BranchRule): string {
  if (rule.destination.kind === "end") {
    return "end";
  }
  if (rule.destination.kind === "next") {
    return "next";
  }
  if (rule.destination.kind === "section") {
    return `section:${rule.destination.sectionId}`;
  }
  return rule.destination.questionId;
}

function parseDestination(value: string): BranchRule["destination"] {
  if (value === "end") {
    return { kind: "end" };
  }
  if (value === "next") {
    return { kind: "next" };
  }
  if (value.startsWith("section:")) {
    return { kind: "section", sectionId: value.slice("section:".length) };
  }
  return { kind: "question", questionId: value };
}

function cloneQuestion(question: SurveyQuestion, id: string): SurveyQuestion {
  return { ...structuredClone(question), id };
}

function mapQuestionLabel(index: number): string {
  return `Q${index + 1}`;
}

function destinationChipLabel(
  destination: BranchDestination,
  sections: SurveySection[],
  questionIndexById: Map<string, number>,
): string {
  if (destination.kind === "end") return "End";
  if (destination.kind === "next") return "next";
  if (destination.kind === "section") {
    const title =
      sections.find((section) => section.id === destination.sectionId)?.title ||
      destination.sectionId;
    return `§ ${shortText(title, 28)}`;
  }
  const index = questionIndexById.get(destination.questionId);
  return index != null ? mapQuestionLabel(index) : shortText(destination.questionId, 18);
}

function ruleChipLabel(
  rule: BranchRule,
  sections: SurveySection[] = [],
  questionIndexById: Map<string, number> = new Map(),
  sourceQuestionId?: string,
): string {
  const dest = destinationChipLabel(rule.destination, sections, questionIndexById);
  if (rule.when.conditions.length === 0) {
    return `always → ${dest}`;
  }

  // Prefer compact “No” → End chips for simple same-question equals/contains rules.
  if (rule.when.conditions.length === 1) {
    const condition = rule.when.conditions[0]!;
    const sameSource =
      !sourceQuestionId || condition.questionId === sourceQuestionId;
    if (
      sameSource &&
      needsValue(condition.operator) &&
      (condition.operator === "equals" ||
        condition.operator === "contains_option") &&
      condition.value
    ) {
      return `“${shortText(String(condition.value), 24)}” → ${dest}`;
    }
  }

  const join = rule.when.combinator === "any" ? " or " : " and ";
  const parts = rule.when.conditions.map((condition) => {
    const label = OPERATOR_LABELS[condition.operator] ?? condition.operator;
    const qIndex = questionIndexById.get(condition.questionId);
    const qLabel =
      qIndex != null ? mapQuestionLabel(qIndex) : shortText(condition.questionId, 14);
    if (!needsValue(condition.operator)) {
      return `${qLabel} ${label}`;
    }
    return `${qLabel} ${label} “${shortText(String(condition.value ?? ""), 20)}”`;
  });
  return `${parts.join(join)} → ${dest}`;
}

function QuestionCard({
  question,
  open,
  onToggle,
  onDone,
  onChange,
  onRemove,
  onMove,
  onDuplicate,
  onOpenLogic,
  canMoveUp,
  canMoveDown,
  ruleCount,
  needsAttention,
  sections,
  layoutSectionId,
  readOnly = false,
}: {
  question: SurveyQuestion;
  open: boolean;
  onToggle: () => void;
  onDone: () => void;
  onChange: (next: SurveyQuestion) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onOpenLogic: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  ruleCount: number;
  needsAttention?: boolean;
  /** Sections that still exist in the layout (dropdown source of truth). */
  sections: SurveySection[];
  /** Section membership from layout order; wins over a stale question.sectionId. */
  layoutSectionId?: string;
  readOnly?: boolean;
}) {
  const sectionSelectValue =
    layoutSectionId && sections.some((section) => section.id === layoutSectionId)
      ? layoutSectionId
      : question.sectionId && sections.some((section) => section.id === question.sectionId)
        ? question.sectionId
        : "";
  return (
    <div
      className={`rounded-[14px] border bg-white ${
        needsAttention ? "border-[#f0b4ae]" : "border-gitter-line"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full gap-3.5 px-6 py-5 text-left"
      >
        <span className="mt-0.5 rounded-md bg-gitter-blue-soft px-2 py-0.5 font-mono text-[12.5px] text-gitter-blue">
          {question.id}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-base font-medium leading-snug">{question.prompt}</div>
          <div className="mt-2 flex flex-wrap gap-2 text-[12.5px] text-gitter-muted">
            <span>{typeLabel(question.type)}</span>
            {question.required ? <span>· Required</span> : null}
            {ruleCount > 0 ? (
              <span className="text-gitter-blue-hover">
                · {ruleCount} logic rule{ruleCount === 1 ? "" : "s"}
              </span>
            ) : null}
            {needsAttention ? (
              <span className="text-gitter-warn">· Needs attention</span>
            ) : null}
          </div>
        </div>
      </button>

      {open ? (
        <div className="flex flex-col gap-[18px] border-t border-gitter-line-soft px-6 pb-[22px] pt-5">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
            Question
            <textarea
              value={question.prompt}
              onChange={(event) => onChange({ ...question, prompt: event.target.value })}
              rows={2}
              disabled={readOnly}
              className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-[15px] leading-6 text-gitter-ink outline-none focus:border-gitter-blue focus:outline focus:outline-2 focus:outline-gitter-blue-ring disabled:bg-[#f8fafc]"
            />
          </label>

          <label className="flex max-w-[320px] flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
            Section
            <select
              value={sectionSelectValue}
              onChange={(event) =>
                onChange({
                  ...question,
                  sectionId: event.target.value || undefined,
                })
              }
              disabled={readOnly}
              className="h-10 rounded-[10px] border border-gitter-line-strong bg-white px-2.5 text-sm disabled:bg-[#f8fafc]"
            >
              <option value="">No section</option>
              {sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {section.title || "Untitled section"}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
            Explanatory text <span className="font-normal text-[#94a3b8]">(optional)</span>
            <input
              value={question.description ?? ""}
              onChange={(event) =>
                onChange({ ...question, description: event.target.value || undefined })
              }
              className="h-10 rounded-[10px] border border-gitter-line-strong px-3 text-sm outline-none focus:border-gitter-blue focus:outline focus:outline-2 focus:outline-gitter-blue-ring"
            />
          </label>

          <label className="flex max-w-[260px] flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
            Type
            <select
              value={question.type}
              onChange={(event) => {
                onChange(
                  convertQuestionType(question, event.target.value as QuestionType),
                );
              }}
              className="h-10 rounded-[10px] border border-gitter-line-strong bg-white px-2.5 text-sm"
            >
              {QUESTION_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>

          {question.type === "single_choice" ||
          question.type === "multiple_choice" ||
          question.type === "ranking" ? (
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
              Options (one per line)
              <textarea
                value={listToLines(question.options)}
                onChange={(event) =>
                  onChange({ ...question, options: linesToList(event.target.value) })
                }
                onBlur={() =>
                  onChange({ ...question, options: normalizeLines(question.options) })
                }
                rows={4}
                className="rounded-[10px] border border-gitter-line-strong px-3 py-2 text-sm outline-none focus:border-gitter-blue focus:outline focus:outline-2 focus:outline-gitter-blue-ring"
              />
            </label>
          ) : null}

          {question.type === "single_choice" ? (
            <label className="inline-flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={question.display === "toggle"}
                onChange={(event) => {
                  if (event.target.checked) {
                    const options =
                      question.options.filter((option) => option.trim()).length === 2
                        ? question.options.map((option) => option.trim()).filter(Boolean)
                        : ["No", "Yes"];
                    onChange({
                      ...question,
                      display: "toggle",
                      allowOther: false,
                      options,
                    });
                    return;
                  }
                  onChange({ ...question, display: "list" });
                }}
                className="h-4 w-4 accent-gitter-blue"
              />
              Show as toggle (exactly two options, e.g. No / Yes)
            </label>
          ) : null}

          {question.type === "single_choice" || question.type === "multiple_choice" ? (
            <label className="inline-flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={Boolean(question.allowOther)}
                disabled={question.type === "single_choice" && question.display === "toggle"}
                onChange={(event) =>
                  onChange({ ...question, allowOther: event.target.checked })
                }
                className="h-4 w-4 accent-gitter-blue"
              />
              Include an “Other” option with a text field
            </label>
          ) : null}

          {question.type === "multiple_choice" ? (
            <div className="flex gap-3">
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Select at least
                <input
                  type="number"
                  min={0}
                  value={question.minSelections ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...question,
                      minSelections:
                        event.target.value === "" ? undefined : Number(event.target.value),
                    })
                  }
                  className="h-10 w-[140px] rounded-[10px] border border-gitter-line-strong px-3 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Select at most
                <input
                  type="number"
                  min={0}
                  value={question.maxSelections ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...question,
                      maxSelections:
                        event.target.value === "" ? undefined : Number(event.target.value),
                    })
                  }
                  className="h-10 w-[140px] rounded-[10px] border border-gitter-line-strong px-3 text-sm"
                />
              </label>
            </div>
          ) : null}

          {question.type === "likert" ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Scale min
                <input
                  type="number"
                  value={question.scaleMin}
                  onChange={(event) =>
                    onChange({ ...question, scaleMin: Number(event.target.value) })
                  }
                  className="h-10 rounded-[10px] border border-gitter-line-strong px-3 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Scale max
                <input
                  type="number"
                  value={question.scaleMax}
                  onChange={(event) =>
                    onChange({ ...question, scaleMax: Number(event.target.value) })
                  }
                  className="h-10 rounded-[10px] border border-gitter-line-strong px-3 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Low label
                <input
                  value={question.minLabel ?? ""}
                  onChange={(event) =>
                    onChange({ ...question, minLabel: event.target.value || undefined })
                  }
                  className="h-10 rounded-[10px] border border-gitter-line-strong px-3 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                High label
                <input
                  value={question.maxLabel ?? ""}
                  onChange={(event) =>
                    onChange({ ...question, maxLabel: event.target.value || undefined })
                  }
                  className="h-10 rounded-[10px] border border-gitter-line-strong px-3 text-sm"
                />
              </label>
            </div>
          ) : null}

          {question.type === "numeric" ? (
            <div className="flex gap-3">
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Minimum
                <input
                  type="number"
                  value={question.min ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...question,
                      min: event.target.value === "" ? undefined : Number(event.target.value),
                    })
                  }
                  disabled={readOnly}
                  className="h-10 w-[140px] rounded-[10px] border border-gitter-line-strong px-3 text-sm disabled:bg-[#f8fafc]"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Maximum
                <input
                  type="number"
                  value={question.max ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...question,
                      max: event.target.value === "" ? undefined : Number(event.target.value),
                    })
                  }
                  disabled={readOnly}
                  className="h-10 w-[140px] rounded-[10px] border border-gitter-line-strong px-3 text-sm disabled:bg-[#f8fafc]"
                />
              </label>
            </div>
          ) : null}

          {question.type === "short_text" ? (
            <label className="inline-flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={question.textFormat === "email"}
                disabled={readOnly}
                onChange={(event) =>
                  onChange({
                    ...question,
                    textFormat: event.target.checked ? "email" : "plain",
                  })
                }
                className="h-4 w-4 accent-gitter-blue"
              />
              Require a valid email address
            </label>
          ) : null}

          {question.type === "matrix" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Rows (one per line)
                <textarea
                  value={listToLines(question.rows)}
                  onChange={(event) =>
                    onChange({ ...question, rows: linesToList(event.target.value) })
                  }
                  onBlur={() =>
                    onChange({ ...question, rows: normalizeLines(question.rows) })
                  }
                  rows={4}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Columns (one per line)
                <textarea
                  value={listToLines(question.columns)}
                  onChange={(event) =>
                    onChange({ ...question, columns: linesToList(event.target.value) })
                  }
                  onBlur={() =>
                    onChange({
                      ...question,
                      columns: normalizeLines(question.columns),
                    })
                  }
                  rows={4}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2 text-sm"
                />
              </label>
            </div>
          ) : null}

          {question.type === "file_upload" ? (
            <div className="flex flex-col gap-2">
              <label className="flex max-w-[200px] flex-col gap-1.5 text-[13px] font-medium text-gitter-muted-2">
                Max files (1–3)
                <input
                  type="number"
                  min={1}
                  max={3}
                  value={question.maxFiles}
                  onChange={(event) =>
                    onChange({
                      ...question,
                      maxFiles: Math.min(3, Math.max(1, Number(event.target.value) || 1)),
                    })
                  }
                  className="h-10 rounded-[10px] border border-gitter-line-strong px-3 text-sm"
                />
              </label>
              <p className="m-0 text-[12.5px] leading-5 text-gitter-muted">
                Participants may upload PNG, JPEG, GIF, WebP, or PDF files up to 5 MB each.
              </p>
            </div>
          ) : null}

          <div className="flex flex-col gap-3 border-t border-gitter-line-soft pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={question.required}
                  disabled={readOnly}
                  onChange={(event) =>
                    onChange({ ...question, required: event.target.checked })
                  }
                  className="h-4 w-4 accent-gitter-blue"
                />
                Required
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onOpenLogic}
                  disabled={readOnly}
                  className="mr-2 h-[34px] rounded-[9px] border border-[#cddcff] bg-gitter-blue-soft px-3.5 text-sm font-medium text-gitter-blue-hover hover:bg-[#dbe6ff] disabled:opacity-40"
                >
                  Logic{ruleCount > 0 ? ` · ${ruleCount}` : ""}
                </button>
                <button
                  type="button"
                  onClick={() => onMove(-1)}
                  disabled={readOnly || !canMoveUp}
                  className="h-[34px] w-[34px] rounded-lg text-gitter-muted-2 hover:bg-[#eef2f7] disabled:opacity-40"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => onMove(1)}
                  disabled={readOnly || !canMoveDown}
                  className="h-[34px] w-[34px] rounded-lg text-gitter-muted-2 hover:bg-[#eef2f7] disabled:opacity-40"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={onDuplicate}
                  disabled={readOnly}
                  className="h-[34px] rounded-lg px-2.5 text-sm text-gitter-muted-2 hover:bg-[#eef2f7] disabled:opacity-40"
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={onRemove}
                  disabled={readOnly}
                  className="h-[34px] rounded-lg px-2.5 text-sm text-gitter-danger hover:bg-gitter-danger-soft disabled:opacity-40"
                >
                  Delete
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onDone}
                className="h-11 min-w-[140px] rounded-[10px] bg-gitter-blue px-5 text-[14.5px] font-medium text-white hover:bg-gitter-blue-hover"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DestinationSelect({
  value,
  onChange,
  questions,
  sections,
  sectionStartById,
  includeLinear = false,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  questions: SurveyQuestion[];
  sections: SurveySection[];
  sectionStartById: Map<string, string>;
  includeLinear?: boolean;
  ariaLabel: string;
}) {
  return (
    <select
      value={value}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 min-w-[200px] flex-1 rounded-[9px] border border-gitter-line-strong bg-white px-2.5 text-sm"
    >
      {includeLinear ? (
        <option value="linear">Next question in order</option>
      ) : (
        <option value="next">Next question</option>
      )}
      <option value="end">End of survey</option>
      {sections.length > 0 ? (
        <optgroup label="Sections">
          {sections.map((section) => {
            const startId = sectionStartById.get(section.id);
            return (
              <option
                key={section.id}
                value={`section:${section.id}`}
                disabled={!startId}
              >
                {section.title || "Untitled section"}
                {startId ? ` · starts at ${startId}` : " · empty"}
              </option>
            );
          })}
        </optgroup>
      ) : null}
      <optgroup label="Questions">
        {questions.map((item) => (
          <option key={item.id} value={item.id}>
            {item.id} · {shortText(item.prompt, 52)}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

function LogicDrawer({
  questionId,
  questions,
  sections,
  rules,
  defaultDestination,
  onChange,
  onDefaultDestinationChange,
  onClose,
  onSave,
  readOnly = false,
}: {
  questionId: string;
  questions: SurveyQuestion[];
  sections: SurveySection[];
  rules: BranchRule[];
  defaultDestination?: BranchDestination;
  onChange: (rules: BranchRule[]) => void;
  onDefaultDestinationChange: (destination: BranchDestination | undefined) => void;
  onClose: () => void;
  onSave: () => void;
  readOnly?: boolean;
}) {
  const question = questions.find((item) => item.id === questionId);
  const sourceIndex = questions.findIndex((item) => item.id === questionId);
  const conditionSources = questions.slice(0, Math.max(0, sourceIndex + 1));
  const sectionStartById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of questions) {
      if (item.sectionId && !map.has(item.sectionId)) {
        map.set(item.sectionId, item.id);
      }
    }
    return map;
  }, [questions]);

  const updateRule = (index: number, next: BranchRule) => {
    onChange(rules.map((rule, ruleIndex) => (ruleIndex === index ? next : rule)));
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close logic drawer"
        className="absolute inset-0 bg-[rgba(11,18,32,0.35)]"
        onClick={onClose}
      />
      <div className="relative flex h-full w-full max-w-[600px] flex-col bg-white shadow-[-12px_0_40px_rgba(15,23,42,0.15)]">
        <div className="border-b border-[#eef1f6] px-7 pb-[18px] pt-6">
          <div className="text-xs font-medium uppercase tracking-[0.04em] text-gitter-muted">
            Logic
          </div>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="font-mono text-sm text-gitter-blue">{questionId}</span>
            <span className="text-[17px] font-semibold leading-snug">
              {question?.prompt ?? "Question"}
            </span>
          </div>
          <p className="mt-2.5 mb-0 text-[13.5px] leading-6 text-gitter-muted">
            Conditional rules run top to bottom. Use an unconditional rule (or “Otherwise”) to jump
            after this question without checking an answer — e.g. skip the other branch and continue
            to a shared question or the next section.
          </p>
        </div>

        {readOnly ? (
          <p className="m-0 border-b border-[#d7e3ff] bg-[#f3f7ff] px-7 py-2.5 text-sm text-gitter-blue-hover">
            This survey is published. Close it before changing logic.
          </p>
        ) : null}
        <div
          className={`flex flex-1 flex-col gap-4 overflow-auto px-7 py-6 ${
            readOnly ? "pointer-events-none opacity-70" : ""
          }`}
        >
          {rules.map((rule, ruleIndex) => (
            <div
              key={rule.id}
              className="flex flex-col gap-3.5 rounded-[14px] border border-[#e2e8f0] bg-[#fbfcfe] p-[18px]"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-gitter-ink-soft">
                  Rule {ruleIndex + 1}
                  {rule.when.conditions.length === 0 ? " · always" : ""}
                </span>
                <button
                  type="button"
                  onClick={() => onChange(rules.filter((_, index) => index !== ruleIndex))}
                  className="text-[13px] text-gitter-danger"
                >
                  Delete rule
                </button>
              </div>

              {rule.when.conditions.length === 0 ? (
                <div className="rounded-lg border border-[#d7e3ff] bg-[#f3f7ff] px-3 py-2.5 text-sm text-gitter-blue-hover">
                  Always applies (no answer check).{" "}
                  <button
                    type="button"
                    onClick={() =>
                      updateRule(ruleIndex, {
                        ...rule,
                        when: {
                          ...rule.when,
                          conditions: [
                            defaultCondition(questions, questionId, rules),
                          ],
                        },
                      })
                    }
                    className="font-medium underline"
                  >
                    Add a condition
                  </button>
                </div>
              ) : null}

              {rule.when.conditions.map((condition, conditionIndex) => {
                const source = questions.find((item) => item.id === condition.questionId);
                const ops = operatorsFor(source);
                const values = valueOptionsFor(source);
                const showValue = needsValue(condition.operator);
                return (
                  <div key={`${rule.id}-${conditionIndex}`} className="flex flex-col gap-2">
                    {conditionIndex > 0 ? (
                      <button
                        type="button"
                        title="Switch AND / OR"
                        onClick={() =>
                          updateRule(ruleIndex, {
                            ...rule,
                            when: {
                              ...rule.when,
                              combinator: rule.when.combinator === "all" ? "any" : "all",
                            },
                          })
                        }
                        className="self-start rounded-full border border-[#cddcff] bg-gitter-blue-soft px-3 py-0.5 text-xs font-semibold text-gitter-blue-hover"
                      >
                        {rule.when.combinator === "all" ? "AND" : "OR"}
                      </button>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-5 text-sm text-gitter-muted">
                        {conditionIndex === 0 ? "If" : ""}
                      </span>
                      <select
                        value={condition.questionId}
                        aria-label="Condition question"
                        onChange={(event) => {
                          const nextQuestion = questions.find(
                            (item) => item.id === event.target.value,
                          );
                          const operator = operatorsFor(nextQuestion)[0] ?? "equals";
                          const options = valueOptionsFor(nextQuestion);
                          const next: BranchCondition = {
                            questionId: event.target.value,
                            operator,
                            value: needsValue(operator) ? (options[0] ?? "") : undefined,
                          };
                          updateRule(ruleIndex, {
                            ...rule,
                            when: {
                              ...rule.when,
                              conditions: rule.when.conditions.map((item, index) =>
                                index === conditionIndex ? next : item,
                              ),
                            },
                          });
                        }}
                        className="h-[38px] max-w-[220px] rounded-[9px] border border-gitter-line-strong bg-white px-2 text-[13.5px]"
                      >
                        {conditionSources.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.id} · {shortText(item.prompt, 34)}
                          </option>
                        ))}
                      </select>
                      <select
                        value={condition.operator}
                        aria-label="Condition operator"
                        onChange={(event) => {
                          const operator = event.target.value as BranchOperator;
                          updateRule(ruleIndex, {
                            ...rule,
                            when: {
                              ...rule.when,
                              conditions: rule.when.conditions.map((item, index) =>
                                index === conditionIndex
                                  ? {
                                      ...item,
                                      operator,
                                      value: needsValue(operator)
                                        ? (item.value ?? values[0] ?? "")
                                        : undefined,
                                    }
                                  : item,
                              ),
                            },
                          });
                        }}
                        className="h-[38px] rounded-[9px] border border-gitter-line-strong bg-white px-2 text-[13.5px]"
                      >
                        {ops.map((operator) => (
                          <option key={operator} value={operator}>
                            {OPERATOR_LABELS[operator]}
                          </option>
                        ))}
                      </select>
                      {showValue && values.length > 0 ? (
                        <select
                          value={String(condition.value ?? "")}
                          aria-label="Condition value"
                          onChange={(event) =>
                            updateRule(ruleIndex, {
                              ...rule,
                              when: {
                                ...rule.when,
                                conditions: rule.when.conditions.map((item, index) =>
                                  index === conditionIndex
                                    ? { ...item, value: event.target.value }
                                    : item,
                                ),
                              },
                            })
                          }
                          className="h-[38px] max-w-[200px] rounded-[9px] border border-gitter-line-strong bg-white px-2 text-[13.5px]"
                        >
                          {values.map((value) => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {showValue && values.length === 0 ? (
                        <input
                          type={
                            source?.type === "numeric" || source?.type === "likert"
                              ? "number"
                              : "text"
                          }
                          value={String(condition.value ?? "")}
                          aria-label="Condition value"
                          onChange={(event) =>
                            updateRule(ruleIndex, {
                              ...rule,
                              when: {
                                ...rule.when,
                                conditions: rule.when.conditions.map((item, index) =>
                                  index === conditionIndex
                                    ? {
                                        ...item,
                                        value:
                                          source?.type === "numeric" || source?.type === "likert"
                                            ? Number(event.target.value)
                                            : event.target.value,
                                      }
                                    : item,
                                ),
                              },
                            })
                          }
                          className="h-[38px] w-[110px] rounded-[9px] border border-gitter-line-strong px-2.5 text-[13.5px]"
                        />
                      ) : null}
                      <button
                        type="button"
                        aria-label="Remove condition"
                        onClick={() =>
                          updateRule(ruleIndex, {
                            ...rule,
                            when: {
                              ...rule.when,
                              conditions: rule.when.conditions.filter(
                                (_, index) => index !== conditionIndex,
                              ),
                            },
                          })
                        }
                        className="h-8 w-7 rounded-md text-gitter-muted hover:bg-gitter-danger-soft"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}

              {rule.when.conditions.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    updateRule(ruleIndex, {
                      ...rule,
                      when: {
                        ...rule.when,
                        conditions: [
                          ...rule.when.conditions,
                          defaultCondition(questions, questionId, rules),
                        ],
                      },
                    })
                  }
                  className="self-start text-[13.5px] font-medium text-gitter-blue"
                >
                  + Add condition (AND / OR)
                </button>
              ) : null}

              {rule.when.conditions.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    updateRule(ruleIndex, {
                      ...rule,
                      when: { ...rule.when, conditions: [] },
                    })
                  }
                  className="self-start text-[13px] font-medium text-gitter-muted-2 hover:text-gitter-blue"
                >
                  Remove conditions (always apply)
                </button>
              ) : null}

              <div className="flex flex-wrap items-center gap-2.5 border-t border-dashed border-[#dbe1ea] pt-3">
                <span className="text-sm font-semibold">Then go to</span>
                <DestinationSelect
                  value={destinationKey(rule)}
                  ariaLabel="Destination"
                  questions={questions}
                  sections={sections}
                  sectionStartById={sectionStartById}
                  onChange={(value) =>
                    updateRule(ruleIndex, {
                      ...rule,
                      destination: parseDestination(value),
                    })
                  }
                />
              </div>
              <div className="rounded-lg border border-[#eef1f6] bg-white px-3 py-2 text-[13px] leading-5 text-gitter-muted-2">
                {ruleSentence(rule, sections)}
              </div>
            </div>
          ))}

          {(() => {
            const source = questions.find((item) => item.id === questionId);
            const options = valueOptionsFor(source);
            if (options.length === 0) {
              return null;
            }
            const covered = usedEqualsValues(rules, questionId);
            const missing = options.filter((option) => !covered.has(option.trim()));
            if (missing.length === 0 || rules.length === 0) {
              return null;
            }
            return (
              <div className="rounded-[10px] border border-[#f3dca8] bg-[#fff7e6] px-3 py-2.5 text-[13px] leading-5 text-[#7a4a00]">
                No rule yet for: {missing.map((option) => `“${option}”`).join(", ")}.
                Add a rule for each choice, or respondents fall through to the next
                question in order.
              </div>
            );
          })()}

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() =>
                onChange([...rules, emptyRule(questions, questionId, rules)])
              }
              className="h-11 flex-1 rounded-xl border border-dashed border-[#9fb4e8] bg-white px-3 text-[14.5px] font-medium text-gitter-blue-hover hover:bg-gitter-blue-soft"
            >
              + Add if/then rule
            </button>
            <button
              type="button"
              onClick={() =>
                onChange([
                  ...rules,
                  emptyRule(questions, questionId, rules, true),
                ])
              }
              className="h-11 flex-1 rounded-xl border border-dashed border-[#cbd5e1] bg-white px-3 text-[14.5px] text-gitter-muted-2 hover:bg-[#f1f5f9]"
            >
              + Always jump
            </button>
          </div>

          <div className="rounded-[14px] border border-[#e2e8f0] bg-white p-[18px]">
            <div className="text-[13px] font-semibold text-gitter-ink-soft">
              Otherwise
            </div>
            <p className="mt-1.5 mb-3 text-[13px] leading-5 text-gitter-muted">
              Used when no rule matches — for example, after the last question in a section, jump to
              another section without checking an answer.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-sm font-semibold">Go to</span>
              <DestinationSelect
                value={destinationSelectValue(defaultDestination)}
                ariaLabel="Default destination"
                includeLinear
                questions={questions}
                sections={sections}
                sectionStartById={sectionStartById}
                onChange={(value) =>
                  onDefaultDestinationChange(parseOptionalDestination(value))
                }
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 border-t border-[#eef1f6] px-7 py-4">
          <button
            type="button"
            onClick={onClose}
            className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-[14.5px]"
          >
            Cancel
          </button>
          {readOnly ? null : (
            <button
              type="button"
              onClick={onSave}
              className="h-[42px] rounded-[10px] bg-gitter-blue px-5 text-[14.5px] font-medium text-white"
            >
              Save logic
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function SurveyBuilder({
  initialSurvey,
  responseCount = 0,
}: SurveyBuilderProps) {
  const [tab, setTab] = useState<EditorTab>("edit");
  const [title, setTitle] = useState(initialSurvey.title);
  const [description, setDescription] = useState(initialSurvey.description);
  const [status, setStatus] = useState<SurveyStatus>(initialSurvey.status);
  // Participant link: what the researcher is typing vs. what is saved on the server.
  const [publicSlug, setPublicSlug] = useState(initialSurvey.publicSlug ?? "");
  const [savedPublicSlug, setSavedPublicSlug] = useState(initialSurvey.publicSlug ?? "");
  const [previousPublicSlugs, setPreviousPublicSlugs] = useState<string[]>(
    initialSurvey.previousPublicSlugs ?? [],
  );
  const [savedStatus, setSavedStatus] = useState<SurveyStatus>(initialSurvey.status);
  const [supportedModes, setSupportedModes] = useState<PresentationMode[]>(["section"]);
  const [settings, setSettings] = useState<SurveySettings>(() =>
    normalizeSurveySettings(initialSurvey.settings, initialSurvey.supportedModes),
  );
  const [editorSeed] = useState(() => structureForEditor(initialSurvey));
  const [questions, setQuestions] = useState<SurveyQuestion[]>(editorSeed.questions);
  const [sections, setSections] = useState<SurveySection[]>(editorSeed.sections);
  const [layout, setLayout] = useState<SurveyLayoutItem[]>(editorSeed.layout);
  const [branching, setBranching] = useState<QuestionBranching[]>(editorSeed.branching);
  const [openQuestionId, setOpenQuestionId] = useState<string | null>(
    editorSeed.questions[0]?.id ?? null,
  );
  const [saving, setSaving] = useState(false);
  const [contactSaveAttempted, setContactSaveAttempted] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [issues, setIssues] = useState<SaveIssue[]>([]);
  const [issuesExpanded, setIssuesExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [logicQuestionId, setLogicQuestionId] = useState<string | null>(null);
  const [logicDraft, setLogicDraft] = useState<BranchRule[]>([]);
  const [logicDefaultDestination, setLogicDefaultDestination] = useState<
    BranchDestination | undefined
  >(undefined);
  const [trace, setTrace] = useState<TraceAnswers>({});

  const nextQuestionId = useMemo(() => {
    let index = questions.length + 1;
    while (questions.some((question) => question.id === `q${index}`)) {
      index += 1;
    }
    return `q${index}`;
  }, [questions]);

  const draftSurvey: SurveyRecord = useMemo(
    () => ({
      id: initialSurvey.id,
      title,
      description,
      status,
      supportedModes,
      questions,
      branching,
      sections,
      layout,
      settings: normalizeSurveySettings(settings, supportedModes),
    }),
    [
      initialSurvey.id,
      title,
      description,
      status,
      supportedModes,
      questions,
      branching,
      sections,
      layout,
      settings,
    ],
  );

  const branchingIssues = useMemo(
    () => validateBranching(toBranchingSurveyDefinition(draftSurvey)),
    [draftSurvey],
  );

  const issueQuestionIds = useMemo(
    () =>
      new Set(
        branchingIssues
          .filter((issue) => issue.questionId)
          .map((issue) => issue.questionId as string),
      ),
    [branchingIssues],
  );

  const traceAnswers = useMemo(() => {
    const answers: Record<string, AnswerValue> = {};
    for (const [questionId, raw] of Object.entries(trace)) {
      if (raw === "") {
        continue;
      }
      const question = questions.find((item) => item.id === questionId);
      if (!question) {
        continue;
      }
      if (question.type === "multiple_choice") {
        answers[questionId] = [raw];
      } else if (question.type === "likert" || question.type === "numeric") {
        answers[questionId] = Number(raw);
      } else {
        answers[questionId] = raw;
      }
    }
    return answers;
  }, [trace, questions]);

  const traceOn = Object.values(trace).some((value) => value !== "");
  const onPath = useMemo(
    () => new Set(computeVisibleQuestionIds(draftSurvey, traceAnswers)),
    [draftSurvey, traceAnswers],
  );

  const unreachableIds = useMemo(
    () =>
      new Set(
        branchingIssues
          .filter((issue) => issue.code === "UNREACHABLE_QUESTION" && issue.questionId)
          .map((issue) => issue.questionId as string),
      ),
    [branchingIssues],
  );

  const questionIndexById = useMemo(
    () => new Map(questions.map((question, index) => [question.id, index])),
    [questions],
  );

  const mapMeta = useMemo(() => {
    const nodeHeight = 108;
    const resolveDestIndex = (
      destination: BranchDestination,
      fromIndex: number,
    ): number => {
      if (destination.kind === "end") {
        return questions.length;
      }
      if (destination.kind === "next") {
        return fromIndex + 1;
      }
      if (destination.kind === "section") {
        const firstInSection = questions.find(
          (item) => item.sectionId === destination.sectionId,
        )?.id;
        return firstInSection ? (questionIndexById.get(firstInSection) ?? -1) : -1;
      }
      return questionIndexById.get(destination.questionId) ?? -1;
    };
    const edges: Array<{ d: string; color: string; opacity: number }> = [];
    let lane = 0;
    const pushEdge = (fromIndex: number, destIndex: number, offset: number) => {
      if (destIndex < 0 || destIndex === fromIndex + 1) {
        return;
      }
      const ys = fromIndex * nodeHeight + 28 + offset;
      const yt = destIndex * nodeHeight + 28;
      const lx = 18 + (lane % 8) * 20;
      lane += 1;
      edges.push({
        d: `M0 ${ys} H${lx} V${yt} H8`,
        color: `oklch(0.52 0.15 ${EDGE_HUES[fromIndex % EDGE_HUES.length]})`,
        opacity: traceOn && !onPath.has(questions[fromIndex]?.id ?? "") ? 0.15 : 1,
      });
    };
    questions.forEach((question, index) => {
      const entry = branching.find((item) => item.questionId === question.id);
      const rules = entry?.rules ?? [];
      rules.forEach((rule, ruleIndex) => {
        pushEdge(
          index,
          resolveDestIndex(rule.destination, index),
          (ruleIndex - (rules.length - 1) / 2) * 8,
        );
      });
      if (entry?.defaultDestination) {
        pushEdge(index, resolveDestIndex(entry.defaultDestination, index), 10);
      }
    });
    return { edges, nodeHeight };
  }, [questions, branching, traceOn, onPath, questionIndexById]);

  const publishAccess = evaluateSurveyAccess({
    status,
    settings: normalizeSurveySettings(settings, supportedModes),
    responseCount,
  });

  const traceSources = useMemo(() => {
    const ids = [
      ...new Set(
        branching.flatMap((item) =>
          item.rules.flatMap((rule) => rule.when.conditions.map((condition) => condition.questionId)),
        ),
      ),
    ];
    return ids
      .map((id) => questions.find((question) => question.id === id))
      .filter((question): question is SurveyQuestion => Boolean(question));
  }, [branching, questions]);

  const tone = statusTone(status);
  const publicRef = savedPublicSlug || initialSurvey.id;
  const publicPath = `/s/${publicRef}`;
  const staffTestPath = `${publicPath}?staff=1`;
  const normalizedSlugInput = normalizePublicSlugInput(publicSlug);
  const slugProblem =
    normalizedSlugInput === "" ? null : validatePublicSlug(normalizedSlugInput);
  const slugDirty = normalizedSlugInput !== savedPublicSlug;
  const suggestedSlug = suggestPublicSlug(title);
  const olderLinks = [
    ...(savedPublicSlug ? [initialSurvey.id] : []),
    ...previousPublicSlugs,
  ].filter((ref, index, all) => ref !== publicRef && all.indexOf(ref) === index);
  const previewPath = `/researcher/preview/${initialSurvey.id}`;

  const tabs: Array<{ id: EditorTab; label: string; badge?: number }> = [
    { id: "edit", label: "Edit" },
    {
      id: "map",
      label: "Logic map",
      badge: branchingIssues.filter((issue) => issue.severity === "error").length || undefined,
    },
    { id: "set", label: "Settings" },
    { id: "pub", label: "Publish" },
  ];

  const layoutSections = useMemo(() => {
    const byId = new Map(sections.map((section) => [section.id, section]));
    const seen = new Set<string>();
    const ordered: SurveySection[] = [];
    for (const item of layout) {
      if (item.type !== "section" || seen.has(item.id)) {
        continue;
      }
      seen.add(item.id);
      const section = byId.get(item.id);
      if (section) {
        ordered.push(section);
      }
    }
    return ordered;
  }, [layout, sections]);

  const commitStructure = (
    nextQuestions: SurveyQuestion[],
    nextLayout: SurveyLayoutItem[],
    options?: {
      branching?: QuestionBranching[];
      sections?: SurveySection[];
      focusQuestionId?: string | null;
    },
  ) => {
    const sourceBranching = options?.branching ?? branching;
    const nextSections = pruneSectionsToLayout(
      options?.sections ?? sections,
      nextLayout,
    );
    setSections(nextSections);
    if (!canRenumberQuestionIds(status)) {
      setQuestions(nextQuestions);
      setLayout(nextLayout);
      if (options?.branching) {
        setBranching(options.branching);
      }
      if (options?.focusQuestionId !== undefined) {
        setOpenQuestionId(options.focusQuestionId);
      }
      return;
    }

    const result = renumberQuestionsSequentially(
      nextQuestions,
      nextLayout,
      sourceBranching,
    );
    setQuestions(result.questions);
    setLayout(result.layout);
    setBranching(result.branching);

    const remap = (id: string | null) => {
      if (!id) {
        return id;
      }
      return result.idMap.get(id) ?? id;
    };

    if (options?.focusQuestionId !== undefined) {
      setOpenQuestionId(remap(options.focusQuestionId));
    } else {
      setOpenQuestionId((prev) => remap(prev));
    }
    setLogicQuestionId((prev) => remap(prev));
  };

  const updateQuestion = (index: number, next: SurveyQuestion) => {
    setQuestions((prev) => prev.map((question, i) => (i === index ? next : question)));
  };

  const moveQuestion = (index: number, direction: -1 | 1) => {
    const question = questions[index];
    if (!question) {
      return;
    }
    const from = layout.findIndex(
      (item) => item.type === "question" && item.id === question.id,
    );
    if (from < 0) {
      return;
    }
    const to = from + direction;
    if (to < 0 || to >= layout.length) {
      return;
    }
    const nextLayout = [...layout];
    const [item] = nextLayout.splice(from, 1);
    nextLayout.splice(to, 0, item);
    commitStructure(applyLayoutToQuestions(questions, nextLayout), nextLayout);
  };

  const openLogic = (questionId: string) => {
    const existing = branching.find((item) => item.questionId === questionId);
    setLogicQuestionId(questionId);
    setLogicDraft(structuredClone(existing?.rules ?? []));
    setLogicDefaultDestination(
      existing?.defaultDestination
        ? structuredClone(existing.defaultDestination)
        : undefined,
    );
  };

  const saveLogic = () => {
    if (structureLocked) {
      setLogicQuestionId(null);
      return;
    }
    if (!logicQuestionId) {
      return;
    }
    setBranching((prev) => {
      const others = prev.filter((item) => item.questionId !== logicQuestionId);
      if (logicDraft.length === 0 && !logicDefaultDestination) {
        return others;
      }
      return [
        ...others,
        {
          questionId: logicQuestionId,
          rules: logicDraft,
          ...(logicDefaultDestination
            ? { defaultDestination: logicDefaultDestination }
            : {}),
        },
      ];
    });
    setLogicQuestionId(null);
    setMessage("Logic saved. Save the survey to persist.");
  };

  const saveSurvey = async (override?: {
    status?: SurveyStatus;
    branching?: QuestionBranching[];
  }) => {
    const slugChanged = normalizePublicSlugInput(publicSlug) !== savedPublicSlug;
    if (
      slugChanged &&
      savedStatus === "open" &&
      !window.confirm(
        "This survey is published. Changing the public link adds a new address; the current link and the old ones keep working and redirect to the new one. Continue?",
      )
    ) {
      return;
    }

    const contactIssues = surveyContactIssues(settings.contacts);
    if (contactIssues.length > 0) {
      setContactSaveAttempted(true);
      setTab("set");
      setMessage(contactIssues[0]!.message);
      return;
    }

    setSaving(true);
    setMessage(null);
    setIssues([]);
    setIssuesExpanded(false);

    const branchingPayload = override?.branching ?? branching;
    const statusPayload = override?.status ?? status;

    try {
      const response = await fetch(`/api/surveys/${initialSurvey.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: initialSurvey.id,
          title,
          description,
          status: statusPayload,
          supportedModes: ["section"],
          questions,
          branching: branchingPayload,
          sections,
          layout,
          publicSlug: normalizePublicSlugInput(publicSlug),
          settings: normalizeSurveySettings(
            { ...settings, defaultMode: "section" },
            ["section"],
          ),
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        message?: string;
        issues?: SaveIssue[];
        survey?: SurveyRecord;
      };

      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Save failed.");
        setIssues(payload.issues ?? []);
      } else {
        setContactSaveAttempted(false);
        setMessage("Survey saved.");
        setIssues(payload.issues ?? []);
        if (payload.survey) {
          const nextStructure = structureForEditor(payload.survey);
          setQuestions(nextStructure.questions);
          setBranching(nextStructure.branching);
          setTitle(payload.survey.title);
          setDescription(payload.survey.description);
          setStatus(payload.survey.status);
          setSavedStatus(payload.survey.status);
          setPublicSlug(payload.survey.publicSlug ?? "");
          setSavedPublicSlug(payload.survey.publicSlug ?? "");
          setPreviousPublicSlugs(payload.survey.previousPublicSlugs ?? []);
          setSupportedModes(payload.survey.supportedModes);
          setSections(nextStructure.sections);
          setLayout(nextStructure.layout);
          setSettings(
            normalizeSurveySettings(payload.survey.settings, payload.survey.supportedModes),
          );
          setOpenQuestionId((prev) => {
            if (prev && nextStructure.questions.some((question) => question.id === prev)) {
              return prev;
            }
            return nextStructure.questions[0]?.id ?? null;
          });
        }
      }
    } catch {
      setMessage("Save failed due to a network/server error.");
    } finally {
      setSaving(false);
    }
  };

  const structureLocked = status === "open";
  const publishLive = status === "open" && publishAccess.accepting;
  const pilotLive = status === "pilot" && publishAccess.accepting;
  const publishHeadline =
    status === "draft"
      ? "Draft"
      : status === "pilot"
        ? pilotLive
          ? "Pilot running"
          : "Pilot, not accepting responses right now"
        : status === "closed"
          ? "Closed"
          : publishLive
            ? "Accepting responses"
            : "Published, not accepting responses right now";
  const publishSub =
    status === "draft"
      ? "Not visible to participants. Start a pilot to gather trial responses, or publish when ready."
      : status === "pilot"
        ? pilotLive
          ? "Invite testers with personalized links. Admin and collaborator tests use the staff test link. The public link stays closed until publish."
          : publishAccess.message || "This pilot is not accepting responses right now."
        : status === "closed"
          ? "The public link shows a “survey closed” message. Existing responses are kept."
          : publishLive
            ? `Open until ${settings.closeDate || "closed manually"}${
                settings.responseLimit
                  ? ` · ${responseCount} of ${settings.responseLimit} responses`
                  : ""
              }.`
            : publishAccess.message || "This survey is not accepting responses right now.";
  const publishBannerClass = publishLive
    ? "bg-gitter-ok-soft"
    : pilotLive
      ? "bg-gitter-blue-soft"
      : status === "draft" || (status === "open" && !publishLive) || (status === "pilot" && !pilotLive)
        ? "bg-gitter-warn-soft"
        : "bg-[#eef1f5]";
  const publishTextClass = publishLive
    ? "text-gitter-ok"
    : pilotLive
      ? "text-gitter-blue-hover"
      : status === "draft" || (status === "open" && !publishLive) || (status === "pilot" && !pilotLive)
        ? "text-gitter-warn"
        : "text-gitter-muted-2";

  const assertReadyToCollect = (next: SurveyStatus): boolean => {
    if (
      (next === "pilot" || next === "open") &&
      branchingIssues.some((issue) => issue.severity === "error")
    ) {
      setMessage(
        next === "pilot"
          ? "Fix logic errors before starting a pilot."
          : "Fix logic errors before publishing.",
      );
      setTab("map");
      return false;
    }
    if ((next === "pilot" || next === "open") && questions.length === 0) {
      setMessage("Add at least one question before collecting responses.");
      setTab("edit");
      return false;
    }
    return true;
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-[58px] shrink-0 flex-wrap items-center gap-4 border-b border-gitter-line bg-white px-5">
        <Link
          href="/researcher/dashboard"
          className="rounded-lg px-2.5 py-2 text-sm text-gitter-muted-2 no-underline hover:bg-[#eef2f7]"
        >
          ← Surveys
        </Link>
        <div className="max-w-[280px] truncate text-[15px] font-semibold">{title}</div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[12.5px] font-medium ${tone.bg} ${tone.fg}`}
        >
          {statusLabel(status)}
        </span>
        <div className="ml-3 flex flex-1 gap-0.5">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium ${
                tab === item.id
                  ? "bg-gitter-blue-soft text-gitter-blue-hover"
                  : "text-gitter-muted-2 hover:bg-[#eef2f7]"
              }`}
            >
              {item.label}
              {item.badge ? (
                <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#c0352b] px-1 text-[11px] text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        <Link
          href={`/researcher/responses/${initialSurvey.id}`}
          className="rounded-[9px] px-3.5 py-2 text-sm text-gitter-muted-2 no-underline hover:bg-[#eef2f7]"
        >
          Responses
        </Link>
        <Link
          href={previewPath}
          className="rounded-[9px] px-3.5 py-2 text-sm text-gitter-muted-2 no-underline hover:bg-[#eef2f7]"
        >
          Preview
        </Link>
        <a
          href={`/researcher/surveys/${initialSurvey.id}/instrument`}
          className="rounded-[9px] px-3.5 py-2 text-sm text-gitter-muted-2 no-underline hover:bg-[#eef2f7]"
        >
          Download instrument
        </a>
        <ResearcherHelpLink className="rounded-[9px] px-3.5 py-2 text-sm text-gitter-muted-2 no-underline hover:bg-[#eef2f7]" />
        <button
          type="button"
          onClick={() => void saveSurvey()}
          disabled={saving}
          className="h-9 rounded-[9px] bg-gitter-blue px-4 text-sm font-medium text-white hover:bg-gitter-blue-hover disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </header>

      {message || issues.length > 0 ? (
        <div className="shrink-0 border-b border-gitter-line bg-white px-5 py-2.5 text-sm text-gitter-muted-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              {message ? <span>{message}</span> : null}
              {issues.length > 0
                ? (() => {
                    const errorCount = issues.filter(
                      (issue) => issue.severity === "error",
                    ).length;
                    const warningCount = issues.length - errorCount;
                    return (
                      <span className={message ? "ml-2" : undefined}>
                        {errorCount > 0 ? (
                          <span className="text-gitter-danger">
                            {errorCount} error{errorCount === 1 ? "" : "s"}
                          </span>
                        ) : null}
                        {errorCount > 0 && warningCount > 0 ? " · " : null}
                        {warningCount > 0 ? (
                          <span className="text-gitter-warn">
                            {warningCount} warning{warningCount === 1 ? "" : "s"}
                          </span>
                        ) : null}
                      </span>
                    );
                  })()
                : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {issues.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setTab("map")}
                    className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-gitter-blue-hover hover:bg-gitter-blue-soft"
                  >
                    Review in logic map
                  </button>
                  <button
                    type="button"
                    onClick={() => setIssuesExpanded((prev) => !prev)}
                    className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-gitter-muted-2 hover:bg-[#eef2f7]"
                  >
                    {issuesExpanded ? "Hide details" : "Show details"}
                  </button>
                </>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setMessage(null);
                  setIssues([]);
                  setIssuesExpanded(false);
                }}
                className="rounded-lg px-2.5 py-1.5 text-[13px] text-gitter-muted hover:bg-[#eef2f7]"
                aria-label="Dismiss save message"
              >
                Dismiss
              </button>
            </div>
          </div>
          {issuesExpanded && issues.length > 0 ? (
            <ul className="mt-2 max-h-40 list-disc overflow-y-auto pl-5">
              {issues.map((issue) => (
                <li
                  key={`${issue.severity}-${issue.message}`}
                  className={
                    issue.severity === "error" ? "text-gitter-danger" : "text-gitter-warn"
                  }
                >
                  {issue.severity}: {issue.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {structureLocked ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d7e3ff] bg-[#f3f7ff] px-5 py-2.5 text-sm text-gitter-blue-hover">
          <span>
            This survey is published. Structure is locked — close it on the Publish tab to edit
            questions or logic. (Pilot mode stays editable.)
          </span>
          <button
            type="button"
            onClick={() => setTab("pub")}
            className="rounded-lg bg-white px-3 py-1.5 text-[13px] font-medium text-gitter-blue-hover"
          >
            Open Publish
          </button>
        </div>
      ) : null}

      {tab === "edit" ? (
        <EditCanvas
          title={title}
          description={description}
          onTitleChange={setTitle}
          onDescriptionChange={setDescription}
          questions={questions}
          sections={sections}
          layout={layout}
          issueQuestionIds={issueQuestionIds}
          openQuestionId={openQuestionId}
          onOpenQuestionIdChange={setOpenQuestionId}
          onStructureChange={(nextQuestions, nextLayout, options) =>
            commitStructure(nextQuestions, nextLayout, options)
          }
          onSectionsChange={setSections}
          onOpenLogic={openLogic}
          onReviewLogic={() => setTab("map")}
          branchingIssueCount={branchingIssues.length}
          readOnly={structureLocked}
          renderQuestionCard={({ question, index, needsAttention }) => (
            <QuestionCard
              question={question}
              open={openQuestionId === question.id}
              readOnly={structureLocked}
              onToggle={() =>
                setOpenQuestionId((current) =>
                  current === question.id ? null : question.id,
                )
              }
              onDone={() => setOpenQuestionId(null)}
              onChange={(next) => {
                if (next.sectionId === question.sectionId) {
                  updateQuestion(index, next);
                  return;
                }
                const without = layout.filter(
                  (item) => !(item.type === "question" && item.id === question.id),
                );
                let nextLayout: SurveyLayoutItem[];
                if (!next.sectionId) {
                  nextLayout = [...without, { type: "question", id: question.id }];
                } else {
                  const sectionIndex = without.findIndex(
                    (item) => item.type === "section" && item.id === next.sectionId,
                  );
                  let insertAt = sectionIndex < 0 ? without.length : sectionIndex + 1;
                  if (sectionIndex >= 0) {
                    while (
                      insertAt < without.length &&
                      without[insertAt].type === "question"
                    ) {
                      insertAt += 1;
                    }
                  }
                  nextLayout = [...without];
                  nextLayout.splice(insertAt, 0, {
                    type: "question",
                    id: question.id,
                  });
                }
                const nextQuestions = questions.map((item, itemIndex) =>
                  itemIndex === index ? next : item,
                );
                commitStructure(
                  applyLayoutToQuestions(nextQuestions, nextLayout),
                  nextLayout,
                );
              }}
              onRemove={() => {
                const nextQuestions = questions.filter((_, i) => i !== index);
                const nextLayout = layout.filter(
                  (item) => !(item.type === "question" && item.id === question.id),
                );
                const nextBranching = branching.filter(
                  (entry) => entry.questionId !== question.id,
                );
                commitStructure(nextQuestions, nextLayout, {
                  branching: nextBranching,
                  focusQuestionId:
                    openQuestionId === question.id ? null : openQuestionId,
                });
              }}
              onMove={(direction) => moveQuestion(index, direction)}
              onDuplicate={() => {
                const created = cloneQuestion(question, nextQuestionId);
                const nextQuestions = [
                  ...questions.slice(0, index + 1),
                  created,
                  ...questions.slice(index + 1),
                ];
                const at = layout.findIndex(
                  (item) => item.type === "question" && item.id === question.id,
                );
                const nextLayout = [...layout];
                nextLayout.splice(at + 1, 0, { type: "question", id: created.id });
                commitStructure(nextQuestions, nextLayout, {
                  focusQuestionId: created.id,
                });
              }}
              onOpenLogic={() => openLogic(question.id)}
              canMoveUp={index > 0}
              canMoveDown={index < questions.length - 1}
              ruleCount={
                branching.find((entry) => entry.questionId === question.id)?.rules.length ??
                0
              }
              needsAttention={needsAttention}
              sections={layoutSections}
              layoutSectionId={questionSectionFromLayout(layout, question.id)}
            />
          )}
        />
      ) : null}

      {tab === "map" ? (
        <div className="flex-1 overflow-auto bg-gitter-canvas px-8 py-10 pb-24">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-8 lg:flex-row lg:items-start">
            <div className="min-w-0 flex-1">
              <h2 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">Logic map</h2>
              <p className="mt-1.5 text-[14.5px] leading-6 text-gitter-muted">
                Questions run top to bottom (Q1, Q2, …). Coloured arrows are jumps. Chips show
                answers that leave the linear path — select a question to edit its logic.
              </p>
              <div
                className="relative mt-6"
                style={{
                  height: `${(questions.length + 1) * mapMeta.nodeHeight}px`,
                }}
              >
                <div
                  className="absolute left-[22px] top-6 w-0.5 bg-[#d6deea]"
                  style={{ bottom: "84px" }}
                />
                <div className="absolute bottom-0 left-0 right-[200px] top-0">
                  {questions.map((question, index) => {
                    const entry = branching.find((item) => item.questionId === question.id);
                    const rules = entry?.rules ?? [];
                    const dimmed = traceOn && !onPath.has(question.id);
                    const highlighted = traceOn && onPath.has(question.id);
                    const dead = unreachableIds.has(question.id);
                    const otherwise = entry?.defaultDestination;
                    const displayId = mapQuestionLabel(index);
                    const chips = [
                      ...rules.map((rule) =>
                        ruleChipLabel(rule, sections, questionIndexById, question.id),
                      ),
                      ...(otherwise
                        ? [
                            `otherwise → ${destinationChipLabel(
                              otherwise,
                              sections,
                              questionIndexById,
                            )}`,
                          ]
                        : []),
                    ];
                    return (
                      <div
                        key={question.id}
                        className="absolute left-0 right-0 flex items-start gap-3"
                        style={{
                          top: `${index * mapMeta.nodeHeight}px`,
                          opacity: dimmed ? 0.38 : 1,
                        }}
                      >
                        <div className="mt-2 flex h-9 w-11 shrink-0 items-center justify-center">
                          <span
                            title={question.id}
                            className={`rounded-full border-2 border-gitter-canvas px-2 py-1 text-center font-mono text-[11px] font-semibold tracking-tight ${
                              highlighted
                                ? "bg-gitter-blue text-white"
                                : "bg-white text-gitter-blue"
                            }`}
                          >
                            {displayId}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openLogic(question.id)}
                          title={`${displayId} · ${question.id}`}
                          className={`flex min-h-[76px] min-w-0 flex-1 flex-col gap-1.5 overflow-hidden rounded-xl border bg-white px-4 py-3 text-left hover:border-[#9fb4e8] ${
                            dead
                              ? "border-[#f0b4ae]"
                              : highlighted
                                ? "border-[#9fb4e8]"
                                : "border-gitter-line"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="flex-1 truncate text-[14.5px] font-medium text-gitter-ink">
                              {question.prompt}
                            </span>
                            {rules.length > 0 || otherwise ? (
                              <span className="shrink-0 rounded-full bg-gitter-blue-soft px-2 py-0.5 text-[11px] font-medium text-gitter-blue-hover">
                                Has jumps
                              </span>
                            ) : null}
                            {dead ? (
                              <span className="shrink-0 rounded-full bg-gitter-danger-soft px-2 py-0.5 text-[11.5px] text-gitter-danger">
                                Unreachable
                              </span>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap gap-1.5 overflow-hidden text-xs">
                            {chips.length === 0 ? (
                              <span className="text-gitter-muted">
                                {typeLabel(question.type)} · continues to next
                              </span>
                            ) : (
                              chips.map((chip) => (
                                <span
                                  key={chip}
                                  className="max-w-[240px] truncate rounded-md bg-[oklch(0.96_0.03_250)] px-2 py-0.5 text-[oklch(0.52_0.15_250)]"
                                  title={chip}
                                >
                                  {chip}
                                </span>
                              ))
                            )}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                  <div
                    className="absolute left-0 flex items-center gap-3"
                    style={{ top: `${questions.length * mapMeta.nodeHeight + 8}px` }}
                  >
                    <div className="flex w-11 justify-center">
                      <span className="h-3.5 w-3.5 rounded-full border-[3px] border-gitter-canvas bg-gitter-ink" />
                    </div>
                    <span className="text-sm font-medium text-gitter-ink-soft">End of survey</span>
                  </div>
                </div>
                <svg
                  width="200"
                  height={(questions.length + 1) * mapMeta.nodeHeight}
                  className="pointer-events-none absolute right-0 top-0 overflow-visible"
                >
                  <defs>
                    <marker
                      id="gitter-arrow"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 z" fill="context-stroke" />
                    </marker>
                  </defs>
                  {mapMeta.edges.map((edge) => (
                    <path
                      key={edge.d}
                      d={edge.d}
                      fill="none"
                      stroke={edge.color}
                      strokeWidth="1.75"
                      strokeLinejoin="round"
                      opacity={edge.opacity}
                      markerEnd="url(#gitter-arrow)"
                    />
                  ))}
                </svg>
              </div>
            </div>

            <aside className="flex w-full flex-col gap-5 lg:sticky lg:top-0 lg:w-[320px]">
              <div className="rounded-[14px] border border-gitter-line bg-white p-5">
                <div className="text-[15px] font-semibold">Checks</div>
                {branchingIssues.length === 0 ? (
                  <div className="mt-3 rounded-lg bg-gitter-ok-soft px-3 py-2.5 text-sm leading-6 text-gitter-ok">
                    No problems found. Every question can be reached and every rule points to an
                    existing destination.
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    {branchingIssues.map((issue) => (
                      <div
                        key={`${issue.code}-${issue.message}`}
                        className={`rounded-[10px] p-3 text-[13.5px] leading-5 ${
                          issue.severity === "error"
                            ? "bg-gitter-danger-soft text-gitter-danger"
                            : "bg-gitter-warn-soft text-gitter-warn"
                        }`}
                      >
                        <div>{issue.message}</div>
                        <div className="mt-2 flex flex-wrap gap-3">
                          {issue.questionId ? (
                            <button
                              type="button"
                              onClick={() => openLogic(issue.questionId as string)}
                              className="text-[13px] font-semibold text-gitter-blue-hover"
                            >
                              Open logic for {issue.questionId}
                            </button>
                          ) : null}
                          {issue.code === "UNKNOWN_DESTINATION_QUESTION" &&
                          issue.questionId &&
                          issue.ruleId ? (
                            <button
                              type="button"
                              onClick={() => {
                                setBranching((prev) =>
                                  prev.map((item) =>
                                    item.questionId === issue.questionId
                                      ? {
                                          ...item,
                                          rules: item.rules.map((rule) =>
                                            rule.id === issue.ruleId
                                              ? { ...rule, destination: { kind: "next" } }
                                              : rule,
                                          ),
                                        }
                                      : item,
                                  ),
                                );
                                setMessage("Rule now goes to the next question.");
                              }}
                              className="text-[13px] font-semibold text-gitter-blue-hover"
                            >
                              Send to next question
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-[14px] border border-gitter-line bg-white p-5">
                <div className="flex items-center justify-between">
                  <div className="text-[15px] font-semibold">Trace a path</div>
                  <button
                    type="button"
                    onClick={() => setTrace({})}
                    className="text-[13px] text-gitter-muted"
                  >
                    Clear
                  </button>
                </div>
                <p className="mt-2 text-[13px] leading-5 text-gitter-muted">
                  Pick answers to see which questions a respondent would get. Others are dimmed.
                </p>
                <div className="mt-3 flex flex-col gap-3">
                  {traceSources.length === 0 ? (
                    <p className="m-0 text-[13px] text-gitter-muted">
                      Add branching rules that reference answers to enable path tracing.
                    </p>
                  ) : (
                    traceSources.map((question) => {
                      const options = valueOptionsFor(question);
                      const isNumeric =
                        question.type === "numeric" ||
                        question.type === "short_text" ||
                        question.type === "long_text";
                      const qIndex = questionIndexById.get(question.id) ?? 0;
                      return (
                        <label
                          key={question.id}
                          className="flex flex-col gap-1 text-[12.5px] text-gitter-muted-2"
                          title={question.id}
                        >
                          <span>
                            <b className="font-mono text-gitter-blue">
                              {mapQuestionLabel(qIndex)}
                            </b>{" "}
                            {shortText(question.prompt, 48)}
                          </span>
                          {isNumeric && question.type === "numeric" ? (
                            <input
                              type="number"
                              value={trace[question.id] ?? ""}
                              onChange={(event) =>
                                setTrace((prev) => ({
                                  ...prev,
                                  [question.id]: event.target.value,
                                }))
                              }
                              className="h-9 rounded-[9px] border border-gitter-line-strong px-2.5 text-[13.5px]"
                            />
                          ) : (
                            <select
                              value={trace[question.id] ?? ""}
                              onChange={(event) =>
                                setTrace((prev) => ({
                                  ...prev,
                                  [question.id]: event.target.value,
                                }))
                              }
                              className="h-9 rounded-[9px] border border-gitter-line-strong bg-white px-2 text-[13.5px]"
                            >
                              <option value="">No answer</option>
                              {options.map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </select>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </aside>
          </div>
        </div>
      ) : null}

      {tab === "set" ? (
        <div className="flex-1 overflow-auto bg-gitter-canvas px-8 py-12 pb-24">
          <div className="mx-auto flex max-w-[720px] flex-col gap-8">
            <div>
              <h2 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">Survey settings</h2>
              <p className="mt-1.5 text-[14.5px] text-gitter-muted">
                Put participant-facing information in the matching block. The GDPR notice
                starts with the default text and can be edited for this survey.
              </p>
            </div>

            <div>
              <div className="text-[15px] font-semibold">Presentation</div>
              <p className="mt-1.5 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                Participants take the survey one section at a time. The progress bar stays
                at the top and shows the current section plus how many questions it has.
              </p>
            </div>

            <div className="flex flex-col gap-4 rounded-[14px] border border-gitter-line bg-white p-6">
              <div>
                <div className="text-[15px] font-semibold">Branding</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Institution logos and a single accent color for participants. Gitter stays
                  as a small “Powered by” mark.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <div className="text-[13px] font-medium text-gitter-muted-2">
                  Logos ({settings.branding.logos.length}/4)
                </div>
                {settings.branding.logos.length > 0 ? (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {settings.branding.logos.map((logo, index) => (
                      <li
                        key={logo.fileId}
                        className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[#e8edf4] bg-[#f8fafc] px-3 py-2.5"
                      >
                        <img
                          src={`/api/surveys/${initialSurvey.id}/branding/logo/${logo.fileId}`}
                          alt=""
                          className="h-9 w-auto max-w-[96px] object-contain"
                        />
                        <input
                          type="text"
                          value={logo.alt ?? ""}
                          placeholder="Alt text (e.g. University name)"
                          onChange={(event) =>
                            setSettings((prev) => ({
                              ...prev,
                              branding: {
                                ...prev.branding,
                                logos: prev.branding.logos.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? {
                                        ...item,
                                        alt: event.target.value || undefined,
                                      }
                                    : item,
                                ),
                              },
                            }))
                          }
                          className="min-w-[160px] flex-1 rounded-lg border border-gitter-line-strong bg-white px-2.5 py-1.5 text-[13px] outline-none focus:border-gitter-blue"
                        />
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() =>
                              setSettings((prev) => {
                                const logos = [...prev.branding.logos];
                                const swap = logos[index - 1]!;
                                logos[index - 1] = logos[index]!;
                                logos[index] = swap;
                                return {
                                  ...prev,
                                  branding: { ...prev.branding, logos },
                                };
                              })
                            }
                            className="h-8 rounded-lg px-2 text-[12.5px] text-gitter-muted hover:bg-white disabled:opacity-40"
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            disabled={index >= settings.branding.logos.length - 1}
                            onClick={() =>
                              setSettings((prev) => {
                                const logos = [...prev.branding.logos];
                                const swap = logos[index + 1]!;
                                logos[index + 1] = logos[index]!;
                                logos[index] = swap;
                                return {
                                  ...prev,
                                  branding: { ...prev.branding, logos },
                                };
                              })
                            }
                            className="h-8 rounded-lg px-2 text-[12.5px] text-gitter-muted hover:bg-white disabled:opacity-40"
                          >
                            Down
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSettings((prev) => ({
                                ...prev,
                                branding: {
                                  ...prev.branding,
                                  logos: prev.branding.logos.filter(
                                    (_, itemIndex) => itemIndex !== index,
                                  ),
                                },
                              }))
                            }
                            className="h-8 rounded-lg px-2 text-[12.5px] text-[#b4281f] hover:bg-white"
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 text-[13.5px] text-gitter-muted">
                    No logos yet. Add partner university marks for joint studies.
                  </p>
                )}
                {settings.branding.logos.length < 4 ? (
                  <label className="inline-flex h-10 w-fit cursor-pointer items-center rounded-[10px] border border-dashed border-[#9fb4e8] bg-gitter-blue-soft/40 px-3.5 text-[13.5px] font-medium text-gitter-blue-hover hover:bg-gitter-blue-soft">
                    + Upload logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/gif,image/webp"
                      className="sr-only"
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (!file) return;
                        const body = new FormData();
                        body.append("file", file);
                        try {
                          const response = await fetch(
                            `/api/surveys/${initialSurvey.id}/branding/logo`,
                            { method: "POST", body },
                          );
                          const payload = (await response.json()) as {
                            ok?: boolean;
                            message?: string;
                            logo?: {
                              fileId: string;
                              originalName: string;
                              mimeType: string;
                            };
                          };
                          if (!response.ok || !payload.ok || !payload.logo) {
                            setMessage(payload.message || "Logo upload failed.");
                            return;
                          }
                          setSettings((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              logos: [...prev.branding.logos, payload.logo!].slice(0, 4),
                            },
                          }));
                          setMessage("Logo uploaded. Save the survey to publish branding.");
                        } catch {
                          setMessage("Logo upload failed.");
                        }
                      }}
                    />
                  </label>
                ) : null}
              </div>

              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Accent color
                <span className="flex items-center gap-3">
                  <input
                    type="color"
                    value={settings.branding.accentColor}
                    onChange={(event) =>
                      setSettings((prev) => ({
                        ...prev,
                        branding: {
                          ...prev.branding,
                          accentColor: event.target.value,
                        },
                      }))
                    }
                    className="h-10 w-14 cursor-pointer rounded-lg border border-gitter-line-strong bg-white p-1"
                    aria-label="Accent color"
                  />
                  <input
                    type="text"
                    value={settings.branding.accentColor}
                    onChange={(event) =>
                      setSettings((prev) => ({
                        ...prev,
                        branding: {
                          ...prev.branding,
                          accentColor: event.target.value,
                        },
                      }))
                    }
                    className="h-10 w-[120px] rounded-[10px] border border-gitter-line-strong px-3 font-mono text-sm outline-none focus:border-gitter-blue"
                  />
                </span>
              </label>

              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Conducted by
                <input
                  type="text"
                  value={settings.branding.conductedBy}
                  onChange={(event) =>
                    setSettings((prev) => ({
                      ...prev,
                      branding: {
                        ...prev.branding,
                        conductedBy: event.target.value,
                      },
                    }))
                  }
                  placeholder="e.g. A joint study by University of Bern and FHNW"
                  maxLength={240}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm outline-none focus:border-gitter-blue"
                />
              </label>
            </div>

            <div className="flex flex-col gap-[18px] rounded-[14px] border border-gitter-line bg-white p-6">
              <div>
                <div className="text-[15px] font-semibold">Welcome and consent</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Shown on the welcome page above the Start survey button.
                </p>
              </div>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Approximate time required
                <span className="font-normal text-[13px] leading-5 text-gitter-muted">
                  Shown as its own line on the welcome page. Leave blank to hide it.
                </span>
                <input
                  type="text"
                  value={settings.estimatedDuration}
                  onChange={(event) =>
                    setSettings((prev) => ({
                      ...prev,
                      estimatedDuration: event.target.value,
                    }))
                  }
                  placeholder="e.g. Approximately 15 minutes"
                  maxLength={120}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm outline-none focus:border-gitter-blue"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Consent text
                <textarea
                  value={settings.consent}
                  onChange={(event) =>
                    setSettings((prev) => ({ ...prev, consent: event.target.value }))
                  }
                  rows={4}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm leading-6 outline-none focus:border-gitter-blue"
                />
              </label>
            </div>

            <div className="flex flex-col gap-[18px] rounded-[14px] border border-gitter-line bg-white p-6">
              <div>
                <div className="text-[15px] font-semibold">Data protection</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Participants see this notice under How your data is handled. Keep retention
                  and access wording accurate if you edit it. Study-specific notes can be
                  added below.
                </p>
              </div>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                GDPR notice
                <span className="font-normal text-[13px] leading-5 text-gitter-muted">
                  Default text is filled in. Edit it for this survey, or restore the default.
                </span>
                <textarea
                  value={settings.gdprNotice}
                  onChange={(event) =>
                    setSettings((prev) => ({ ...prev, gdprNotice: event.target.value }))
                  }
                  rows={8}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm leading-6 outline-none focus:border-gitter-blue"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({ ...prev, gdprNotice: DEFAULT_GDPR_NOTICE }))
                }
                className="self-start rounded-[10px] border border-[#dbe1ea] bg-white px-4 py-2 text-sm hover:bg-[#f1f5f9]"
              >
                Restore default
              </button>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Additional privacy notes
                <span className="font-normal text-[13px] leading-5 text-gitter-muted">
                  Optional study-specific details. Leave the saved text as it is unless the
                  study needs extra information.
                </span>
                <textarea
                  value={settings.privacy}
                  onChange={(event) =>
                    setSettings((prev) => ({ ...prev, privacy: event.target.value }))
                  }
                  rows={3}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm leading-6 outline-none focus:border-gitter-blue"
                />
              </label>
            </div>

            <div className="flex flex-col gap-[18px] rounded-[14px] border border-gitter-line bg-white p-6">
              <div>
                <div className="text-[15px] font-semibold">Contact persons</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Names and email addresses shown on the welcome page if participants need to
                  reach the research team.
                </p>
              </div>
              {settings.contacts.length === 0 ? (
                <p className="m-0 rounded-[10px] border border-[#f3d7a1] bg-[#fff8eb] px-3 py-2.5 text-[13.5px] leading-5 text-[#8a5a00]">
                  Add at least one contact person so participants know who to approach.
                </p>
              ) : null}
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {settings.contacts.map((contact, index) => {
                  const nameIssue = contactSaveAttempted
                    ? surveyContactIssues(settings.contacts).find(
                        (issue) => issue.index === index && issue.field === "name",
                      )
                    : undefined;
                  const emailIssue = contactSaveAttempted
                    ? surveyContactIssues(settings.contacts).find(
                        (issue) => issue.index === index && issue.field === "email",
                      )
                    : undefined;
                  return (
                  <li
                    key={`contact-${index}`}
                    className="flex flex-col gap-3 rounded-[12px] border border-[#e8edf4] bg-[#f8fafc] p-3 sm:flex-row sm:items-start"
                  >
                    <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] font-medium">
                      Name
                      <input
                        type="text"
                        value={contact.name}
                        onChange={(event) =>
                          setSettings((prev) => ({
                            ...prev,
                            contacts: prev.contacts.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, name: event.target.value }
                                : item,
                            ),
                          }))
                        }
                        className={`rounded-[10px] border bg-white px-3 py-2 text-sm outline-none focus:border-gitter-blue ${
                          nameIssue ? "border-[#c0352b]" : "border-gitter-line-strong"
                        }`}
                      />
                      {nameIssue ? (
                        <span className="font-normal text-[12.5px] text-[#c0352b]">
                          {nameIssue.message}
                        </span>
                      ) : null}
                    </label>
                    <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] font-medium">
                      Email
                      <input
                        type="email"
                        value={contact.email}
                        onChange={(event) =>
                          setSettings((prev) => ({
                            ...prev,
                            contacts: prev.contacts.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, email: event.target.value }
                                : item,
                            ),
                          }))
                        }
                        className={`rounded-[10px] border bg-white px-3 py-2 text-sm outline-none focus:border-gitter-blue ${
                          emailIssue ? "border-[#c0352b]" : "border-gitter-line-strong"
                        }`}
                      />
                      {emailIssue ? (
                        <span className="font-normal text-[12.5px] text-[#c0352b]">
                          {emailIssue.message}
                        </span>
                      ) : null}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          contacts: prev.contacts.filter((_, itemIndex) => itemIndex !== index),
                        }))
                      }
                      className="h-10 shrink-0 rounded-[10px] px-3 text-[13px] text-[#b4281f] hover:bg-white sm:mt-6"
                    >
                      Remove
                    </button>
                  </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center gap-3">
                {settings.contacts.length < SURVEY_CONTACTS_MAX ? (
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        contacts: [...prev.contacts, { name: "", email: "" }],
                      }))
                    }
                    className="inline-flex h-10 w-fit items-center rounded-[10px] border border-dashed border-[#9fb4e8] bg-gitter-blue-soft/40 px-3.5 text-[13.5px] font-medium text-gitter-blue-hover hover:bg-gitter-blue-soft"
                  >
                    + Add contact person
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void saveSurvey()}
                  disabled={saving}
                  className="inline-flex h-10 items-center rounded-[10px] bg-gitter-blue px-4 text-[13.5px] font-medium text-white hover:bg-gitter-blue-hover disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save contacts"}
                </button>
                <span className="text-[13px] text-gitter-muted">
                  Save to keep these names and emails on the welcome page.
                </span>
              </div>
            </div>

            <div className="rounded-[14px] border border-gitter-line bg-white px-6 py-2">
              <div className="border-b border-[#eef1f6] py-4">
                <div className="text-[15px] font-semibold">Participant experience</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Progress, anonymity, and spam protection for this survey.
                </p>
              </div>
              {(
                [
                  {
                    key: "anonymous" as const,
                    title: "Anonymous responses",
                    desc: "Do not store IP addresses with answers. Optional follow-up details can still identify someone.",
                  },
                  {
                    key: "showProgress" as const,
                    title: "Show progress",
                    desc: "Display a progress bar to participants.",
                  },
                  {
                    key: "spamProtection" as const,
                    title: "Spam protection",
                    desc: "Hidden honeypot field and per-device rate limiting. No CAPTCHA.",
                  },
                  {
                    key: "progressiveWithinSection" as const,
                    title: "Progressive reveal in sections",
                    desc: "In all/section modes, show the next question only after the previous one is answered. Override per section in the editor.",
                  },
                ] as const
              ).map((toggle, index) => (
                <label
                  key={toggle.key}
                  className={`flex cursor-pointer items-center justify-between gap-4 py-4 ${
                    index === 0 ? "" : "border-t border-[#eef1f6]"
                  }`}
                >
                  <div>
                    <div className="text-[14.5px] font-medium">{toggle.title}</div>
                    <div className="mt-1 text-[13.5px] leading-5 text-gitter-muted">
                      {toggle.desc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings[toggle.key]}
                    onChange={(event) =>
                      setSettings((prev) => ({ ...prev, [toggle.key]: event.target.checked }))
                    }
                    className="h-5 w-5 shrink-0 accent-gitter-blue"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {tab === "pub" ? (
        <div className="flex-1 overflow-auto bg-gitter-canvas px-8 py-12 pb-24">
          <div className="mx-auto flex max-w-[720px] flex-col gap-7">
            <div>
              <h2 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">Publish</h2>
              <p className="mt-1.5 text-[14.5px] text-gitter-muted">
                Control who can respond and when.
              </p>
            </div>

            <div
              className={`flex flex-wrap items-center justify-between gap-4 rounded-[14px] px-6 py-[22px] ${publishBannerClass}`}
            >
              <div>
                <div className={`text-[17px] font-semibold ${publishTextClass}`}>
                  {publishHeadline}
                </div>
                <div className={`mt-1 text-sm leading-5 ${publishTextClass}`}>{publishSub}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {status === "draft" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("pilot")) return;
                        void saveSurvey({ status: "pilot" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-blue px-5 text-[14.5px] font-medium text-white hover:bg-gitter-blue-hover"
                    >
                      Start pilot
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("open")) return;
                        void saveSurvey({ status: "open" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-ink px-5 text-[14.5px] font-medium text-white"
                    >
                      Publish live
                    </button>
                  </>
                ) : null}
                {status === "pilot" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("open")) return;
                        void saveSurvey({ status: "open" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-ink px-5 text-[14.5px] font-medium text-white"
                    >
                      Promote to published
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void saveSurvey({ status: "closed" });
                      }}
                      className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-5 text-[14.5px] font-medium text-gitter-ink-soft hover:bg-[#f1f5f9]"
                    >
                      End pilot
                    </button>
                  </>
                ) : null}
                {status === "open" ? (
                  <button
                    type="button"
                    onClick={() => {
                      void saveSurvey({ status: "closed" });
                    }}
                    className="h-[42px] rounded-[10px] bg-gitter-ink px-5 text-[14.5px] font-medium text-white"
                  >
                    Close survey
                  </button>
                ) : null}
                {status === "closed" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("pilot")) return;
                        void saveSurvey({ status: "pilot" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-blue px-5 text-[14.5px] font-medium text-white hover:bg-gitter-blue-hover"
                    >
                      Restart as pilot
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("open")) return;
                        void saveSurvey({ status: "open" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-ink px-5 text-[14.5px] font-medium text-white"
                    >
                      Reopen live
                    </button>
                  </>
                ) : null}
              </div>
            </div>

            <div className="rounded-[14px] border border-gitter-line bg-white p-6">
              <div className="text-[15px] font-semibold">Link name</div>
              <p className="mt-1.5 text-[13px] text-gitter-muted">
                One short path is used for invite links, staff tests, and the live public link.
              </p>
              <div className="mt-4">
                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-normal text-gitter-muted">
                      /s/
                    </span>
                    <input
                      value={publicSlug}
                      onChange={(event) => setPublicSlug(event.target.value)}
                      placeholder={suggestedSlug}
                      spellCheck={false}
                      autoCapitalize="none"
                      className={`h-[42px] min-w-[200px] flex-1 rounded-[10px] border px-3 font-mono text-[13.5px] font-normal outline-none focus:border-gitter-blue ${
                        slugProblem ? "border-gitter-danger" : "border-gitter-line-strong"
                      }`}
                    />
                    {normalizedSlugInput !== suggestedSlug ? (
                      <button
                        type="button"
                        onClick={() => setPublicSlug(suggestedSlug)}
                        className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-3.5 text-sm font-normal hover:bg-[#f1f5f9]"
                      >
                        Use “{suggestedSlug}”
                      </button>
                    ) : null}
                  </div>
                </label>
                {slugProblem ? (
                  <p className="mb-0 mt-2 text-[13px] text-gitter-danger">{slugProblem}</p>
                ) : slugDirty ? (
                  <p className="mb-0 mt-2 text-[13px] text-gitter-warn">
                    Not saved yet. Save the survey to switch to{" "}
                    <span className="font-mono">
                      /s/{normalizedSlugInput || initialSurvey.id}
                    </span>
                    .
                  </p>
                ) : (
                  <p className="mb-0 mt-2 text-[13px] text-gitter-muted">
                    Short and readable, lowercase letters, numbers and hyphens. Links you have
                    already shared keep working and redirect here.
                  </p>
                )}
                {olderLinks.length > 0 ? (
                  <div className="mt-3 text-[12.5px] text-gitter-muted">
                    Older links that still work:{" "}
                    {olderLinks.map((ref, index) => (
                      <span key={ref}>
                        {index > 0 ? ", " : ""}
                        <span className="font-mono">/s/{ref}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <SurveyCollaboratorsPanel surveyId={initialSurvey.id} />

            <div className="rounded-[14px] border border-gitter-line bg-white p-6">
              <div className="text-[15px] font-semibold">Pilot</div>
              <p className="mt-1.5 text-[13.5px] leading-5 text-gitter-muted">
                Invite-only. Testers use their personal links. Admin and collaborators test on
                the real survey page with saved progress.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <div className="flex h-[42px] min-w-[220px] flex-1 items-center rounded-[10px] border border-[#e2e8f0] bg-gitter-canvas px-3 font-mono text-[13.5px] text-gitter-ink-soft">
                  {staffTestPath}
                </div>
                <Link
                  href={staffTestPath}
                  className="inline-flex h-[42px] items-center rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
                >
                  Open staff test
                </Link>
              </div>
              <div className="mt-5">
                <SurveyPilotInvitesPanel
                  surveyId={initialSurvey.id}
                  surveyStatus={status}
                />
              </div>
            </div>

            <div className="rounded-[14px] border border-gitter-line bg-white p-6">
              <div className="text-[15px] font-semibold">Live survey</div>
              <p className="mt-1.5 text-[13.5px] leading-5 text-gitter-muted">
                After publish, this public link can be shared widely. Dates and password apply
                to the live study only.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <div className="flex h-[42px] min-w-[220px] flex-1 items-center rounded-[10px] border border-[#e2e8f0] bg-gitter-canvas px-3 font-mono text-[13.5px] text-gitter-ink-soft">
                  {publicPath}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      `${window.location.origin}${publicPath}`,
                    );
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  disabled={status !== "open"}
                  className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-sm hover:bg-[#f1f5f9] disabled:opacity-40"
                >
                  {copied ? "Copied" : "Copy link"}
                </button>
                {status === "open" ? (
                  <Link
                    href={publicPath}
                    className="inline-flex h-[42px] items-center rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
                  >
                    Open as participant
                  </Link>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href={staffTestPath}
                  className="inline-flex h-[42px] items-center rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
                >
                  Open staff test
                </Link>
              </div>
              <p className="mt-3 text-[13px] text-gitter-muted">
                {status === "open"
                  ? "Anyone with the link can respond while published. The same browser is asked not to submit twice."
                  : "The public link stays closed until the survey is published."}
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
                  Opens
                  <input
                    type="date"
                    value={settings.openDate}
                    onChange={(event) =>
                      setSettings((prev) => ({ ...prev, openDate: event.target.value }))
                    }
                    className="h-[42px] rounded-[10px] border border-gitter-line-strong px-3 text-[14.5px]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
                  Closes
                  <input
                    type="date"
                    value={settings.closeDate}
                    onChange={(event) =>
                      setSettings((prev) => ({ ...prev, closeDate: event.target.value }))
                    }
                    className="h-[42px] rounded-[10px] border border-gitter-line-strong px-3 text-[14.5px]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium sm:col-span-2">
                  Password <span className="font-normal text-[#94a3b8]">(optional)</span>
                  <input
                    type="text"
                    placeholder="No password"
                    value={settings.accessPassword}
                    onChange={(event) =>
                      setSettings((prev) => ({ ...prev, accessPassword: event.target.value }))
                    }
                    className="h-[42px] rounded-[10px] border border-gitter-line-strong px-3 text-[14.5px]"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {logicQuestionId ? (
        <LogicDrawer
          questionId={logicQuestionId}
          questions={questions}
          sections={sections}
          rules={logicDraft}
          defaultDestination={logicDefaultDestination}
          onChange={setLogicDraft}
          onDefaultDestinationChange={setLogicDefaultDestination}
          onClose={() => setLogicQuestionId(null)}
          onSave={saveLogic}
          readOnly={structureLocked}
        />
      ) : null}
    </div>
  );
}
