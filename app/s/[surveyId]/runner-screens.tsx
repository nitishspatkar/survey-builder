"use client";

import type { Dispatch, SetStateAction } from "react";
import {
  resolveNextQuestion,
  type AnswerValue,
  type SurveyDefinition,
} from "@/lib/survey/branching";
import type { PresentationMode, SurveyQuestion } from "@/lib/survey/catalog";
import { validateSurveyAnswers } from "@/lib/survey/runtime";
import {
  gdprNoticeParagraphs,
  screenOutMessageDisplay,
  welcomeScheduleDisplay,
  type SurveyRecordWithSettings,
} from "@/lib/survey/settings";
import {
  CLOSED_SURVEY_PARTICIPATE_PROMPT,
  closedSurveyThankYouMessage,
  isClosedSurveyNotice,
  type ParticipantAccess,
} from "@/lib/survey/participant-access";
import { MarkdownContent } from "@/components/markdown/markdown-content";
import {
  PoweredByGitter,
  SurveyLogoRow,
} from "@/components/survey/branding-chrome";
import type { normalizeSurveyBranding } from "@/lib/survey/branding";
import { QuestionField } from "./question-field";
import type { Answers, SectionGroup, Step } from "./runner-model";

type Branding = ReturnType<typeof normalizeSurveyBranding>;

export function PasswordGateScreen({
  survey,
  passwordInput,
  setPasswordInput,
  passwordError,
  setPasswordError,
  setPasswordUnlocked,
  setStep,
}: {
  survey: SurveyRecordWithSettings;
  passwordInput: string;
  setPasswordInput: Dispatch<SetStateAction<string>>;
  passwordError: boolean;
  setPasswordError: Dispatch<SetStateAction<boolean>>;
  setPasswordUnlocked: Dispatch<SetStateAction<boolean>>;
  setStep: Dispatch<SetStateAction<Step>>;
}) {
  return (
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
  );
}

