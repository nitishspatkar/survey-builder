"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  resolveNextQuestion,
  type AnswerValue,
  type SurveyDefinition,
} from "@/lib/survey/branching";
import {
  type PresentationMode,
  type SurveyQuestion,
  type SurveyRecord,
  toBranchingSurveyDefinition,
} from "@/lib/survey/catalog";
import { computeVisibleQuestionIds, validateSurveyAnswers } from "@/lib/survey/runtime";
import {
  gdprNoticeParagraphs,
  withSurveySettings,
  type SurveyRecordWithSettings,
} from "@/lib/survey/settings";
import type { ParticipantAccess } from "@/lib/survey/participant-access";
import {
  UPLOAD_MAX_FILES_PER_QUESTION,
  isFileUploadAnswer,
  type UploadedFileRef,
} from "@/lib/survey/uploads/constants";
import { MarkdownContent } from "@/components/markdown/markdown-content";
import {
  PoweredByGitter,
  SurveyLogoRow,
} from "@/components/survey/branding-chrome";
import { darkenAccent, normalizeSurveyBranding } from "@/lib/survey/branding";
import {
  applyProgressiveReveal,
  resolveSectionRevealMode,
} from "@/lib/survey/progressive-reveal";
import {
  toggleMultipleChoiceOption,
} from "@/lib/survey/exclusive-choice";
import {
  clearSurveyClientDraft,
  detectClientDevice,
  readBrowserSubmitToken,
  readBrowserSubmitted,
  readStoredAttemptId,
  readStoredAttemptSecret,
  readSurveyClientDraft,
  structureKeyForQuestions,
  writeBrowserSubmitToken,
  writeBrowserSubmitted,
  writeStoredAttemptId,
  writeStoredAttemptSecret,
  writeSurveyClientDraft,
  type ClientDeviceClass,
} from "@/lib/survey/client-draft";
import {
  isToggleSingleChoice,
  resolveToggleOptions,
} from "@/lib/survey/toggle-choice";

type SurveyRunnerProps = {
  survey: SurveyRecord;
  mode: PresentationMode;
  preview: boolean;
  responseCount?: number;
  backHref?: string;
  backLabel?: string;
  /** Personalized pilot invite token from ?invite= */
  inviteToken?: string;
  staffTest?: boolean;
  participantAccess?: ParticipantAccess;
  accessPasswordRequired?: boolean;
  accessPasswordUnlocked?: boolean;
};

type Answers = Record<string, AnswerValue>;
type Step = "gate" | "closed" | "welcome" | "questions" | "review" | "done";

type SectionGroup = {
  key: string;
  title?: string;
  description?: string;
  questions: SurveyQuestion[];
};

