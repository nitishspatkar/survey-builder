"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { AnswerValue } from "@/lib/survey/branching";
import type { SurveyQuestion } from "@/lib/survey/catalog";
import {
  UPLOAD_MAX_FILES_PER_QUESTION,
  isFileUploadAnswer,
  type UploadedFileRef,
} from "@/lib/survey/uploads/constants";
import { toggleMultipleChoiceOption } from "@/lib/survey/exclusive-choice";
import {
  isToggleSingleChoice,
  resolveToggleOptions,
} from "@/lib/survey/toggle-choice";

function matrixGridStyle(columnCount: number, wide: boolean): CSSProperties {
  const cols = Math.max(columnCount, 1);
  return {
    display: "grid",
    gridTemplateColumns: wide
      ? `minmax(7.5rem, 1.35fr) repeat(${cols}, minmax(0, 1fr))`
      : `repeat(${cols}, minmax(0, 1fr))`,
  };
}

function MatrixQuestionField({
  question,
  value,
  onChange,
}: {
  question: Extract<SurveyQuestion, { type: "matrix" }>;
  value: AnswerValue;
  onChange: (value: AnswerValue) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  const matrixValue =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, string | string[]>)
      : {};
  const multiple = question.selectionMode === "multiple";
  const firstColumn = question.columns[0] ?? "";
  const lastColumn = question.columns[question.columns.length - 1] ?? "";
  const gridStyle = matrixGridStyle(question.columns.length, wide);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) {
      return;
    }
    const update = () => setWide(node.clientWidth >= 500);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={rootRef}
      className="min-w-0 overflow-hidden rounded-xl border-[1.5px] border-[#e2e8f0] bg-white"
    >
      {wide ? (
        <div className="border-b border-gitter-line-soft" style={gridStyle}>
          <div />
          {question.columns.map((column) => (
            <div
              key={column}
              className="px-1 py-3 text-center text-[12px] font-medium leading-tight break-words text-gitter-muted"
            >
              {column}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex justify-between gap-3 border-b border-gitter-line-soft px-3 py-3 text-[12px] leading-snug text-gitter-muted">
          <span className="min-w-0 max-w-[46%] break-words">{firstColumn}</span>
          <span className="min-w-0 max-w-[46%] break-words text-right">{lastColumn}</span>
        </div>
      )}
      {question.rows.map((row, rowIndex) => {
        const selectedColumns = multiple
          ? Array.isArray(matrixValue[row])
            ? (matrixValue[row] as string[])
            : typeof matrixValue[row] === "string"
              ? [matrixValue[row] as string]
              : []
          : [];
        return (
          <div
            key={row}
            className={rowIndex % 2 === 0 ? "bg-white" : "bg-[#fbfcfe]"}
          >
            {wide ? null : (
              <div className="px-3 pt-3 text-[15px] font-medium leading-snug text-gitter-ink">
                {row}
              </div>
            )}
            <div className="items-center" style={gridStyle}>
              {wide ? (
                <div className="px-3 py-2.5 text-[15px] leading-snug text-gitter-ink">
                  {row}
                </div>
              ) : null}
              {question.columns.map((column) => {
                const selected = multiple
                  ? selectedColumns.includes(column)
                  : matrixValue[row] === column;
                return (
                  <label
                    key={column}
                    className="flex min-h-11 cursor-pointer items-center justify-center px-0.5 py-2"
                  >
                    <input
                      type={multiple ? "checkbox" : "radio"}
                      name={`${question.id}:${row}`}
                      checked={selected}
                      aria-label={`${row}: ${column}`}
                      onChange={() => {
                        if (!multiple) {
                          onChange({ ...matrixValue, [row]: column });
                          return;
                        }
                        const next = selected
                          ? selectedColumns.filter((item) => item !== column)
                          : [...selectedColumns, column];
                        onChange({ ...matrixValue, [row]: next });
                      }}
                      className="m-0 h-5 w-5 accent-gitter-blue"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function QuestionField({
  question,
  value,
  otherValue,
  onChange,
  onOtherChange,
  rankingConfirmed,
  onRankingConfirm,
  error,
  indexLabel,
  sectionTitle,
  showSectionChrome = false,
  surveyId,
  preview,
  staffTest = false,
  inviteToken,
}: {
  question: SurveyQuestion;
  value: AnswerValue;
  otherValue?: string;
  onChange: (value: AnswerValue) => void;
  onOtherChange?: (value: string) => void;
  rankingConfirmed?: boolean;
  onRankingConfirm?: () => void;
  error?: string;
  indexLabel: string;
  sectionTitle?: string;
  showSectionChrome?: boolean;
  surveyId: string;
  preview: boolean;
  staffTest?: boolean;
  inviteToken?: string;
}) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const hasBuiltinOther =
    (question.type === "single_choice" || question.type === "multiple_choice") &&
    question.options.some((option) => option === "Other");
  const offersOther =
    (question.type === "single_choice" || question.type === "multiple_choice") &&
    (Boolean(question.allowOther) || hasBuiltinOther);
  const choiceOptions =
    question.type === "single_choice" || question.type === "multiple_choice"
      ? question.allowOther && !hasBuiltinOther
        ? [...question.options, "Other"]
        : question.options
      : [];
  const otherSelected =
    offersOther &&
    (question.type === "single_choice"
      ? value === "Other"
      : Array.isArray(value) && value.includes("Other"));

  return (
    <fieldset
      id={`question-${question.id}`}
      data-question-id={question.id}
      className={`m-0 flex min-w-0 flex-col p-0 ${
        error
          ? "overflow-hidden rounded-[16px] border border-[#f0c6c2] bg-[#fff8f7]"
          : showSectionChrome
            ? "rounded-[16px] border border-[#d9e4f5] bg-[#f7f9fd]"
            : "border-0"
      }`}
    >
      <legend className="sr-only">
        {indexLabel}. {question.prompt}
        {question.required ? " (required)" : ""}
      </legend>
      {error ? (
        <div
          role="alert"
          className="border-b border-[#f0c6c2] bg-gitter-danger-soft px-4 py-2.5 text-[14px] font-medium text-gitter-danger sm:px-5"
        >
          {error}
        </div>
      ) : null}
      <div
        className={`flex min-w-0 flex-col gap-4 ${
          error
            ? "px-4 py-4 sm:px-5"
            : showSectionChrome
              ? "px-5 py-5 sm:px-6"
              : ""
        }`}
      >
      <div className="flex flex-col gap-2">
        {sectionTitle ? (
          <div className="inline-flex w-fit items-center rounded-md bg-[#e8effc] px-2.5 py-1 text-[12px] font-semibold uppercase tracking-[0.05em] text-gitter-blue">
            {sectionTitle}
          </div>
        ) : null}
        <div className="text-[22px] font-semibold tracking-[-0.015em] leading-snug text-gitter-ink">
          <span className="mr-2 font-medium text-[#94a3b8]">{indexLabel}</span>
          {question.prompt}
          {question.required ? (
            <span className="ml-1 text-[#c0352b]" title="Required">
              *
            </span>
          ) : null}
        </div>
        {question.description ? (
          <div className="text-[15px] leading-6 text-gitter-muted">{question.description}</div>
        ) : null}
      </div>

      {question.type === "single_choice" && isToggleSingleChoice(question) ? (
        (() => {
          const toggle = resolveToggleOptions(question.options)!;
          const selected =
            typeof value === "string" && (value === toggle.on || value === toggle.off)
              ? value
              : null;
          const switchedOn = selected === toggle.on;
          return (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onChange(toggle.off)}
                  className={`min-h-11 rounded-lg px-2 text-[15px] font-medium ${
                    selected === toggle.off
                      ? "text-gitter-ink"
                      : "text-gitter-muted hover:text-gitter-ink-soft"
                  }`}
                >
                  {toggle.off}
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={switchedOn}
                  aria-label={question.prompt}
                  onClick={() =>
                    onChange(
                      selected == null
                        ? toggle.on
                        : switchedOn
                          ? toggle.off
                          : toggle.on,
                    )
                  }
                  className={`relative h-10 w-[58px] shrink-0 rounded-full transition-colors ${
                    switchedOn ? "bg-gitter-blue" : "bg-[#cbd5e1]"
                  } ${selected == null ? "ring-2 ring-gitter-blue-ring" : ""}`}
                >
                  <span
                    aria-hidden
                    className={`absolute top-1 left-1 h-8 w-8 rounded-full bg-white shadow transition-transform ${
                      switchedOn ? "translate-x-[22px]" : "translate-x-0"
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onChange(toggle.on)}
                  className={`min-h-11 rounded-lg px-2 text-[15px] font-medium ${
                    selected === toggle.on
                      ? "text-gitter-blue-hover"
                      : "text-gitter-muted hover:text-gitter-ink-soft"
                  }`}
                >
                  {toggle.on}
                </button>
              </div>
              {selected == null ? (
                <p className="m-0 text-[13.5px] text-gitter-muted">
                  Switch on for “{toggle.on}”, or choose “{toggle.off}”.
                </p>
              ) : null}
            </div>
          );
        })()
      ) : null}

      {question.type === "single_choice" && !isToggleSingleChoice(question) ? (
        <div className="flex flex-col gap-2.5">
          {choiceOptions.map((option) => {
            const on = value === option;
            return (
              <label
                key={option}
                className={`flex min-h-14 cursor-pointer items-center gap-3.5 rounded-xl border-[1.5px] px-4 py-3 text-base leading-snug ${
                  on
                    ? "border-gitter-blue bg-gitter-blue-soft"
                    : "border-[#dbe1ea] bg-white"
                }`}
              >
                <input
                  type="radio"
                  name={question.id}
                  checked={on}
                  onChange={() => onChange(option)}
                  className="m-0 h-5 w-5 shrink-0 accent-gitter-blue"
                />
                <span className="min-w-0 flex-1">{option}</span>
              </label>
            );
          })}
          {otherSelected ? (
            <input
              type="text"
              value={otherValue ?? ""}
              onChange={(event) => onOtherChange?.(event.target.value)}
              placeholder="Please specify"
              aria-label="Other, please specify"
              className="h-[52px] rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-base outline-none focus:border-gitter-blue focus:outline focus:outline-[3px] focus:outline-gitter-blue-ring"
            />
          ) : null}
        </div>
      ) : null}

      {question.type === "multiple_choice" ? (
        <div className="flex flex-col gap-2.5">
          {choiceOptions.map((option) => {
            const selected = Array.isArray(value) ? value.includes(option) : false;
            return (
              <label
                key={option}
                className={`flex min-h-14 cursor-pointer items-center gap-3.5 rounded-xl border-[1.5px] px-4 py-3 text-base leading-snug ${
                  selected
                    ? "border-gitter-blue bg-gitter-blue-soft"
                    : "border-[#dbe1ea] bg-white"
                }`}
              >
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(event) => {
                    const current = Array.isArray(value) ? value : [];
                    onChange(
                      toggleMultipleChoiceOption(
                        current,
                        option,
                        event.target.checked,
                        choiceOptions,
                      ),
                    );
                  }}
                  className="m-0 h-5 w-5 shrink-0 accent-gitter-blue"
                />
                <span className="min-w-0 flex-1">{option}</span>
              </label>
            );
          })}
          {otherSelected ? (
            <input
              type="text"
              value={otherValue ?? ""}
              onChange={(event) => onOtherChange?.(event.target.value)}
              placeholder="Please specify"
              aria-label="Other, please specify"
              className="h-[52px] rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-base outline-none focus:border-gitter-blue focus:outline focus:outline-[3px] focus:outline-gitter-blue-ring"
            />
          ) : null}
        </div>
      ) : null}

      {question.type === "likert" ? (
        <div>
          <div className="flex flex-nowrap gap-2">
            {Array.from(
              { length: question.scaleMax - question.scaleMin + 1 },
              (_, index) => question.scaleMin + index,
            ).map((point) => {
              const on = Number(value) === point;
              return (
                <label
                  key={point}
                  className={`flex min-h-16 flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-[1.5px] text-[17px] font-medium ${
                    on
                      ? "border-gitter-blue bg-gitter-blue-soft"
                      : "border-[#dbe1ea] bg-white"
                  }`}
                >
                  <input
                    type="radio"
                    name={question.id}
                    checked={on}
                    onChange={() => onChange(point)}
                    className="m-0 h-[18px] w-[18px] accent-gitter-blue"
                  />
                  {point}
                </label>
              );
            })}
          </div>
          <div className="mt-2.5 flex justify-between gap-3 text-[13.5px] text-gitter-muted">
            <span>{question.minLabel ?? ""}</span>
            <span className="text-right">{question.maxLabel ?? ""}</span>
          </div>
        </div>
      ) : null}

      {question.type === "numeric" ? (
        <div className="flex flex-col gap-2">
          <input
            type="number"
            value={typeof value === "number" || typeof value === "string" ? value : ""}
            onChange={(event) => onChange(event.target.value)}
            className="h-14 w-[200px] max-w-full rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-[17px] outline-none focus:border-gitter-blue focus:outline focus:outline-[3px] focus:outline-gitter-blue-ring"
          />
          {question.min !== undefined || question.max !== undefined ? (
            <div className="text-[13.5px] text-gitter-muted">
              {question.min !== undefined && question.max !== undefined
                ? `Between ${question.min} and ${question.max}`
                : question.min !== undefined
                  ? `At least ${question.min}`
                  : `At most ${question.max}`}
            </div>
          ) : null}
        </div>
      ) : null}

      {question.type === "short_text" ? (
        <input
          type={question.textFormat === "email" ? "email" : "text"}
          inputMode={question.textFormat === "email" ? "email" : undefined}
          autoComplete={question.textFormat === "email" ? "email" : undefined}
          placeholder={question.textFormat === "email" ? "name@example.org" : undefined}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
          className="h-14 rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-[17px] outline-none focus:border-gitter-blue focus:outline focus:outline-[3px] focus:outline-gitter-blue-ring"
        />
      ) : null}

      {question.type === "long_text" ? (
        <textarea
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
          rows={5}
          className="rounded-xl border-[1.5px] border-[#cbd5e1] px-4 py-3.5 text-[17px] leading-6 outline-none focus:border-gitter-blue focus:outline focus:outline-[3px] focus:outline-gitter-blue-ring"
        />
      ) : null}

      {question.type === "ranking" ? (
        <div className="flex flex-col gap-2.5">
          {(Array.isArray(value) && value.length > 0 ? value : question.options).map(
            (option, index, ranking) => (
              <div
                key={option}
                className="flex min-h-14 items-center gap-3.5 rounded-xl border-[1.5px] border-[#dbe1ea] bg-white py-2 pl-4 pr-2 text-base"
              >
                <span className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-gitter-blue-soft text-[13px] font-semibold text-gitter-blue-hover">
                  {index + 1}
                </span>
                <span className="flex-1">{option}</span>
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => {
                    const next = [...ranking];
                    [next[index - 1], next[index]] = [next[index], next[index - 1]];
                    onChange(next);
                  }}
                  className="h-11 w-11 rounded-[10px] text-lg text-gitter-muted-2 hover:bg-[#eef2f7] disabled:opacity-40"
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={index === ranking.length - 1}
                  onClick={() => {
                    const next = [...ranking];
                    [next[index + 1], next[index]] = [next[index], next[index + 1]];
                    onChange(next);
                  }}
                  className="h-11 w-11 rounded-[10px] text-lg text-gitter-muted-2 hover:bg-[#eef2f7] disabled:opacity-40"
                >
                  ↓
                </button>
              </div>
            ),
          )}
          {!rankingConfirmed ? (
            <button
              type="button"
              onClick={onRankingConfirm}
              className="mt-1 h-11 self-start rounded-xl border border-[#cddcff] bg-gitter-blue-soft px-4 text-sm font-medium text-gitter-blue-hover"
            >
              Keep this order
            </button>
          ) : (
            <div className="text-[13.5px] text-gitter-ok">Order confirmed</div>
          )}
        </div>
      ) : null}

      {question.type === "file_upload" ? (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[13.5px] leading-5 text-gitter-muted">
            PNG, JPEG, GIF, WebP, or PDF · max{" "}
            {Math.min(question.maxFiles || UPLOAD_MAX_FILES_PER_QUESTION, UPLOAD_MAX_FILES_PER_QUESTION)}{" "}
            file(s) · 5 MB each
          </p>
          {isFileUploadAnswer(value) && value.files.length > 0 ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {value.files.map((file) => (
                <li
                  key={file.fileId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#dbe1ea] bg-white px-4 py-3 text-[14.5px]"
                >
                  <span className="min-w-0 truncate">
                    {file.originalName}{" "}
                    <span className="text-gitter-muted">
                      ({Math.max(1, Math.round(file.sizeBytes / 1024))} KB)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = value.files.filter((item) => item.fileId !== file.fileId);
                      onChange(next.length > 0 ? { files: next } : null);
                    }}
                    className="shrink-0 text-sm text-gitter-danger hover:underline"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {(!isFileUploadAnswer(value) ||
            value.files.length <
              Math.min(
                question.maxFiles || UPLOAD_MAX_FILES_PER_QUESTION,
                UPLOAD_MAX_FILES_PER_QUESTION,
              )) && (
            <label className="inline-flex h-12 cursor-pointer items-center justify-center rounded-xl border border-dashed border-[#94a3b8] bg-[#f8fafc] px-4 text-[14.5px] font-medium text-gitter-blue-hover hover:bg-[#eef2f7]">
              {uploading ? "Uploading…" : "Choose file"}
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,image/png,image/jpeg,image/gif,image/webp,application/pdf"
                disabled={uploading}
                className="sr-only"
                onChange={async (event) => {
                  const selected = event.target.files?.[0];
                  event.target.value = "";
                  if (!selected) return;
                  setUploadError(null);
                  setUploading(true);
                  try {
                    const form = new FormData();
                    form.set("file", selected);
                    if (preview) form.set("preview", "true");
                    if (staffTest) form.set("staffTest", "true");
                    if (inviteToken) form.set("inviteToken", inviteToken);
                    const response = await fetch(`/api/surveys/${surveyId}/files`, {
                      method: "POST",
                      body: form,
                    });
                    let payload: {
                      ok?: boolean;
                      message?: string;
                      file?: UploadedFileRef;
                    } = {};
                    try {
                      payload = (await response.json()) as typeof payload;
                    } catch {
                      setUploadError(
                        response.ok
                          ? "Upload failed."
                          : `Upload failed (${response.status}). Your other answers are still here — try a smaller PNG, JPEG, GIF, WebP, or PDF (max 5 MB).`,
                      );
                      return;
                    }
                    if (!response.ok || !payload.ok || !payload.file) {
                      setUploadError(
                        payload.message ??
                          "Upload failed. Your other answers are still here — try again or use a link instead.",
                      );
                      return;
                    }
                    const current = isFileUploadAnswer(value) ? value.files : [];
                    onChange({ files: [...current, payload.file] });
                  } catch {
                    setUploadError(
                      "Upload failed due to a network/server error. Your other answers are still here.",
                    );
                  } finally {
                    setUploading(false);
                  }
                }}
              />
            </label>
          )}
          {uploadError ? (
            <div className="text-sm text-gitter-danger">{uploadError}</div>
          ) : null}
        </div>
      ) : null}

      {question.type === "matrix" ? (
        <MatrixQuestionField question={question} value={value} onChange={onChange} />
      ) : null}
      </div>
    </fieldset>
  );
}
