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
import {
  computeVisibleQuestionIds,
  surveyEndedByBranching,
  validateSurveyAnswers,
} from "@/lib/survey/runtime";
import {
  gdprNoticeParagraphs,
  screenOutMessageDisplay,
  withSurveySettings,
  type SurveyRecordWithSettings,
} from "@/lib/survey/settings";
import type { ParticipantAccess } from "@/lib/survey/participant-access";
import { isFileUploadAnswer } from "@/lib/survey/uploads/constants";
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
  ClosedScreen,
  DoneScreen,
  PasswordGateScreen,
  PilotNoticeDialog,
  QuestionsScreen,
  ReviewScreen,
  ScreenOutDialog,
  WelcomeBackDialog,
  WelcomeScreen,
} from "./runner-screens";
import {
  groupQuestionsBySection,
  type Answers,
  type SectionGroup,
  type Step,
} from "./runner-model";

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
  const [screenOutConfirmOpen, setScreenOutConfirmOpen] = useState(false);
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
          if (!staffTest) {
            if (survey.status === "open") {
              writeBrowserSubmitted(survey.id);
            }
            setWelcomeBackOpen(false);
            setStep("done");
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
      // Strict Mode remounts this effect; allow the second run to restore.
      draftHydratedRef.current = false;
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
    setScreenOutConfirmOpen(false);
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
    setScreenOutConfirmOpen(false);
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
      if (surveyEndedByBranching(survey, answers)) {
        setScreenOutConfirmOpen(true);
        return;
      }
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
    if (surveyEndedByBranching(survey, answers)) {
      setScreenOutConfirmOpen(true);
      return;
    }
    setStep("review");
  };

  const handlePrevious = () => {
    setScreenOutConfirmOpen(false);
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
      const alreadySaved =
        !staffTest && !payload.ok && /already submitted/i.test(payload.message ?? "");
      if ((!response.ok || !payload.ok) && !alreadySaved) {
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
                <div
                  className={`mx-auto flex w-full flex-col gap-2 ${
                    currentSection?.questions.some((question) => question.type === "matrix")
                      ? "max-w-[880px]"
                      : "max-w-[660px]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 text-[13px] text-gitter-muted">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-gitter-ink">
                        {step === "review"
                          ? surveyEndedByBranching(survey, answers)
                            ? "Ready to finish"
                            : "Ready to submit"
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
              className={`mx-auto flex flex-col px-6 py-10 sm:px-10 ${
                step === "questions" &&
                currentSection?.questions.some((question) => question.type === "matrix")
                  ? "max-w-[880px]"
                  : "max-w-[660px]"
              } ${step === "questions" ? "" : "min-h-full"}`}
            >
              {step === "gate" ? (
                <PasswordGateScreen
                  survey={survey}
                  passwordInput={passwordInput}
                  setPasswordInput={setPasswordInput}
                  passwordError={passwordError}
                  setPasswordError={setPasswordError}
                  setPasswordUnlocked={setPasswordUnlocked}
                  setStep={setStep}
                />
              ) : null}

              {step === "closed" ? (
                <ClosedScreen
                  survey={survey}
                  branding={branding}
                  staffTest={staffTest}
                  browserAlreadySubmitted={browserAlreadySubmitted}
                  access={access}
                />
              ) : null}

              {step === "welcome" ? (
                <WelcomeScreen
                  survey={survey}
                  branding={branding}
                  preview={preview}
                  staffTest={staffTest}
                  agreed={agreed}
                  setAgreed={setAgreed}
                  startSurvey={startSurvey}
                />
              ) : null}

              {step === "questions" ? (
                <QuestionsScreen
                  submitMessage={submitMessage}
                  honeypot={honeypot}
                  setHoneypot={setHoneypot}
                  activeMode={activeMode}
                  sectionGroups={sectionGroups}
                  visibleQuestions={visibleQuestions}
                  answers={answers}
                  handleAnswerChange={handleAnswerChange}
                  handleOtherChange={handleOtherChange}
                  rankingConfirmed={rankingConfirmed}
                  setRankingConfirmed={setRankingConfirmed}
                  errors={errors}
                  setErrors={setErrors}
                  survey={survey}
                  preview={preview}
                  staffTest={staffTest}
                  inviteToken={inviteToken}
                  currentSection={currentSection}
                  currentQuestion={currentQuestion}
                  singlePathIndex={singlePathIndex}
                  sectionTitleFor={sectionTitleFor}
                  handlePrevious={handlePrevious}
                  currentId={currentId}
                  branchingSurvey={branchingSurvey}
                  ensureRankingConfirmed={ensureRankingConfirmed}
                  setHistory={setHistory}
                  setCurrentId={setCurrentId}
                  setStep={setStep}
                  handleNextSingle={handleNextSingle}
                  handleNextSection={handleNextSection}
                  goToReview={goToReview}
                  sectionIndex={sectionIndex}
                  pathSectionGroups={pathSectionGroups}
                  endsEarly={surveyEndedByBranching(survey, answers)}
                />
              ) : null}

              {step === "review" ? (
                <ReviewScreen
                  answeredCount={answeredCount}
                  visibleQuestions={visibleQuestions}
                  submitMessage={submitMessage}
                  setStep={setStep}
                  submitting={submitting}
                  submitSurvey={submitSurvey}
                  endsEarly={surveyEndedByBranching(survey, answers)}
                  screenOutMessage={survey.settings.screenOutMessage}
                />
              ) : null}

              {step === "done" ? (
                <DoneScreen survey={survey} branding={branding} preview={preview} />
              ) : null}
            </div>
          </div>
        </div>
      </div>
      {screenOutConfirmOpen && step === "questions" ? (
        <ScreenOutDialog
          message={screenOutMessageDisplay(survey.settings.screenOutMessage)}
          onBack={() => setScreenOutConfirmOpen(false)}
          onContinue={() => {
            setScreenOutConfirmOpen(false);
            setStep("review");
          }}
        />
      ) : null}
      {pilotNoticeOpen &&
      !welcomeBackOpen &&
      !screenOutConfirmOpen &&
      !preview &&
      survey.status === "pilot" &&
      (step === "questions" || step === "review") ? (
        <PilotNoticeDialog
          setPilotNoticeOpen={setPilotNoticeOpen}
          setPilotNoticeSeen={setPilotNoticeSeen}
        />
      ) : null}
      {welcomeBackOpen && !screenOutConfirmOpen && (step === "questions" || step === "review") ? (
        <WelcomeBackDialog
          surveyUpdatedNotice={surveyUpdatedNotice}
          setWelcomeBackOpen={setWelcomeBackOpen}
        />
      ) : null}
    </div>
  );
}
