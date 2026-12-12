"use client";

import type { QuestionType } from "@/lib/survey/branching";
import type { SurveyQuestion, SurveySection } from "@/lib/survey/catalog";
import { convertQuestionType } from "@/lib/survey/survey-draft";
import {
  QUESTION_TYPES,
  linesToList,
  listToLines,
  normalizeLines,
  typeLabel,
} from "./builder-model";

export function QuestionCard({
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
