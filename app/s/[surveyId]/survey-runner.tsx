"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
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
  evaluateSurveyAccess,
  withSurveySettings,
  type SurveyRecordWithSettings,
} from "@/lib/survey/settings";

type SurveyRunnerProps = {
  survey: SurveyRecord;
  mode: PresentationMode;
  preview: boolean;
  responseCount?: number;
  backHref?: string;
  backLabel?: string;
};

type Answers = Record<string, AnswerValue>;
type Step = "gate" | "closed" | "welcome" | "questions" | "review" | "done";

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
}) {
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
    <fieldset className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      <legend className="mb-3.5 w-full p-0">
        <div className="flex flex-col gap-2">
          {sectionTitle ? (
            <div className="text-[13px] font-medium uppercase tracking-[0.04em] text-trellis-blue">
              {sectionTitle}
            </div>
          ) : null}
          <div className="text-[22px] font-semibold tracking-[-0.015em] leading-snug text-trellis-ink">
            <span className="mr-2 font-medium text-[#94a3b8]">{indexLabel}</span>
            {question.prompt}
            {question.required ? (
              <span className="ml-1 text-[#c0352b]" title="Required">
                *
              </span>
            ) : null}
          </div>
          {question.description ? (
            <div className="text-[15px] leading-6 text-trellis-muted">{question.description}</div>
          ) : null}
        </div>
      </legend>

      {question.type === "single_choice" ? (
        <div className="flex flex-col gap-2.5">
          {choiceOptions.map((option) => {
            const on = value === option;
            return (
              <label
                key={option}
                className={`flex min-h-14 cursor-pointer items-center gap-3.5 rounded-xl border-[1.5px] px-4 py-3 text-base leading-snug ${
                  on
                    ? "border-trellis-blue bg-trellis-blue-soft"
                    : "border-[#dbe1ea] bg-white"
                }`}
              >
                <input
                  type="radio"
                  name={question.id}
                  checked={on}
                  onChange={() => onChange(option)}
                  className="m-0 h-5 w-5 accent-trellis-blue"
                />
                {option}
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
              className="h-[52px] rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-base outline-none focus:border-trellis-blue focus:outline focus:outline-[3px] focus:outline-trellis-blue-ring"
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
                    ? "border-trellis-blue bg-trellis-blue-soft"
                    : "border-[#dbe1ea] bg-white"
                }`}
              >
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(event) => {
                    const current = Array.isArray(value) ? value : [];
                    onChange(
                      event.target.checked
                        ? [...current, option]
                        : current.filter((item) => item !== option),
                    );
                  }}
                  className="m-0 h-5 w-5 accent-trellis-blue"
                />
                {option}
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
              className="h-[52px] rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-base outline-none focus:border-trellis-blue focus:outline focus:outline-[3px] focus:outline-trellis-blue-ring"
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
                      ? "border-trellis-blue bg-trellis-blue-soft"
                      : "border-[#dbe1ea] bg-white"
                  }`}
                >
                  <input
                    type="radio"
                    name={question.id}
                    checked={on}
                    onChange={() => onChange(point)}
                    className="m-0 h-[18px] w-[18px] accent-trellis-blue"
                  />
                  {point}
                </label>
              );
            })}
          </div>
          <div className="mt-2.5 flex justify-between gap-3 text-[13.5px] text-trellis-muted">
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
            className="h-14 w-[200px] max-w-full rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-[17px] outline-none focus:border-trellis-blue focus:outline focus:outline-[3px] focus:outline-trellis-blue-ring"
          />
          {question.min !== undefined || question.max !== undefined ? (
            <div className="text-[13.5px] text-trellis-muted">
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
          type="text"
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
          className="h-14 rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-[17px] outline-none focus:border-trellis-blue focus:outline focus:outline-[3px] focus:outline-trellis-blue-ring"
        />
      ) : null}

      {question.type === "long_text" ? (
        <textarea
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
          rows={5}
          className="rounded-xl border-[1.5px] border-[#cbd5e1] px-4 py-3.5 text-[17px] leading-6 outline-none focus:border-trellis-blue focus:outline focus:outline-[3px] focus:outline-trellis-blue-ring"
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
                <span className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-trellis-blue-soft text-[13px] font-semibold text-trellis-blue-hover">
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
                  className="h-11 w-11 rounded-[10px] text-lg text-trellis-muted-2 hover:bg-[#eef2f7] disabled:opacity-40"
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
                  className="h-11 w-11 rounded-[10px] text-lg text-trellis-muted-2 hover:bg-[#eef2f7] disabled:opacity-40"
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
              className="mt-1 h-11 self-start rounded-xl border border-[#cddcff] bg-trellis-blue-soft px-4 text-sm font-medium text-trellis-blue-hover"
            >
              Keep this order
            </button>
          ) : (
            <div className="text-[13.5px] text-trellis-ok">Order confirmed</div>
          )}
        </div>
      ) : null}

      {question.type === "matrix" ? (
        <div className="overflow-x-auto rounded-xl border-[1.5px] border-[#e2e8f0] bg-white">
          <table className="min-w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="px-4 py-3 text-left font-medium text-trellis-muted" />
                {question.columns.map((column) => (
                  <th
                    key={column}
                    className="px-2 py-3 text-center text-[13px] font-medium text-trellis-muted"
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
                    <td className="border-t border-trellis-line-soft px-4 py-2 text-[15px]">
                      {row}
                    </td>
                    {question.columns.map((column) => (
                      <td
                        key={column}
                        className="border-t border-trellis-line-soft px-2 py-2 text-center"
                      >
                        <input
                          type="radio"
                          name={`${question.id}:${row}`}
                          checked={matrixValue[row] === column}
                          onChange={() => onChange({ ...matrixValue, [row]: column })}
                          className="m-0 h-5 w-5 accent-trellis-blue"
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

      {error ? (
        <div role="alert" className="flex items-center gap-2 text-[14.5px] text-trellis-danger">
          <span className="h-1.5 w-1.5 rounded-full bg-[#c0352b]" />
          {error}
        </div>
      ) : null}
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
}: SurveyRunnerProps) {
  const survey = withSurveySettings(rawSurvey) as SurveyRecordWithSettings;
  const access = evaluateSurveyAccess({
    status: survey.status,
    settings: survey.settings,
    responseCount,
  });

  const needsPassword = Boolean(survey.settings.accessPassword.trim()) && !preview;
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
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [activeMode, setActiveMode] = useState<PresentationMode>(mode);
  const [honeypot, setHoneypot] = useState("");
  const [rankingConfirmed, setRankingConfirmed] = useState<Record<string, boolean>>({});

  const branchingSurvey: SurveyDefinition = useMemo(
    () => toBranchingSurveyDefinition(survey),
    [survey],
  );

  const visibleIds = useMemo(
    () => computeVisibleQuestionIds(survey, answers),
    [survey, answers],
  );
  const visibleQuestions = useMemo(
    () => survey.questions.filter((question) => visibleIds.includes(question.id)),
    [survey.questions, visibleIds],
  );

  const currentQuestion =
    survey.questions.find((question) => question.id === currentId) ?? null;

  const minutes = Math.max(2, Math.round(survey.questions.length * 0.5));
  const answeredCount = visibleQuestions.filter((question) => {
    const value = answers[question.id];
    if (value == null) return false;
    if (typeof value === "string") return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "object") return Object.keys(value).length > 0;
    return true;
  }).length;
  const singlePathIndex =
    activeMode === "single" && currentId
      ? Math.max(0, visibleIds.indexOf(currentId))
      : activeMode === "single" && step === "review"
        ? Math.max(0, visibleQuestions.length - 1)
        : 0;
  const progressPct =
    visibleQuestions.length === 0
      ? 0
      : activeMode === "single"
        ? Math.round(((singlePathIndex + 1) / visibleQuestions.length) * 100)
        : Math.round((answeredCount / visibleQuestions.length) * 100);

  const sectionTitleFor = (question: SurveyQuestion): string | undefined => {
    if (!question.sectionId) {
      return undefined;
    }
    return survey.sections?.find((section) => section.id === question.sectionId)?.title;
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

  const startSurvey = () => {
    if (!agreed) {
      return;
    }
    setStep("questions");
    if (activeMode === "single") {
      setCurrentId(survey.questions[0]?.id ?? null);
      setHistory([]);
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
    setStep("welcome");
  };

  const submitSurvey = async () => {
    if (
      activeMode === "all" &&
      !ensureRankingConfirmed(visibleQuestions.map((question) => question.id))
    ) {
      setStep("questions");
      return;
    }
    const validation = validateSurveyAnswers(survey, answers, activeMode);
    if (!validation.ok) {
      setErrors(validation.errors);
      setSubmitMessage("Please fix the highlighted questions before submitting.");
      if (activeMode === "all") {
        setStep("questions");
      }
      return;
    }

    setSubmitting(true);
    setSubmitMessage(null);
    try {
      const response = await fetch(`/api/surveys/${survey.id}/responses`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          answers,
          mode: activeMode,
          preview,
          website: honeypot,
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setSubmitMessage(payload.message ?? "Submission failed.");
      } else {
        setStep("done");
      }
    } catch {
      setSubmitMessage("Submission failed due to a network/server error.");
    } finally {
      setSubmitting(false);
    }
  };

  const shellWidth = device === "mobile" ? "max-w-[390px]" : "max-w-[920px]";

  return (
    <div
      className={`flex h-screen flex-col ${preview ? "bg-[#e9eef5]" : "bg-[#fbfcfe]"}`}
    >
      {preview ? (
        <div className="flex h-[52px] shrink-0 flex-wrap items-center gap-3.5 bg-trellis-ink px-5 text-[#e2e8f0]">
          <Link
            href={backHref}
            className="rounded-lg px-2.5 py-1.5 text-sm text-[#e2e8f0] no-underline hover:bg-[#1e293b]"
          >
            ← {backLabel}
          </Link>
          <span className="flex-1 text-[13px] text-[#94a3b8]">
            Preview mode · responses are not stored
          </span>
          <div className="flex gap-0.5 rounded-[9px] bg-[#1e293b] p-0.5">
            {(["all", "single"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setActiveMode(item);
                  setStep("welcome");
                  setCurrentId(null);
                  setHistory([]);
                }}
                className={`rounded-[7px] px-3 py-1.5 text-[13px] ${
                  activeMode === item ? "bg-trellis-blue text-white" : "text-white"
                }`}
              >
                {item === "all" ? "All questions" : "One at a time"}
              </button>
            ))}
          </div>
          <div className="flex gap-0.5 rounded-[9px] bg-[#1e293b] p-0.5">
            {(["desktop", "mobile"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setDevice(item)}
                className={`rounded-[7px] px-3 py-1.5 text-[13px] capitalize ${
                  device === item ? "bg-trellis-blue text-white" : "text-white"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setAnswers({});
              setErrors({});
              setAgreed(false);
              setRankingConfirmed({});
              setStep(needsPassword && !preview ? "gate" : "welcome");
              setCurrentId(null);
              setHistory([]);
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
              <span className="mx-auto flex h-[26px] max-w-[460px] flex-1 items-center rounded-[7px] bg-white px-3 font-mono text-[12.5px] text-trellis-muted">
                /s/{survey.id}
              </span>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-auto bg-[#fbfcfe]">
            <div className="mx-auto flex min-h-full max-w-[660px] flex-col px-6 py-10 sm:px-10">
              {step === "gate" ? (
                <div className="my-auto flex flex-col gap-[18px]">
                  <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em]">
                    {survey.title}
                  </h1>
                  <p className="m-0 text-base leading-6 text-trellis-muted-2">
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
                    className="h-[52px] rounded-xl border-[1.5px] border-[#cbd5e1] px-4 text-[17px] outline-none focus:border-trellis-blue focus:outline focus:outline-[3px] focus:outline-trellis-blue-ring"
                  />
                  {passwordError ? (
                    <div className="text-sm text-trellis-danger">That password is not correct.</div>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      if (passwordInput === survey.settings.accessPassword) {
                        setStep("welcome");
                      } else {
                        setPasswordError(true);
                      }
                    }}
                    className="h-[52px] rounded-xl bg-trellis-blue text-base font-medium text-white hover:bg-trellis-blue-hover"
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
                  <p className="m-0 text-base leading-6 text-trellis-muted-2">{access.message}</p>
                </div>
              ) : null}

              {step === "welcome" ? (
                <div className="flex flex-col gap-7">
                  <div className="flex flex-col gap-3.5">
                    <div className="text-[13px] font-medium uppercase tracking-[0.04em] text-trellis-blue">
                      Research study
                    </div>
                    <h1 className="m-0 text-[34px] font-semibold tracking-[-0.025em] leading-[1.15]">
                      {survey.title}
                    </h1>
                    <p className="m-0 whitespace-pre-line text-[17px] leading-[1.65] text-trellis-muted-2">
                      {survey.description}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-5 text-sm text-trellis-muted">
                    <span>About {minutes} minutes</span>
                    <span>
                      {survey.settings.anonymous
                        ? "Anonymous. No IP address or name is stored"
                        : "Responses may be linked to this device"}
                    </span>
                  </div>
                  <div className="flex flex-col gap-3.5 rounded-[14px] bg-[#f3f6fb] p-5">
                    <div className="text-[14.5px] leading-6 text-trellis-ink-soft">
                      {survey.settings.consent}
                    </div>
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] leading-6">
                      <input
                        type="checkbox"
                        checked={agreed}
                        onChange={(event) => setAgreed(event.target.checked)}
                        className="mt-0.5 h-[22px] w-[22px] shrink-0 accent-trellis-blue"
                      />
                      I have read this information and agree to take part.
                    </label>
                    <details className="text-sm text-trellis-muted-2">
                      <summary className="cursor-pointer font-medium text-trellis-blue">
                        How your data is handled
                      </summary>
                      <div className="mt-2 leading-6">{survey.settings.privacy}</div>
                    </details>
                  </div>
                  <button
                    type="button"
                    disabled={!agreed}
                    onClick={startSurvey}
                    className="h-14 rounded-[14px] bg-trellis-blue text-[17px] font-medium text-white hover:bg-trellis-blue-hover disabled:bg-[#94a3b8]"
                  >
                    Start survey
                  </button>
                </div>
              ) : null}

              {step === "questions" ? (
                <div className="flex flex-1 flex-col gap-8">
                  {survey.settings.showProgress ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex justify-between text-[13px] text-trellis-muted">
                        <span>
                          {activeMode === "single" && currentQuestion
                            ? `Question ${singlePathIndex + 1} of ${visibleQuestions.length}`
                            : `${answeredCount} of ${visibleQuestions.length} answered`}
                        </span>
                        <span>{progressPct}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-trellis-line">
                        <div
                          className="h-full rounded-full bg-trellis-blue transition-[width]"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  ) : null}

                  {submitMessage ? (
                    <div
                      role="alert"
                      className="rounded-xl bg-trellis-danger-soft px-4 py-3 text-[14.5px] text-[#8f1d15]"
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
                    visibleQuestions.map((question, index) => {
                      const previous = visibleQuestions[index - 1];
                      const sectionTitle = sectionTitleFor(question);
                      const showSection =
                        Boolean(sectionTitle) &&
                        sectionTitle !==
                          (previous ? sectionTitleFor(previous) : undefined);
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
                          onOtherChange={(value) => handleOtherChange(question.id, value)}
                          rankingConfirmed={Boolean(rankingConfirmed[question.id])}
                          onRankingConfirm={() => {
                            if (!Array.isArray(answers[question.id])) {
                              handleAnswerChange(question.id, question.type === "ranking" ? question.options : []);
                            }
                            setRankingConfirmed((prev) => ({ ...prev, [question.id]: true }));
                          }}
                          sectionTitle={showSection ? sectionTitle : undefined}
                          error={errors[question.id]}
                        />
                      );
                    })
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
                      error={errors[currentQuestion.id]}
                    />
                  ) : null}

                  <div className="mt-auto flex items-center justify-between gap-3 pt-8">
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
                        } else {
                          goToReview();
                        }
                      }}
                      className="h-[52px] rounded-xl bg-trellis-blue px-[30px] text-base font-medium text-white hover:bg-trellis-blue-hover"
                    >
                      {activeMode === "single"
                        ? (() => {
                            if (!currentId) {
                              return "Review";
                            }
                            const peek = resolveNextQuestion(
                              branchingSurvey,
                              currentId,
                              answers,
                            );
                            return peek.endSurvey || !peek.nextQuestionId ? "Review" : "Next";
                          })()
                        : "Review & submit"}
                    </button>
                  </div>
                </div>
              ) : null}

              {step === "review" ? (
                <div className="my-auto flex flex-col gap-5">
                  <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em]">
                    Ready to submit
                  </h1>
                  <p className="m-0 text-[16.5px] leading-[1.65] text-trellis-muted-2">
                    You answered {answeredCount} of {visibleQuestions.length} questions. You can go
                    back to change any answer before submitting.
                  </p>
                  {submitMessage ? (
                    <div className="rounded-xl bg-trellis-danger-soft px-4 py-3 text-sm text-trellis-danger">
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
                      className="h-[52px] rounded-xl bg-trellis-blue px-[30px] text-base font-medium text-white disabled:opacity-60"
                    >
                      {submitting ? "Submitting..." : "Submit responses"}
                    </button>
                  </div>
                </div>
              ) : null}

              {step === "done" ? (
                <div className="my-auto flex flex-col gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-trellis-ok-soft text-[26px] text-[#0f8a5f]">
                    ✓
                  </div>
                  <h1 className="m-0 text-[30px] font-semibold tracking-[-0.02em]">Thank you</h1>
                  <p className="m-0 text-[17px] leading-[1.65] text-trellis-muted-2">
                    {preview
                      ? "Preview submission complete. Nothing was stored as a live response."
                      : "Your responses have been submitted."}
                  </p>
                  <p className="m-0 text-sm text-trellis-muted">You can close this page.</p>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