export function ClosedScreen({
  survey,
  branding,
  staffTest,
  browserAlreadySubmitted,
  access,
}: {
  survey: SurveyRecordWithSettings;
  branding: Branding;
  staffTest: boolean;
  browserAlreadySubmitted: boolean;
  access: ParticipantAccess;
}) {
  const alreadySubmitted =
    !staffTest && survey.status === "open" && browserAlreadySubmitted;
  const thankYouMessage = alreadySubmitted
    ? null
    : closedSurveyThankYouMessage(access.reason, access.message);
  const showClosedThankYou = Boolean(thankYouMessage) && isClosedSurveyNotice(access.reason);
  const contacts = survey.settings.contacts.filter(
    (contact) => contact.name.trim() && contact.email.trim(),
  );

  if (showClosedThankYou && thankYouMessage) {
    return (
                <div className="my-auto flex flex-col gap-4">
                  <SurveyLogoRow surveyId={survey.id} branding={branding} />
                  <h1 className="m-0 text-[30px] font-semibold tracking-[-0.02em]">Thank you</h1>
                  <p className="m-0 text-[17px] font-medium leading-6 text-gitter-ink">
                    {survey.title}
                  </p>
                  <p className="m-0 text-[17px] leading-[1.65] text-gitter-muted-2">
                    {thankYouMessage}
                  </p>
                  {contacts.length > 0 ? (
                    <div className="rounded-[14px] border border-[#e4e9f2] bg-white px-4 py-3.5">
                      <p className="m-0 text-[15px] leading-6 text-gitter-ink">
                        {CLOSED_SURVEY_PARTICIPATE_PROMPT}
                      </p>
                      <ul className="mt-2 mb-0 flex list-none flex-col gap-1.5 p-0 text-[14.5px] leading-6 text-gitter-ink-soft">
                        {contacts.map((contact) => (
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
                  <p className="m-0 text-sm text-gitter-muted">You can close this page.</p>
                  <PoweredByGitter />
                </div>
    );
  }

  return (
                <div className="my-auto flex flex-col gap-3.5">
                  <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em]">
                    {survey.title}
                  </h1>
                  <p className="m-0 text-base leading-6 text-gitter-muted-2">
                    {alreadySubmitted
                      ? "You have already submitted this survey on this browser."
                      : access.message}
                  </p>
                </div>
  );
}

export function WelcomeScreen({
  survey,
  branding,
  preview,
  staffTest,
  agreed,
  setAgreed,
  startSurvey,
}: {
  survey: SurveyRecordWithSettings;
  branding: Branding;
  preview: boolean;
  staffTest: boolean;
  agreed: boolean;
  setAgreed: Dispatch<SetStateAction<boolean>>;
  startSurvey: () => void;
}) {
  const schedule = welcomeScheduleDisplay(
    survey.status,
    survey.settings.openDate,
    survey.settings.closeDate,
  );

  return (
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
                  </div>
                  {survey.settings.estimatedDuration || schedule ? (
                    <div className="flex flex-col gap-2.5">
                      {survey.settings.estimatedDuration ? (
                        <p className="m-0 text-[16px] leading-6 text-gitter-ink">
                          <span className="font-medium">Time required:</span>{" "}
                          {survey.settings.estimatedDuration}
                        </p>
                      ) : null}
                      {schedule ? (
                        <p className="m-0 text-[16px] leading-6 text-gitter-ink">
                          <span className="font-medium">{schedule.label}</span>{" "}
                          {schedule.value}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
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
  );
}

export function QuestionsScreen({
  submitMessage,
  honeypot,
  setHoneypot,
  activeMode,
  sectionGroups,
  visibleQuestions,
  answers,
  handleAnswerChange,
  handleOtherChange,
  rankingConfirmed,
  setRankingConfirmed,
  errors,
  setErrors,
  survey,
  preview,
  staffTest,
  inviteToken,
  currentSection,
  currentQuestion,
  singlePathIndex,
  sectionTitleFor,
  handlePrevious,
  currentId,
  branchingSurvey,
  ensureRankingConfirmed,
  setHistory,
  setCurrentId,
  setStep,
  handleNextSingle,
  handleNextSection,
  goToReview,
  sectionIndex,
  pathSectionGroups,
  endsEarly,
}: {
  submitMessage: string | null;
  honeypot: string;
  setHoneypot: Dispatch<SetStateAction<string>>;
  activeMode: PresentationMode;
  sectionGroups: SectionGroup[];
  visibleQuestions: SurveyQuestion[];
  answers: Answers;
  handleAnswerChange: (questionId: string, value: AnswerValue) => void;
  handleOtherChange: (questionId: string, value: string) => void;
  rankingConfirmed: Record<string, boolean>;
  setRankingConfirmed: Dispatch<SetStateAction<Record<string, boolean>>>;
  errors: Record<string, string>;
  setErrors: Dispatch<SetStateAction<Record<string, string>>>;
  survey: SurveyRecordWithSettings;
  preview: boolean;
  staffTest: boolean;
  inviteToken?: string;
  currentSection: SectionGroup | null;
  currentQuestion: SurveyQuestion | null;
  singlePathIndex: number;
  sectionTitleFor: (question: SurveyQuestion) => string | undefined;
  handlePrevious: () => void;
  currentId: string | null;
  branchingSurvey: SurveyDefinition;
  ensureRankingConfirmed: (questionIds: string[]) => boolean;
  setHistory: Dispatch<SetStateAction<string[]>>;
  setCurrentId: Dispatch<SetStateAction<string | null>>;
  setStep: Dispatch<SetStateAction<Step>>;
  handleNextSingle: () => void;
  handleNextSection: () => void;
  goToReview: () => void;
  sectionIndex: number;
  pathSectionGroups: SectionGroup[];
  endsEarly: boolean;
}) {
  return (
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
                                  <div className="text-[12px] font-semibold tracking-[0.05em] text-gitter-blue">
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
                              <div className="text-[12px] font-semibold tracking-[0.05em] text-gitter-blue">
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
                            goToReview();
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
                              ? endsEarly
                                ? "Finish"
                                : "Ready to submit"
                              : "Next";
                          })()
                        : activeMode === "section"
                          ? sectionIndex >= pathSectionGroups.length - 1
                            ? endsEarly
                              ? "Finish"
                              : "Ready to submit"
                            : "Next section"
                          : "Ready to submit"}
                    </button>
                  </div>
                </div>
  );
}

export function ReviewScreen({
  answeredCount,
  visibleQuestions,
  submitMessage,
  setStep,
  submitting,
  submitSurvey,
  endsEarly,
  screenOutMessage,
}: {
  answeredCount: number;
  visibleQuestions: SurveyQuestion[];
  submitMessage: string | null;
  setStep: Dispatch<SetStateAction<Step>>;
  submitting: boolean;
  submitSurvey: () => Promise<void> | void;
  endsEarly: boolean;
  screenOutMessage: string;
}) {
  return (
                <div className="my-auto flex flex-col gap-5">
                  <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em]">
                    {endsEarly ? "Ready to finish" : "Ready to submit"}
                  </h1>
                  <p className="m-0 text-[16.5px] leading-[1.65] text-gitter-muted-2">
                    {endsEarly
                      ? screenOutMessageDisplay(screenOutMessage)
                      : `You answered ${answeredCount} of ${visibleQuestions.length} questions. You can go back to change any answer before submitting.`}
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
                      {submitting
                        ? "Submitting..."
                        : endsEarly
                          ? "Submit and finish"
                          : "Submit responses"}
                    </button>
                  </div>
                </div>
  );
}

export function DoneScreen({
  survey,
  branding,
  preview,
}: {
  survey: SurveyRecordWithSettings;
  branding: Branding;
  preview: boolean;
}) {
  return (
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
  );
}

export function PilotNoticeDialog({
  setPilotNoticeOpen,
  setPilotNoticeSeen,
}: {
  setPilotNoticeOpen: Dispatch<SetStateAction<boolean>>;
  setPilotNoticeSeen: Dispatch<SetStateAction<boolean>>;
}) {
  return (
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
  );
}

export function ScreenOutDialog({
  message,
  onBack,
  onContinue,
}: {
  message: string;
  onBack: () => void;
  onContinue: () => void;
}) {
  return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
          <button
            type="button"
            aria-label="Go back to the survey"
            className="absolute inset-0 bg-[rgba(11,18,32,0.4)]"
            onClick={onBack}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="screen-out-title"
            className="relative z-[1] w-full max-w-[420px] rounded-[16px] bg-white p-6 shadow-[0_20px_60px_rgba(15,23-42,0.25)]"
          >
            <h2
              id="screen-out-title"
              className="m-0 text-[20px] font-semibold tracking-[-0.02em] text-gitter-ink"
            >
              Finish survey?
            </h2>
            <p className="mt-2 mb-0 text-[15px] leading-6 text-gitter-muted-2">{message}</p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={onBack}
                className="h-11 flex-1 rounded-[10px] border border-[#dbe1ea] bg-white text-[15px] font-medium text-gitter-ink hover:bg-[#f1f5f9]"
              >
                Go back
              </button>
              <button
                type="button"
                autoFocus
                onClick={onContinue}
                className="h-11 flex-1 rounded-[10px] bg-gitter-blue text-[15px] font-medium text-white hover:bg-gitter-blue-hover"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
  );
}

export function WelcomeBackDialog({
  surveyUpdatedNotice,
  setWelcomeBackOpen,
}: {
  surveyUpdatedNotice: boolean;
  setWelcomeBackOpen: Dispatch<SetStateAction<boolean>>;
}) {
  return (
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
  );
}