function groupQuestionsBySection(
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

function QuestionField({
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
        <div className="overflow-x-auto rounded-xl border-[1.5px] border-[#e2e8f0] bg-white">
          <table className="min-w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="px-4 py-3 text-left font-medium text-gitter-muted" />
                {question.columns.map((column) => (
                  <th
                    key={column}
                    className="px-2 py-3 text-center text-[13px] font-medium text-gitter-muted"
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {question.rows.map((row, rowIndex) => {
                const matrixValue =
                  typeof value === "object" && value !== null && !Array.isArray(value)
                    ? (value as Record<string, string | string[]>)
                    : {};
                return (
                  <tr
                    key={row}
                    className={rowIndex % 2 === 0 ? "bg-white" : "bg-[#fbfcfe]"}
                  >
                    <td className="border-t border-gitter-line-soft px-4 py-2 text-[15px]">
                      {row}
                    </td>
                    {question.columns.map((column) => (
                      <td
                        key={column}
                        className="border-t border-gitter-line-soft px-2 py-2 text-center"
                      >
                        <input
                          type="radio"
                          name={`${question.id}:${row}`}
                          checked={matrixValue[row] === column}
                          onChange={() => onChange({ ...matrixValue, [row]: column })}
                          className="m-0 h-5 w-5 accent-gitter-blue"
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      </div>
    </fieldset>
  );
}

export function SurveyRunner({
  survey: rawSurvey,
  mode,
  preview,
  responseCount = 0,
  backHref = "/researcher/dashboard",
  backLabel = "Surveys",
  inviteToken,
  staffTest = false,
  participantAccess,
  accessPasswordRequired = false,
  accessPasswordUnlocked = false,
}: SurveyRunnerProps) {
  const survey = withSurveySettings(rawSurvey) as SurveyRecordWithSettings;
  const access = participantAccess ?? {
    accepting: preview,
    reason: preview ? null : "closed",
    message: preview ? "" : "This survey is not accepting responses.",
    run: preview ? "preview" : "live",
  };
  const storageId = staffTest ? `${survey.id}.staff` : survey.id;

  const [passwordUnlocked, setPasswordUnlocked] = useState(
    !accessPasswordRequired || accessPasswordUnlocked,
  );
  const needsPassword = accessPasswordRequired && !passwordUnlocked && !preview;
  const structureKey = useMemo(
    () => structureKeyForQuestions(survey.questions.map((question) => question.id)),
    [survey.questions],
  );
  const [step, setStep] = useState<Step>(() => {
    if (preview) {
      return "welcome";
    }
    if (!access.accepting) {
      return "closed";
    }
    if (needsPassword) {
      return "gate";
    }
    return "welcome";
  });
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [sectionHistory, setSectionHistory] = useState<number[]>([]);
  const [device, setDevice] = useState<ClientDeviceClass>("desktop");
  const [clientDevice, setClientDevice] = useState<ClientDeviceClass>("desktop");
  void mode;
  const activeMode = "section" as PresentationMode;
  const [honeypot, setHoneypot] = useState("");
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [attemptSecret, setAttemptSecret] = useState<string | null>(null);
  const [browserAlreadySubmitted, setBrowserAlreadySubmitted] = useState(false);
  const attemptRequestedRef = useRef(false);
  const draftHydratedRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [rankingConfirmed, setRankingConfirmed] = useState<Record<string, boolean>>({});
  const [surveyUpdatedNotice, setSurveyUpdatedNotice] = useState(false);
  const [welcomeBackOpen, setWelcomeBackOpen] = useState(false);
  const [pilotNoticeOpen, setPilotNoticeOpen] = useState(false);
  const [pilotNoticeSeen, setPilotNoticeSeen] = useState(false);
  const [focusQuestionId, setFocusQuestionId] = useState<string | null>(null);
  const questionIds = useMemo(
    () => survey.questions.map((question) => question.id),
    [survey.questions],
  );

  const scrollSurveyToTop = () => {
    const node = scrollContainerRef.current;
    if (node) {
      node.scrollTop = 0;
    }
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previous = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverscroll: body.style.overscrollBehavior,
    };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overscrollBehavior = "none";
    window.scrollTo(0, 0);
    return () => {
      html.style.overflow = previous.htmlOverflow;
      body.style.overflow = previous.bodyOverflow;
      html.style.overscrollBehavior = previous.htmlOverscroll;
      body.style.overscrollBehavior = previous.bodyOverscroll;
    };
  }, []);

  const scrollToQuestion = (questionId: string) => {
    const node = document.getElementById(`question-${questionId}`);
    node?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const applyRestoredDraft = (draft: {
    answers?: Answers;
    rankingConfirmed?: Record<string, boolean>;
    mode?: PresentationMode;
    currentId?: string | null;
    history?: string[];
    sectionIndex?: number;
    sectionHistory?: number[];
    startedAt?: string | null;
    attemptId?: string | null;
    device?: ClientDeviceClass;
    step?: Step;
  }, options?: { structureChanged?: boolean }) => {
    setAnswers(draft.answers ?? {});
    setRankingConfirmed(draft.rankingConfirmed ?? {});
    setCurrentId(draft.currentId ?? null);
    setHistory(draft.history ?? []);
    setSectionIndex(draft.sectionIndex ?? 0);
    setSectionHistory(draft.sectionHistory ?? []);
    setStartedAt(draft.startedAt ?? null);
    if (draft.attemptId) {
      setAttemptId(draft.attemptId);
      attemptRequestedRef.current = true;
      writeStoredAttemptId(storageId, draft.attemptId);
    }
    if (draft.device === "mobile" || draft.device === "desktop") {
      setClientDevice(draft.device);
    }
    setAgreed(true);
    if (draft.step === "questions" || draft.step === "review") {
      setStep(draft.step);
    }
    setWelcomeBackOpen(true);
    if (options?.structureChanged) {
      setSurveyUpdatedNotice(true);
    }
  };

  // Detect device; restore local cache, then durable server draft when possible.
  useEffect(() => {
    if (preview) {
      return;
    }
    const detected = detectClientDevice();
    setClientDevice(detected);
    setDevice(detected);
    if (draftHydratedRef.current || !access.accepting || needsPassword) {
      return;
    }
    draftHydratedRef.current = true;

    if (!staffTest && survey.status === "open" && readBrowserSubmitted(survey.id)) {
      setBrowserAlreadySubmitted(true);
      setStep("closed");
      return;
    }
    const local = readSurveyClientDraft(storageId, questionIds);
    const storedAttemptId = local?.draft.attemptId || readStoredAttemptId(storageId);
    const storedAttemptSecret = readStoredAttemptSecret(storageId);
    if (storedAttemptSecret) {
      setAttemptSecret(storedAttemptSecret);
    }

    if (local && (local.draft.step === "questions" || local.draft.step === "review")) {
      applyRestoredDraft(local.draft, { structureChanged: local.structureChanged });
    }

    if (!storedAttemptId) {
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const draftUrl = new URL(
          `/api/surveys/${survey.id}/attempts/${storedAttemptId}/draft`,
          window.location.origin,
        );
        if (inviteToken) {
          draftUrl.searchParams.set("invite", inviteToken);
        }
        const response = await fetch(draftUrl, {
          headers: storedAttemptSecret
            ? { "x-attempt-secret": storedAttemptSecret }
            : undefined,
        });
        const payload = (await response.json()) as {
          ok?: boolean;
          draft?: {
            answers?: Answers;
            rankingConfirmed?: Record<string, boolean>;
            mode?: PresentationMode;
            currentId?: string | null;
            history?: string[];
            sectionIndex?: number;
            sectionHistory?: number[];
            startedAt?: string | null;
            attemptId?: string;
            device?: ClientDeviceClass;
            step?: "questions" | "review";
          } | null;
          completed?: boolean;
          structureChanged?: boolean;
        };
        if (cancelled || !response.ok || !payload.ok) {
          return;
        }
        if (payload.completed) {
          clearSurveyClientDraft(storageId);
          if (!staffTest && survey.status === "open") {
            writeBrowserSubmitted(survey.id);
            setBrowserAlreadySubmitted(true);
            setStep("closed");
          }
          return;
        }
        if (!payload.draft) {
          return;
        }
        applyRestoredDraft(
          { ...payload.draft, attemptId: payload.draft.attemptId ?? storedAttemptId },
          { structureChanged: payload.structureChanged },
        );
      } catch {
        // Local draft (if any) remains.
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once per survey open
  }, [preview, access.accepting, needsPassword, survey.id, storageId, staffTest, survey.status, structureKey, inviteToken]);

  useEffect(() => {
    if (preview || survey.status !== "pilot" || pilotNoticeSeen || welcomeBackOpen) {
      return;
    }
    if (step === "questions" || step === "review") {
      setPilotNoticeOpen(true);
    }
  }, [preview, survey.status, step, pilotNoticeSeen, welcomeBackOpen]);

  // Persist progress locally and (debounced) to the server.
  useEffect(() => {
    if (preview || !access.accepting) {
      return;
    }
    if (step !== "questions" && step !== "review") {
      return;
    }
    writeSurveyClientDraft({
      version: 1,
      surveyId: storageId,
      structureKey,
      mode: activeMode,
      step,
      answers,
      rankingConfirmed,
      currentId,
      history,
      sectionIndex,
      sectionHistory,
      startedAt,
      attemptId,
      device: clientDevice,
      updatedAt: new Date().toISOString(),
    });

    if (!attemptId) {
      return;
    }
    const timer = window.setTimeout(() => {
      void fetch(`/api/surveys/${survey.id}/attempts/${attemptId}/draft`, {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          ...(attemptSecret ? { "x-attempt-secret": attemptSecret } : {}),
        },
        body: JSON.stringify({
          structureKey,
          mode: activeMode,
          step,
          answers,
          rankingConfirmed,
          currentId,
          history,
          sectionIndex,
          sectionHistory,
          startedAt,
          device: clientDevice,
          attemptSecret: attemptSecret ?? undefined,
          inviteToken: inviteToken || undefined,
        }),
        keepalive: true,
      }).catch(() => {
        // Server draft is best-effort; local cache remains.
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    preview,
    access.accepting,
    survey.id,
    storageId,
    structureKey,
    activeMode,
    step,
    answers,
    rankingConfirmed,
    currentId,
    history,
    sectionIndex,
    sectionHistory,
    startedAt,
    attemptId,
    attemptSecret,
    inviteToken,
    clientDevice,
  ]);

  useEffect(() => {
    if (step === "questions" || step === "review") {
      scrollSurveyToTop();
    }
  }, [step, sectionIndex, currentId]);

  const branchingSurvey: SurveyDefinition = useMemo(
    () => toBranchingSurveyDefinition(survey),
    [survey],
  );

  const visibleIds = useMemo(
    () => computeVisibleQuestionIds(survey, answers),
    [survey, answers],
  );
  const visibleIdSet = useMemo(() => new Set(visibleIds), [visibleIds]);

  // Drop answers (and "Other" text) for questions that left the live path so
  // respondents cannot keep or submit answers to skipped/conditional items.
  useEffect(() => {
    setAnswers((prev) => {
      let changed = false;
      const next: Answers = {};
      for (const [key, value] of Object.entries(prev)) {
        const questionId = key.endsWith("__other")
          ? key.slice(0, -"__other".length)
          : key;
        if (visibleIdSet.has(questionId)) {
          next[key] = value;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setRankingConfirmed((prev) => {
      let changed = false;
      const next: Record<string, boolean> = {};
      for (const [key, value] of Object.entries(prev)) {
        if (visibleIdSet.has(key)) {
          next[key] = value;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setErrors((prev) => {
      let changed = false;
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(prev)) {
        if (visibleIdSet.has(key)) {
          next[key] = value;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [visibleIdSet]);

  const visibleQuestions = useMemo(
    () => survey.questions.filter((question) => visibleIds.includes(question.id)),
    [survey.questions, visibleIds],
  );
  const pathSectionGroups = useMemo(
    () => groupQuestionsBySection(visibleQuestions, survey.sections, survey.layout),
    [visibleQuestions, survey.sections, survey.layout],
  );
  const sectionGroups = useMemo(() => {
    if (activeMode === "single") {
      return pathSectionGroups;
    }
    return pathSectionGroups.map((group) => {
      const section = group.key.startsWith("q:")
        ? undefined
        : survey.sections?.find((item) => item.id === group.key);
      const reveal = resolveSectionRevealMode(section, survey.settings);
      return {
        ...group,
        questions: applyProgressiveReveal(
          group.questions,
          answers,
          reveal === "progressive",
        ),
      };
    });
  }, [
    activeMode,
    pathSectionGroups,
    survey.sections,
    survey.settings,
    answers,
  ]);
  const currentSection = sectionGroups[sectionIndex] ?? null;
  const pathCurrentSection = pathSectionGroups[sectionIndex] ?? null;

  useEffect(() => {
    if (sectionGroups.length === 0) {
      return;
    }
    if (sectionIndex > sectionGroups.length - 1) {
      setSectionIndex(sectionGroups.length - 1);
    }
  }, [sectionGroups.length, sectionIndex]);

  const jumpToQuestion = (questionId: string) => {
    const groups =
      pathSectionGroups.length > 0
        ? pathSectionGroups
        : groupQuestionsBySection(survey.questions, survey.sections, survey.layout);
    const index = groups.findIndex((group) =>
      group.questions.some((question) => question.id === questionId),
    );
    setStep("questions");
    if (index >= 0) {
      setSectionIndex(index);
    }
    setFocusQuestionId(questionId);
  };

  useEffect(() => {
    if (!focusQuestionId || step !== "questions") {
      return;
    }
    const timer = window.setTimeout(() => {
      scrollToQuestion(focusQuestionId);
      setFocusQuestionId(null);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [focusQuestionId, step, sectionIndex, currentSection]);

  useEffect(() => {
    if (step !== "questions" || !currentSection) {
      return;
    }
    const root = scrollContainerRef.current;
    if (!root || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const rootRect = root.getBoundingClientRect();
        for (const entry of entries) {
          const questionId = (entry.target as HTMLElement).dataset.questionId;
          if (!questionId || entry.isIntersecting) {
            continue;
          }
          const question = survey.questions.find((item) => item.id === questionId);
          if (!question?.required) {
            continue;
          }
          if (hasAnswerValue(answers[questionId])) {
            continue;
          }
          const scrolledPast = entry.boundingClientRect.bottom < rootRect.top + 80;
          if (!scrolledPast) {
            continue;
          }
          setErrors((prev) =>
            prev[questionId]
              ? prev
              : { ...prev, [questionId]: "Required question is unanswered." },
          );
        }
      },
      { root, threshold: [0, 0.01, 1] },
    );
    for (const question of currentSection.questions) {
      const node = document.getElementById(`question-${question.id}`);
      if (node) {
        observer.observe(node);
      }
    }
    return () => observer.disconnect();
  }, [step, currentSection, answers, survey.questions]);

  const currentQuestion =
    survey.questions.find((question) => question.id === currentId) ?? null;

  const hasAnswerValue = (value: AnswerValue | undefined): boolean => {
    if (value == null) return false;
    if (typeof value === "string") return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "object") {
      if (isFileUploadAnswer(value)) return value.files.length > 0;
      return Object.keys(value).length > 0;
    }
    return true;
  };
  const answeredCount = survey.questions.filter((question) =>
    hasAnswerValue(answers[question.id]),
  ).length;
  const overallQuestionTotal = survey.questions.length;

  // Furthest question the participant has reached (ids only — never answers).
  const progressQuestionId: string | null = (() => {
    if (step !== "questions" && step !== "review") {
      return null;
    }
    const lastVisibleId = visibleQuestions[visibleQuestions.length - 1]?.id ?? null;
    if (step === "review") {
      return lastVisibleId;
    }
    if (activeMode === "single") {
      return currentId;
    }
    if (activeMode === "section") {
      const shown = currentSection?.questions ?? [];
      return shown[shown.length - 1]?.id ?? null;
    }
    for (let i = visibleQuestions.length - 1; i >= 0; i -= 1) {
      if (hasAnswerValue(answers[visibleQuestions[i]!.id])) {
        return visibleQuestions[i]!.id;
      }
    }
    return null;
  })();

  useEffect(() => {
    if (preview || !attemptId || !progressQuestionId) {
      return;
    }
    void fetch(`/api/surveys/${survey.id}/attempts/${attemptId}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(attemptSecret ? { "x-attempt-secret": attemptSecret } : {}),
      },
      body: JSON.stringify({
        lastQuestionId: progressQuestionId,
        attemptSecret: attemptSecret ?? undefined,
        inviteToken: inviteToken || undefined,
      }),
      keepalive: true,
    }).catch(() => {
      // Progress tracking is best-effort.
    });
  }, [preview, attemptId, attemptSecret, inviteToken, progressQuestionId, survey.id]);
  const singlePathIndex =
    activeMode === "single" && currentId
      ? Math.max(0, visibleIds.indexOf(currentId))
      : activeMode === "single" && step === "review"
        ? Math.max(0, visibleQuestions.length - 1)
        : 0;
  const fullSectionGroups = useMemo(
    () => groupQuestionsBySection(survey.questions, survey.sections, survey.layout),
    [survey.questions, survey.sections, survey.layout],
  );
  const currentSectionKey = pathCurrentSection?.key ?? currentSection?.key;
  const authoredCurrentSection =
    fullSectionGroups.find((group) => group.key === currentSectionKey) ?? pathCurrentSection;
  const sectionQuestionTotal = authoredCurrentSection?.questions.length ?? 0;
  const sectionReveal = resolveSectionRevealMode(
    currentSectionKey && !currentSectionKey.startsWith("q:")
      ? survey.sections?.find((item) => item.id === currentSectionKey)
      : undefined,
    survey.settings,
  );
  const sectionQuestionIndex = Math.max(
    1,
    Math.min(currentSection?.questions.length ?? 1, Math.max(sectionQuestionTotal, 1)),
  );
  const sectionTotal = Math.max(fullSectionGroups.length, pathSectionGroups.length, 1);
  const progressPct =
    overallQuestionTotal === 0
      ? 0
      : Math.round((answeredCount / overallQuestionTotal) * 100);

  const sectionTitleFor = (question: SurveyQuestion): string | undefined => {
    let sectionId = question.sectionId;
    if (survey.layout && survey.layout.length > 0) {
      let current: string | undefined;
      for (const item of survey.layout) {
        if (item.type === "section") {
          current = item.id;
          continue;
        }
        if (item.id === question.id) {
          sectionId = current;
          break;
        }
      }
    }
    if (!sectionId) {
      return undefined;
    }
    return survey.sections?.find((section) => section.id === sectionId)?.title;
  };

  const handleAnswerChange = (questionId: string, value: AnswerValue) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    const question = survey.questions.find((item) => item.id === questionId);
    if (question?.type === "ranking") {
      setRankingConfirmed((prev) => ({ ...prev, [questionId]: false }));
    }
    setErrors((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const handleOtherChange = (questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [`${questionId}__other`]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const ensureRankingConfirmed = (questionIds: string[]): boolean => {
    const nextErrors: Record<string, string> = {};
    for (const questionId of questionIds) {
      const question = survey.questions.find((item) => item.id === questionId);
      if (question?.type === "ranking" && question.required && !rankingConfirmed[questionId]) {
        nextErrors[questionId] = "Confirm the ranking order to continue.";
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...nextErrors }));
      return false;
    }
    return true;
  };

  const startAttempt = async () => {
    if (preview || attemptId) {
      return attemptId;
    }
    attemptRequestedRef.current = true;
    try {
      const response = await fetch(`/api/surveys/${survey.id}/attempts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: activeMode,
          device: clientDevice,
          inviteToken: inviteToken || undefined,
          staffTest: staffTest || undefined,
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        attemptId?: string | null;
        attemptSecret?: string | null;
      };
      if (payload.ok && payload.attemptId) {
        setAttemptId(payload.attemptId);
        writeStoredAttemptId(storageId, payload.attemptId);
        if (payload.attemptSecret) {
          setAttemptSecret(payload.attemptSecret);
          writeStoredAttemptSecret(storageId, payload.attemptSecret);
        }
        return payload.attemptId;
      }
    } catch {
      // Start tracking can be retried on the next Start or Submit.
    }
    attemptRequestedRef.current = false;
    return null;
  };

  const startSurvey = () => {
    if (!agreed) {
      return;
    }
    setStartedAt((prev) => prev ?? new Date().toISOString());
    if (!preview && !attemptRequestedRef.current) {
      void startAttempt();
    }
    setStep("questions");
    if (activeMode === "single") {
      setCurrentId(survey.questions[0]?.id ?? null);
      setHistory([]);
    }
    // Keep the restored section when the participant already has answers.
    if (activeMode === "section" && Object.keys(answers).length === 0) {
      setSectionIndex(0);
      setSectionHistory([]);
    }
  };

  const handleNextSingle = () => {
    if (!currentQuestion || !currentId) {
      return;
    }
    if (!ensureRankingConfirmed([currentQuestion.id])) {
      return;
    }
    const validation = validateSurveyAnswers(survey, answers, "single");
    if (validation.errors[currentQuestion.id]) {
      setErrors((prev) => ({
        ...prev,
        [currentQuestion.id]: validation.errors[currentQuestion.id],
      }));
      return;
    }
    const next = resolveNextQuestion(branchingSurvey, currentId, answers);
    setHistory((prev) => [...prev, currentId]);
    if (next.endSurvey || !next.nextQuestionId) {
      setCurrentId(null);
      setStep("review");
      return;
    }
    setCurrentId(next.nextQuestionId);
  };

  const handleNextSection = () => {
    if (!currentSection || !pathCurrentSection) {
      return;
    }
    const shownIds = currentSection.questions.map((question) => question.id);
    if (!ensureRankingConfirmed(shownIds)) {
      const firstRankingId = shownIds.find((id) => {
        const question = survey.questions.find((item) => item.id === id);
        return question?.type === "ranking" && question.required && !rankingConfirmed[id];
      });
      if (firstRankingId) {
        window.setTimeout(() => scrollToQuestion(firstRankingId), 0);
      }
      return;
    }
    const validation = validateSurveyAnswers(survey, answers, "section", {
      onlyQuestionIds: shownIds,
    });
    const sectionErrors: Record<string, string> = {};
    for (const id of shownIds) {
      if (validation.errors[id]) {
        sectionErrors[id] = validation.errors[id];
      }
    }
    if (Object.keys(sectionErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...sectionErrors }));
      const firstErrorId = shownIds.find((id) => sectionErrors[id]);
      if (firstErrorId) {
        window.setTimeout(() => scrollToQuestion(firstErrorId), 0);
      }
      return;
    }
    // Progressive: more questions remain in this section on the branch path.
    if (currentSection.questions.length < pathCurrentSection.questions.length) {
      return;
    }
    if (sectionIndex >= pathSectionGroups.length - 1) {
      setStep("review");
      return;
    }
    setSectionHistory((prev) => [...prev, sectionIndex]);
    setSectionIndex((prev) => prev + 1);
  };

  const goToReview = () => {
    if (activeMode === "all") {
      if (!ensureRankingConfirmed(visibleQuestions.map((question) => question.id))) {
        return;
      }
    }
    setStep("review");
  };

  const handlePrevious = () => {
    if (activeMode === "single" && history.length > 0) {
      const previous = history[history.length - 1];
      setHistory((prev) => prev.slice(0, -1));
      setCurrentId(previous);
      setStep("questions");
      return;
    }
    if (activeMode === "section" && sectionHistory.length > 0) {
      const previous = sectionHistory[sectionHistory.length - 1]!;
      setSectionHistory((prev) => prev.slice(0, -1));
      setSectionIndex(previous);
      setStep("questions");
      return;
    }
    setStep("welcome");
  };

  const submitSurvey = async () => {
    if (
      (activeMode === "all" || activeMode === "section") &&
      !ensureRankingConfirmed(visibleQuestions.map((question) => question.id))
    ) {
      const firstRankingId = visibleQuestions.find(
        (question) =>
          question.type === "ranking" && question.required && !rankingConfirmed[question.id],
      )?.id;
      if (firstRankingId) {
        jumpToQuestion(firstRankingId);
      } else {
        setStep("questions");
      }
      return;
    }
    const validation = validateSurveyAnswers(survey, answers, activeMode);
    if (!validation.ok) {
      setErrors(validation.errors);
      setSubmitMessage("Please fix the highlighted questions before submitting.");
      const firstErrorId =
        visibleQuestions.find((question) => validation.errors[question.id])?.id ??
        Object.keys(validation.errors)[0];
      if (firstErrorId) {
        jumpToQuestion(firstErrorId);
      } else if (activeMode === "all" || activeMode === "section") {
        setStep("questions");
      }
      return;
    }

    setSubmitting(true);
    setSubmitMessage(null);
    try {
      const readyAttemptId = preview ? attemptId : (attemptId ?? (await startAttempt()));
      const response = await fetch(`/api/surveys/${survey.id}/responses`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          answers,
          mode: activeMode,
          preview,
          staffTest: staffTest || undefined,
          inviteToken: inviteToken || undefined,
          submitToken: (() => {
            if (preview || staffTest || survey.status !== "open") {
              return undefined;
            }
            const existing = readBrowserSubmitToken(survey.id);
            if (existing) {
              return existing;
            }
            const created =
              typeof crypto !== "undefined" && "randomUUID" in crypto
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            writeBrowserSubmitToken(survey.id, created);
            return created;
          })(),
          website: honeypot,
          startedAt: startedAt ?? undefined,
          attemptId: readyAttemptId ?? undefined,
          attemptSecret: attemptSecret ?? readStoredAttemptSecret(storageId) ?? undefined,
          device: clientDevice,
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setSubmitMessage(payload.message ?? "Submission failed.");
      } else {
        clearSurveyClientDraft(storageId);
        if (!staffTest && survey.status === "open") {
          writeBrowserSubmitted(survey.id);
        }
        setWelcomeBackOpen(false);
        setPilotNoticeOpen(false);
        setStep("done");
      }
    } catch {
      setSubmitMessage("Submission failed due to a network/server error.");
    } finally {
      setSubmitting(false);
    }
  };

  const shellWidth = device === "mobile" ? "max-w-[390px]" : "max-w-[920px]";
  const branding = normalizeSurveyBranding(survey.settings.branding);
  const accent = branding.accentColor;
  const accentHover = darkenAccent(accent);

  return (
    <div
      className={`survey-branded fixed inset-0 flex flex-col overflow-hidden ${preview ? "bg-[#e9eef5]" : "bg-[#fbfcfe]"}`}
      style={
        {
          "--survey-accent": accent,
          "--survey-accent-hover": accentHover,
        } as CSSProperties
      }
    >
      {preview ? (
        <div className="flex h-[52px] shrink-0 flex-wrap items-center gap-3.5 bg-gitter-ink px-5 text-[#e2e8f0]">
          <Link
            href={backHref}
            className="rounded-lg px-2.5 py-1.5 text-sm text-[#e2e8f0] no-underline hover:bg-[#1e293b]"
          >
            ← {backLabel}
          </Link>
          <span className="flex-1 text-[13px] text-[#94a3b8]">
            Preview mode · responses are not stored · one section at a time
          </span>
          <div className="flex gap-0.5 rounded-[9px] bg-[#1e293b] p-0.5">
            {(["desktop", "mobile"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setDevice(item)}
                className={`rounded-[7px] px-3 py-1.5 text-[13px] capitalize ${
                  device === item ? "bg-gitter-blue text-white" : "text-white"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              clearSurveyClientDraft(storageId);
              attemptRequestedRef.current = false;
              setAttemptId(null);
              setAnswers({});
              setErrors({});
              setAgreed(false);
              setRankingConfirmed({});
              setStartedAt(null);
              setWelcomeBackOpen(false);
              setPilotNoticeOpen(false);
              setPilotNoticeSeen(false);
              setStep(needsPassword && !preview ? "gate" : "welcome");
              setCurrentId(null);
              setHistory([]);
              setSectionIndex(0);
              setSectionHistory([]);
            }}
            className="rounded-lg bg-[#1e293b] px-3 py-1.5 text-[13px] text-white"
          >
            Restart
          </button>
        </div>
      ) : null}

      <div
        className={`flex min-h-0 flex-1 ${
          preview ? "items-center justify-center p-4 sm:p-8" : ""
        }`}
      >
        <div
          className={`flex h-full w-full flex-col overflow-hidden bg-white ${
            preview
              ? `${shellWidth} max-h-[860px] rounded-[18px] border border-[#d5dce6] shadow-[0_20px_50px_rgba(15,23,42,0.15)]`
              : ""
          }`}
        >
          {preview && device === "desktop" ? (
            <div className="flex h-10 shrink-0 items-center gap-3 border-b border-[#e2e8f0] bg-[#f1f4f8] px-3.5">
              <span className="flex gap-1.5">
                <i className="h-2.5 w-2.5 rounded-full bg-[#d5dce6]" />
                <i className="h-2.5 w-2.5 rounded-full bg-[#d5dce6]" />
                <i className="h-2.5 w-2.5 rounded-full bg-[#d5dce6]" />
              </span>
              <span className="mx-auto flex h-[26px] max-w-[460px] flex-1 items-center rounded-[7px] bg-white px-3 font-mono text-[12.5px] text-gitter-muted">
                /s/{survey.id}
              </span>
            </div>
          ) : null}

          <div
            ref={scrollContainerRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-y-none bg-[#fbfcfe]"
          >
            {survey.settings.showProgress && (step === "questions" || step === "review") ? (
              <div className="sticky top-0 z-20 border-b border-gitter-line bg-white/95 px-6 py-3 backdrop-blur sm:px-10">
                <div className="mx-auto flex w-full max-w-[660px] flex-col gap-2">
                  <div className="flex items-start justify-between gap-3 text-[13px] text-gitter-muted">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-gitter-ink">
                        {step === "review"
                          ? "Ready to submit"
                          : `Section ${sectionIndex + 1} of ${sectionTotal}${
                              currentSection?.title ? ` · ${currentSection.title}` : ""
                            }`}
                      </div>
                      <div className="mt-0.5">
                        {step === "review"
                          ? `${answeredCount} of ${overallQuestionTotal} questions answered`
                          : sectionReveal === "progressive"
                            ? `Question ${sectionQuestionIndex} of ${Math.max(sectionQuestionTotal, 1)} in this section · ${answeredCount} of ${overallQuestionTotal} answered`
                            : `${Math.max(sectionQuestionTotal, 1)} question${
                                sectionQuestionTotal === 1 ? "" : "s"
                              } in this section · ${answeredCount} of ${overallQuestionTotal} answered`}
                      </div>
                    </div>
                    <span className="shrink-0 font-medium text-gitter-ink">{progressPct}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-gitter-line">
                    <div
                      className="h-full rounded-full bg-gitter-blue transition-[width]"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : null}
            <div
              className={`mx-auto flex max-w-[660px] flex-col px-6 py-10 sm:px-10 ${
                step === "questions" ? "" : "min-h-full"
              }`}
            >
              {step === "gate" ? (
                <div className="my-auto flex flex-col gap-[18px]">
                  <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em]">
                    {survey.title}
                  </h1>
                  <p className="m-0 text-base leading-6 text-gitter-muted-2">
                    This survey is password protected. Enter the password you received from the
                    research team.
                  </p>
                  <input
                    type="password"
                    value={passwordInput}
                    onChange={(event) => {
                      setPasswordInput(event.target.value);
                      setPasswordError(false);
                    }}
                    className="h-[52px] rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-[17px] outline-none focus:border-gitter-blue focus:outline focus:outline-[3px] focus:outline-gitter-blue-ring"
                  />
                  {passwordError ? (
                    <div className="text-sm text-gitter-danger">That password is not correct.</div>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      void (async () => {
                        const response = await fetch(`/api/surveys/${survey.id}/access`, {
                          method: "POST",
                          headers: { "content-type": "application/json" },
                          body: JSON.stringify({ password: passwordInput }),
                        });
                        if (response.ok) {
                          setPasswordUnlocked(true);
                          setStep("welcome");
                          return;
                        }
                        setPasswordError(true);
                      })();
                    }}
                    className="h-[52px] rounded-xl bg-gitter-blue text-base font-medium text-white hover:bg-gitter-blue-hover"
                  >
                    Continue
                  </button>
                </div>
              ) : null}

              {step === "closed" ? (
                <div className="my-auto flex flex-col gap-3.5">
                  <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em]">
                    {survey.title}
                  </h1>
                  <p className="m-0 text-base leading-6 text-gitter-muted-2">
                    {!staffTest && survey.status === "open" && browserAlreadySubmitted
                      ? "You have already submitted this survey on this browser."
                      : access.message}
                  </p>
                </div>
              ) : null}

              {step === "welcome" ? (
                <div className="flex flex-col gap-7">
                  <SurveyLogoRow surveyId={survey.id} branding={branding} />
                  {survey.status === "pilot" && !preview ? (
                    <div className="rounded-[14px] border border-[#d7e3ff] bg-[#f3f7ff] px-4 py-3.5 text-[14.5px] leading-6 text-gitter-blue-hover">
                      This is a <strong>pilot</strong> run. Your answers help the research team
                      check that the survey works as expected.
                    </div>
                  ) : null}
                  <div className="flex flex-col gap-3.5">
                    <h1 className="m-0 text-[34px] font-semibold tracking-[-0.025em] leading-[1.15]">
                      {survey.title}
                    </h1>
                    <MarkdownContent
                      value={survey.description}
                      className="text-[17px] leading-[1.65] text-gitter-muted-2 [&_:where(p+p,p+ul,p+ol,ul+p,ol+p)]:mt-3"
                    />
                    {survey.settings.estimatedDuration ? (
                      <p className="m-0 text-[16px] leading-6 text-gitter-ink">
                        <span className="font-medium">Time required:</span>{" "}
                        {survey.settings.estimatedDuration}
                      </p>
                    ) : null}
                  </div>
                  {staffTest ? (
                    <div className="rounded-[14px] border border-[#d7e3ff] bg-[#f3f7ff] px-4 py-3.5 text-[14.5px] leading-6 text-gitter-blue-hover">
                      Staff test. This uses the real survey page and saves progress. It is not
                      counted in Pilot or Live results.
                    </div>
                  ) : null}
                  {survey.settings.contacts.length > 0 ? (
                    <div className="rounded-[14px] border border-[#e4e9f2] bg-white px-4 py-3.5">
                      <div className="text-[14.5px] font-medium text-gitter-ink">
                        Contact the research team
                      </div>
                      <ul className="mt-2 mb-0 flex list-none flex-col gap-1.5 p-0 text-[14.5px] leading-6 text-gitter-ink-soft">
                        {survey.settings.contacts.map((contact) => (
                          <li key={contact.email}>
                            {contact.name}
                            {" · "}
                            <a
                              href={`mailto:${contact.email}`}
                              className="text-gitter-blue underline"
                            >
                              {contact.email}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <div className="flex flex-col gap-3.5 rounded-[14px] bg-[#f3f6fb] p-5">
                    <div className="text-[14.5px] leading-6 text-gitter-ink-soft">
                      {survey.settings.consent}
                    </div>
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] leading-6">
                      <input
                        type="checkbox"
                        checked={agreed}
                        onChange={(event) => setAgreed(event.target.checked)}
                        className="mt-0.5 h-[22px] w-[22px] shrink-0 accent-gitter-blue"
                      />
                      I have read this information and agree to take part.
                    </label>
                    <details className="text-sm text-gitter-muted-2">
                      <summary className="cursor-pointer font-medium text-gitter-blue">
                        How your data is handled
                      </summary>
                      <div className="mt-2 space-y-2 leading-6">
                        {gdprNoticeParagraphs(survey.settings.gdprNotice).map((paragraph) => (
                          <p key={paragraph} className="m-0">
                            {paragraph}
                          </p>
                        ))}
                        {survey.settings.privacy ? (
                          <p className="m-0">{survey.settings.privacy}</p>
                        ) : null}
                      </div>
                    </details>
                  </div>
                  <button
                    type="button"
                    disabled={!agreed}
                    onClick={startSurvey}
                    className={`h-14 rounded-[14px] text-[17px] font-medium text-white ${
                      agreed
                        ? "bg-gitter-blue hover:bg-gitter-blue-hover"
                        : "cursor-not-allowed bg-[#94a3b8]"
                    }`}
                  >
                    Start survey
                  </button>
                  <PoweredByGitter className="m-0 mt-1 flex items-center justify-center gap-2 text-[12.5px] text-gitter-muted" />
                </div>
              ) : null}

              {step === "questions" ? (
                <div className="flex flex-col gap-8">
                  {submitMessage ? (
                    <div
                      role="alert"
                      className="rounded-xl bg-gitter-danger-soft px-4 py-3 text-[14.5px] text-[#8f1d15]"
                    >
                      {submitMessage}
                    </div>
                  ) : null}

                  <div
                    aria-hidden="true"
                    className="absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0"
                  >
                    <label>
                      Website
                      <input
                        tabIndex={-1}
                        autoComplete="off"
                        value={honeypot}
                        onChange={(event) => setHoneypot(event.target.value)}
                      />
                    </label>
                  </div>

                  {activeMode === "all" ? (
                    <div className="flex flex-col gap-10">
                      {sectionGroups.map((group) => (
                        <section
                          key={group.key}
                          className="flex flex-col gap-9 rounded-[18px] border border-[#d7e3f4] bg-gradient-to-b from-[#f5f8fd] to-[#eef3fa] p-5 sm:p-6"
                        >
                          {group.title || group.description ? (
                            <div className="border-b border-[#d7e3f4] pb-3">
                              {group.title ? (
                                <>
                                  <div className="text-[12px] font-semibold uppercase tracking-[0.05em] text-gitter-blue">
                                    Section
                                  </div>
                                  <h2 className="m-0 mt-1 text-[20px] font-semibold tracking-[-0.02em] text-gitter-ink">
                                    {group.title}
                                  </h2>
                                </>
                              ) : null}
                              {group.description ? (
                                <MarkdownContent
                                  value={group.description}
                                  className="mt-2 text-[15px] leading-6 text-gitter-muted-2 [&_:where(p+p,p+ul,p+ol,ul+p,ol+p)]:mt-2.5"
                                />
                              ) : null}
                            </div>
                          ) : null}
                          {group.questions.map((question) => {
                            const index = visibleQuestions.findIndex(
                              (item) => item.id === question.id,
                            );
                            return (
                              <QuestionField
                                key={question.id}
                                question={question}
                                indexLabel={String(index + 1)}
                                value={answers[question.id]}
                                otherValue={
                                  typeof answers[`${question.id}__other`] === "string"
                                    ? (answers[`${question.id}__other`] as string)
                                    : ""
                                }
                                onChange={(value) => handleAnswerChange(question.id, value)}
                                onOtherChange={(value) =>
                                  handleOtherChange(question.id, value)
                                }
                                rankingConfirmed={Boolean(rankingConfirmed[question.id])}
                                onRankingConfirm={() => {
                                  if (!Array.isArray(answers[question.id])) {
                                    handleAnswerChange(
                                      question.id,
                                      question.type === "ranking" ? question.options : [],
                                    );
                                  }
                                  setRankingConfirmed((prev) => ({
                                    ...prev,
                                    [question.id]: true,
                                  }));
                                }}
                                error={errors[question.id]}
                                surveyId={survey.id}
                                preview={preview}
                                staffTest={staffTest}
                                inviteToken={inviteToken}
                              />
                            );
                          })}
                        </section>
                      ))}
                    </div>
                  ) : activeMode === "section" && currentSection ? (
                    <section className="flex flex-col gap-9 rounded-[18px] border border-[#d7e3f4] bg-gradient-to-b from-[#f5f8fd] to-[#eef3fa] p-5 sm:p-6">
                      {currentSection.title || currentSection.description ? (
                        <div className="border-b border-[#d7e3f4] pb-3">
                          {currentSection.title ? (
                            <>
                              <div className="text-[12px] font-semibold uppercase tracking-[0.05em] text-gitter-blue">
                                Section
                              </div>
                              <h2 className="m-0 mt-1 text-[22px] font-semibold tracking-[-0.02em] text-gitter-ink">
                                {currentSection.title}
                              </h2>
                            </>
                          ) : null}
                          {currentSection.description ? (
                            <MarkdownContent
                              value={currentSection.description}
                              className="mt-2 text-[15px] leading-6 text-gitter-muted-2 [&_:where(p+p,p+ul,p+ol,ul+p,ol+p)]:mt-2.5"
                            />
                          ) : null}
                        </div>
                      ) : null}
                      {currentSection.questions.map((question) => {
                        const index = visibleQuestions.findIndex(
                          (item) => item.id === question.id,
                        );
                        return (
                          <QuestionField
                            key={question.id}
                            question={question}
                            indexLabel={String(index + 1)}
                            value={answers[question.id]}
                            otherValue={
                              typeof answers[`${question.id}__other`] === "string"
                                ? (answers[`${question.id}__other`] as string)
                                : ""
                            }
                            onChange={(value) => handleAnswerChange(question.id, value)}
                            onOtherChange={(value) =>
                              handleOtherChange(question.id, value)
                            }
                            rankingConfirmed={Boolean(rankingConfirmed[question.id])}
                            onRankingConfirm={() => {
                              if (!Array.isArray(answers[question.id])) {
                                handleAnswerChange(
                                  question.id,
                                  question.type === "ranking" ? question.options : [],
                                );
                              }
                              setRankingConfirmed((prev) => ({
                                ...prev,
                                [question.id]: true,
                              }));
                            }}
                            error={errors[question.id]}
                            surveyId={survey.id}
                            preview={preview}
                            staffTest={staffTest}
                            inviteToken={inviteToken}
                          />
                        );
                      })}
                    </section>
                  ) : currentQuestion ? (
                    <QuestionField
                      question={currentQuestion}
                      indexLabel={String(singlePathIndex + 1)}
                      value={answers[currentQuestion.id]}
                      otherValue={
                        typeof answers[`${currentQuestion.id}__other`] === "string"
                          ? (answers[`${currentQuestion.id}__other`] as string)
                          : ""
                      }
                      onChange={(value) => handleAnswerChange(currentQuestion.id, value)}
                      onOtherChange={(value) =>
                        handleOtherChange(currentQuestion.id, value)
                      }
                      rankingConfirmed={Boolean(rankingConfirmed[currentQuestion.id])}
                      onRankingConfirm={() => {
                        if (
                          currentQuestion.type === "ranking" &&
                          !Array.isArray(answers[currentQuestion.id])
                        ) {
                          handleAnswerChange(currentQuestion.id, currentQuestion.options);
                        }
                        setRankingConfirmed((prev) => ({
                          ...prev,
                          [currentQuestion.id]: true,
                        }));
                      }}
                      sectionTitle={sectionTitleFor(currentQuestion)}
                      showSectionChrome={Boolean(sectionTitleFor(currentQuestion))}
                      error={errors[currentQuestion.id]}
                      surveyId={survey.id}
                      preview={preview}
                      staffTest={staffTest}
                      inviteToken={inviteToken}
                    />
                  ) : null}

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handlePrevious}
                      className="h-[52px] rounded-xl border-[1.5px] border-[#dbe1ea] bg-white px-[22px] text-base hover:bg-[#f1f5f9]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeMode === "single") {
                          const peek = currentId
                            ? resolveNextQuestion(branchingSurvey, currentId, answers)
                            : null;
                          if (peek && (peek.endSurvey || !peek.nextQuestionId)) {
                            if (!ensureRankingConfirmed(currentQuestion ? [currentQuestion.id] : [])) {
                              return;
                            }
                            const validation = validateSurveyAnswers(survey, answers, "single");
                            if (currentQuestion && validation.errors[currentQuestion.id]) {
                              setErrors((prev) => ({
                                ...prev,
                                [currentQuestion.id]: validation.errors[currentQuestion.id],
                              }));
                              return;
                            }
                            setHistory((prev) => (currentId ? [...prev, currentId] : prev));
                            setCurrentId(null);
                            setStep("review");
                            return;
                          }
                          handleNextSingle();
                        } else if (activeMode === "section") {
                          handleNextSection();
                        } else {
                          goToReview();
                        }
                      }}
                      className="h-[52px] rounded-xl bg-gitter-blue px-[30px] text-base font-medium text-white hover:bg-gitter-blue-hover"
                    >
                      {activeMode === "single"
                        ? (() => {
                            if (!currentId) {
                              return "Ready to submit";
                            }
                            const peek = resolveNextQuestion(
                              branchingSurvey,
                              currentId,
                              answers,
                            );
                            return peek.endSurvey || !peek.nextQuestionId
                              ? "Ready to submit"
                              : "Next";
                          })()
                        : activeMode === "section"
                          ? sectionIndex >= pathSectionGroups.length - 1
                            ? "Ready to submit"
                            : "Next section"
                          : "Ready to submit"}
                    </button>
                  </div>
                </div>
              ) : null}

              {step === "review" ? (
                <div className="my-auto flex flex-col gap-5">
                  <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em]">
                    Ready to submit
                  </h1>
                  <p className="m-0 text-[16.5px] leading-[1.65] text-gitter-muted-2">
                    You answered {answeredCount} of {visibleQuestions.length} questions. You can go
                    back to change any answer before submitting.
                  </p>
                  {submitMessage ? (
                    <div className="rounded-xl bg-gitter-danger-soft px-4 py-3 text-sm text-gitter-danger">
                      {submitMessage}
                    </div>
                  ) : null}
                  <div className="mt-3 flex justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStep("questions")}
                      className="h-[52px] rounded-xl border-[1.5px] border-[#dbe1ea] bg-white px-[22px] text-base"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void submitSurvey()}
                      className="h-[52px] rounded-xl bg-gitter-blue px-[30px] text-base font-medium text-white disabled:opacity-60"
                    >
                      {submitting ? "Submitting..." : "Submit responses"}
                    </button>
                  </div>
                </div>
              ) : null}

              {step === "done" ? (
                <div className="my-auto flex flex-col gap-4">
                  <SurveyLogoRow surveyId={survey.id} branding={branding} />
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gitter-ok-soft text-[26px] text-[#0f8a5f]">
                    ✓
                  </div>
                  <h1 className="m-0 text-[30px] font-semibold tracking-[-0.02em]">Thank you</h1>
                  <p className="m-0 text-[17px] leading-[1.65] text-gitter-muted-2">
                    {preview
                      ? "Preview submission complete. Nothing was stored as a live response."
                      : "Your responses have been submitted."}
                  </p>
                  <p className="m-0 text-sm text-gitter-muted">You can close this page.</p>
                  <PoweredByGitter />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      {pilotNoticeOpen &&
      !welcomeBackOpen &&
      !preview &&
      survey.status === "pilot" &&
      (step === "questions" || step === "review") ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
          <button
            type="button"
            aria-label="Dismiss pilot notice"
            className="absolute inset-0 bg-[rgba(11,18,32,0.4)]"
            onClick={() => {
              setPilotNoticeOpen(false);
              setPilotNoticeSeen(true);
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pilot-notice-title"
            className="relative z-[1] w-full max-w-[420px] rounded-[16px] bg-white p-6 shadow-[0_20px_60px_rgba(15,23,42,0.25)]"
          >
            <h2
              id="pilot-notice-title"
              className="m-0 text-[20px] font-semibold tracking-[-0.02em] text-gitter-ink"
            >
              Pilot survey
            </h2>
            <p className="mt-2 mb-0 text-[15px] leading-6 text-gitter-muted-2">
              This is a pilot run. Your answers help the research team check that the survey
              works as expected.
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => {
                setPilotNoticeOpen(false);
                setPilotNoticeSeen(true);
              }}
              className="mt-5 h-11 w-full rounded-[10px] bg-gitter-blue text-[15px] font-medium text-white hover:bg-gitter-blue-hover"
            >
              Continue
            </button>
          </div>
        </div>
      ) : null}
      {welcomeBackOpen && (step === "questions" || step === "review") ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
          <button
            type="button"
            aria-label="Dismiss welcome back"
            className="absolute inset-0 bg-[rgba(11,18,32,0.4)]"
            onClick={() => setWelcomeBackOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="welcome-back-title"
            className="relative z-[1] w-full max-w-[420px] rounded-[16px] bg-white p-6 shadow-[0_20px_60px_rgba(15,23,42,0.25)]"
          >
            <h2
              id="welcome-back-title"
              className="m-0 text-[20px] font-semibold tracking-[-0.02em] text-gitter-ink"
            >
              Welcome back
            </h2>
            <p className="mt-2 mb-0 text-[15px] leading-6 text-gitter-muted-2">
              {surveyUpdatedNotice
                ? "The survey was updated since your last visit. Your previous answers were restored where possible."
                : "Your previous answers were restored. You can continue where you left off."}
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => setWelcomeBackOpen(false)}
              className="mt-5 h-11 w-full rounded-[10px] bg-gitter-blue text-[15px] font-medium text-white hover:bg-gitter-blue-hover"
            >
              Continue
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
