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

import {
  EDGE_HUES,
  canRenumberQuestionIds,
  cloneQuestion,
  destinationChipLabel,
  mapQuestionLabel,
  ruleChipLabel,
  shortText,
  structureForEditor,
  typeLabel,
  valueOptionsFor,
  type EditorTab,
  type SaveIssue,
  type TraceAnswers,
} from "./builder-model";
import { QuestionCard } from "./question-card";
import { LogicDrawer } from "./logic-drawer";
import { LogicMapPanel } from "./logic-map-panel";
import { SettingsPanel } from "./settings-panel";
import { PublishPanel } from "./publish-panel";

type SurveyBuilderProps = {
  initialSurvey: SurveyRecord;
  responseCount?: number;
};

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
          ? "The public link thanks visitors, says the survey is closed, and shows saved contact emails. Existing responses are kept."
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
        <LogicMapPanel
          questions={questions}
          mapMeta={mapMeta}
          branching={branching}
          traceOn={traceOn}
          onPath={onPath}
          unreachableIds={unreachableIds}
          sections={sections}
          questionIndexById={questionIndexById}
          openLogic={openLogic}
          branchingIssues={branchingIssues}
          setBranching={setBranching}
          setMessage={setMessage}
          traceSources={traceSources}
          trace={trace}
          setTrace={setTrace}
        />
      ) : null}


      {tab === "set" ? (
        <SettingsPanel
          surveyId={initialSurvey.id}
          settings={settings}
          setSettings={setSettings}
          contactSaveAttempted={contactSaveAttempted}
          saving={saving}
          saveSurvey={saveSurvey}
          setMessage={setMessage}
        />
      ) : null}


      {tab === "pub" ? (
        <PublishPanel
          surveyId={initialSurvey.id}
          status={status}
          publishBannerClass={publishBannerClass}
          publishTextClass={publishTextClass}
          publishHeadline={publishHeadline}
          publishSub={publishSub}
          assertReadyToCollect={assertReadyToCollect}
          saveSurvey={saveSurvey}
          publicSlug={publicSlug}
          setPublicSlug={setPublicSlug}
          suggestedSlug={suggestedSlug}
          normalizedSlugInput={normalizedSlugInput}
          slugProblem={slugProblem}
          slugDirty={slugDirty}
          olderLinks={olderLinks}
          staffTestPath={staffTestPath}
          publicPath={publicPath}
          copied={copied}
          setCopied={setCopied}
          settings={settings}
          setSettings={setSettings}
        />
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
