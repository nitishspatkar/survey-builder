"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { QuestionBranching, QuestionType } from "@/lib/survey/branching";
import type {
  SurveyLayoutItem,
  SurveyQuestion,
  SurveySection,
} from "@/lib/survey/catalog";
import {
  allocateSectionId,
  applyLayoutToQuestions,
  moveLayoutItem,
  moveLayoutSectionBlock,
  snapSectionDropIndex,
} from "@/lib/survey/layout";
import { createEmptyQuestion, createToggleQuestion } from "@/lib/survey/survey-draft";
import { MarkdownToolbarField } from "@/components/markdown/markdown-toolbar-field";
import type { SurveyQuestion as EditableSurveyQuestion } from "@/lib/survey/catalog";

type EditCanvasProps = {
  title: string;
  description: string;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  questions: SurveyQuestion[];
  sections: SurveySection[];
  layout: SurveyLayoutItem[];
  issueQuestionIds: Set<string>;
  openQuestionId: string | null;
  onOpenQuestionIdChange: (id: string | null) => void;
  onStructureChange: (
    questions: SurveyQuestion[],
    layout: SurveyLayoutItem[],
    options?: {
      focusQuestionId?: string | null;
      sections?: SurveySection[];
      branching?: QuestionBranching[];
    },
  ) => void;
  onSectionsChange: (sections: SurveySection[]) => void;
  onOpenLogic: (questionId: string) => void;
  onReviewLogic: () => void;
  branchingIssueCount: number;
  readOnly?: boolean;
  renderQuestionCard: (args: {
    question: SurveyQuestion;
    index: number;
    needsAttention: boolean;
  }) => ReactNode;
};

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

const DRAG_MIME = "application/x-gitter-layout";
const OUTLINE_WIDTH_KEY = "gitter.edit-outline-width";
const OUTLINE_WIDTH_DEFAULT = 268;
const OUTLINE_WIDTH_MIN = 200;
const OUTLINE_WIDTH_MAX = 480;

function clampOutlineWidth(value: number): number {
  return Math.min(OUTLINE_WIDTH_MAX, Math.max(OUTLINE_WIDTH_MIN, Math.round(value)));
}

function readStoredOutlineWidth(): number {
  if (typeof window === "undefined") {
    return OUTLINE_WIDTH_DEFAULT;
  }
  try {
    const raw = window.localStorage.getItem(OUTLINE_WIDTH_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed)) {
      return clampOutlineWidth(parsed);
    }
  } catch {
    // Ignore storage errors (private mode, blocked storage, etc.).
  }
  return OUTLINE_WIDTH_DEFAULT;
}

type DragPayload = {
  kind: "section" | "question";
  id: string;
  fromIndex: number;
};

function DropLine({
  active,
  dragging,
  onDragOver,
  onDrop,
}: {
  active: boolean;
  dragging: boolean;
  onDragOver: () => void;
  onDrop: () => void;
}) {
  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        onDragOver();
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDrop();
      }}
      className={`relative transition-[height,background-color] ${
        dragging ? "h-8" : "h-3"
      } ${active ? "bg-gitter-blue/15" : ""}`}
    >
      {active ? (
        <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-gitter-blue" />
      ) : null}
    </div>
  );
}

function parseDragPayload(event: DragEvent): DragPayload | null {
  const raw =
    event.dataTransfer.getData(DRAG_MIME) ||
    event.dataTransfer.getData("text/plain");
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as DragPayload;
    if (
      (parsed.kind === "section" || parsed.kind === "question") &&
      typeof parsed.id === "string" &&
      typeof parsed.fromIndex === "number"
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function EditCanvas({
  title,
  description,
  onTitleChange,
  onDescriptionChange,
  questions,
  sections,
  layout,
  issueQuestionIds,
  openQuestionId,
  onOpenQuestionIdChange,
  onStructureChange,
  onSectionsChange,
  onReviewLogic,
  branchingIssueCount,
  readOnly = false,
  renderQuestionCard,
}: EditCanvasProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [addTargetSectionId, setAddTargetSectionId] = useState<string | null>(null);
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [outlineWidth, setOutlineWidth] = useState(OUTLINE_WIDTH_DEFAULT);
  const [outlineResizing, setOutlineResizing] = useState(false);
  const dragRef = useRef<DragPayload | null>(null);
  const collapseInitRef = useRef(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  const outlineWidthRef = useRef(outlineWidth);
  outlineWidthRef.current = outlineWidth;
  const outlineResizeRef = useRef<{ startX: number; startWidth: number } | null>(
    null,
  );
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollQuestionIdRef = useRef<string | null>(null);

  useEffect(() => {
    setOutlineWidth(readStoredOutlineWidth());
  }, []);

  useEffect(() => {
    if (!outlineResizing) {
      return;
    }
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onPointerMove = (event: PointerEvent) => {
      const origin = outlineResizeRef.current;
      if (!origin) {
        return;
      }
      setOutlineWidth(
        clampOutlineWidth(origin.startWidth + (event.clientX - origin.startX)),
      );
    };
    const onPointerUp = () => {
      outlineResizeRef.current = null;
      setOutlineResizing(false);
      try {
        window.localStorage.setItem(
          OUTLINE_WIDTH_KEY,
          String(outlineWidthRef.current),
        );
      } catch {
        // Ignore storage errors.
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [outlineResizing]);

  const persistOutlineWidth = (width: number) => {
    try {
      window.localStorage.setItem(OUTLINE_WIDTH_KEY, String(width));
    } catch {
      // Ignore storage errors.
    }
  };

  const startOutlineResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    outlineResizeRef.current = {
      startX: event.clientX,
      startWidth: outlineWidthRef.current,
    };
    setOutlineResizing(true);
  };

  const sectionIdsInLayout = useMemo(
    () =>
      layout
        .filter((item) => item.type === "section")
        .map((item) => item.id),
    [layout],
  );

  useEffect(() => {
    setCollapsedSectionIds((prev) => {
      if (sectionIdsInLayout.length === 0) {
        return prev.size === 0 ? prev : new Set();
      }
      const next = new Set<string>();
      if (!collapseInitRef.current) {
        collapseInitRef.current = true;
        sectionIdsInLayout.forEach((id, index) => {
          if (index > 0) next.add(id);
        });
        return next;
      }
      for (const id of sectionIdsInLayout) {
        if (prev.has(id)) {
          next.add(id);
        } else {
          // Newly added sections start collapsed.
          next.add(id);
        }
      }
      return next;
    });
  }, [sectionIdsInLayout]);

  useEffect(() => {
    if (!openQuestionId) return;
    let activeSection: string | null = null;
    for (const item of layout) {
      if (item.type === "section") {
        activeSection = item.id;
        continue;
      }
      if (item.id !== openQuestionId || !activeSection) continue;
      setCollapsedSectionIds((prev) => {
        if (!prev.has(activeSection!)) return prev;
        const next = new Set(prev);
        next.delete(activeSection!);
        return next;
      });
      break;
    }
  }, [openQuestionId, layout]);

  useEffect(() => {
    const questionId = pendingScrollQuestionIdRef.current;
    if (!questionId || openQuestionId !== questionId) {
      return;
    }
    if (!scrollCanvasToQuestion(questionId)) {
      return;
    }
    pendingScrollQuestionIdRef.current = null;
  }, [openQuestionId, collapsedSectionIds, layout]);

  const scrollCanvasToQuestion = (questionId: string) => {
    const canvas = canvasRef.current;
    const node = document.getElementById(`editor-question-${questionId}`);
    if (!canvas || !node) {
      return false;
    }
    const canvasRect = canvas.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const nextTop = canvas.scrollTop + (nodeRect.top - canvasRect.top) - 16;
    canvas.scrollTo({ top: Math.max(0, nextTop), behavior: "smooth" });
    return true;
  };

  const toggleSectionCollapsed = (sectionId: string) => {
    setCollapsedSectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  };

  const collapseAllSections = () => {
    setCollapsedSectionIds(new Set(sectionIdsInLayout));
  };

  const expandAllSections = () => {
    setCollapsedSectionIds(new Set());
  };

  const questionIndex = useMemo(() => {
    const map = new Map<string, number>();
    questions.forEach((question, index) => map.set(question.id, index));
    return map;
  }, [questions]);

  const sectionById = useMemo(
    () => new Map(sections.map((section) => [section.id, section])),
    [sections],
  );

  const nextQuestionId = useMemo(() => {
    let index = questions.length + 1;
    while (questions.some((question) => question.id === `q${index}`)) {
      index += 1;
    }
    return `q${index}`;
  }, [questions]);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 2200);
  };

  const closeAddPicker = () => {
    setAddOpen(false);
    setAddTargetSectionId(null);
  };

  useEffect(() => {
    if (!addOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeAddPicker();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [addOpen]);

  const commitLayout = (nextLayout: SurveyLayoutItem[]) => {
    onStructureChange(
      applyLayoutToQuestions(questionsRef.current, nextLayout),
      nextLayout,
    );
  };

  const insertAt = (index: number, item: SurveyLayoutItem) => {
    const next = [...layoutRef.current];
    next.splice(index, 0, item);
    commitLayout(next);
  };

  const insertQuestion = (
    created: EditableSurveyQuestion,
    sectionId?: string,
  ) => {
    const withSection = sectionId ? { ...created, sectionId } : created;
    const item: SurveyLayoutItem = { type: "question", id: created.id };
    const nextQuestions = [...questions, withSection];
    const nextLayout = [...layout];

    if (sectionId) {
      let insert = nextLayout.findIndex(
        (entry) => entry.type === "section" && entry.id === sectionId,
      );
      if (insert < 0) {
        nextLayout.push({ type: "section", id: sectionId }, item);
      } else {
        insert += 1;
        while (insert < nextLayout.length && nextLayout[insert].type === "question") {
          insert += 1;
        }
        nextLayout.splice(insert, 0, item);
      }
    } else {
      nextLayout.push(item);
    }

    onStructureChange(applyLayoutToQuestions(nextQuestions, nextLayout), nextLayout, {
      focusQuestionId: created.id,
    });
    closeAddPicker();
    showToast("Question added — edit it, then click Done.");
  };

  const addQuestion = (type: QuestionType, sectionId?: string) => {
    insertQuestion(createEmptyQuestion(type, nextQuestionId), sectionId);
  };

  const addToggleQuestion = (sectionId?: string) => {
    insertQuestion(createToggleQuestion(nextQuestionId), sectionId);
  };

  const addSection = () => {
    const id = allocateSectionId(sections);
    const section: SurveySection = { id, title: "New section" };
    onSectionsChange([...sections, section]);
    // Always append at the bottom — the add control lives there.
    insertAt(layoutRef.current.length, { type: "section", id });
    showToast("Section added at the bottom. Drag questions under it, or use + Add question.");
  };

  const removeSection = (sectionId: string) => {
    const nextSections = sections.filter((section) => section.id !== sectionId);
    const nextLayout = layout.filter(
      (item) => !(item.type === "section" && item.id === sectionId),
    );
    onStructureChange(
      applyLayoutToQuestions(questionsRef.current, nextLayout),
      nextLayout,
      { sections: nextSections },
    );
  };

  const onDragStart = (
    event: DragEvent<HTMLElement>,
    payload: DragPayload,
  ) => {
    dragRef.current = payload;
    setDragging(payload);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
    event.dataTransfer.setData("text/plain", JSON.stringify(payload));
  };

  const clearDrag = () => {
    dragRef.current = null;
    setDragging(null);
    setDropIndex(null);
  };

  const resolvePayload = (event?: DragEvent): DragPayload | null => {
    if (dragRef.current) {
      return dragRef.current;
    }
    if (event) {
      return parseDragPayload(event);
    }
    return null;
  };

  const resolveDropIndex = (rawToIndex: number, kind: DragPayload["kind"]) => {
    if (kind === "section") {
      return snapSectionDropIndex(layoutRef.current, rawToIndex);
    }
    return rawToIndex;
  };

  const previewDropAt = (rawToIndex: number) => {
    const kind = dragging?.kind ?? dragRef.current?.kind ?? "question";
    setDropIndex(resolveDropIndex(rawToIndex, kind));
  };

  const handleDropAt = (toIndex: number, event?: DragEvent) => {
    const payload = resolvePayload(event);
    if (!payload) {
      clearDrag();
      return;
    }
    const currentLayout = layoutRef.current;
    const fromIndex = currentLayout.findIndex(
      (item) => item.type === payload.kind && item.id === payload.id,
    );
    if (fromIndex < 0) {
      clearDrag();
      return;
    }
    const targetIndex = resolveDropIndex(toIndex, payload.kind);
    const nextLayout =
      payload.kind === "section"
        ? moveLayoutSectionBlock(currentLayout, fromIndex, targetIndex)
        : moveLayoutItem(currentLayout, fromIndex, targetIndex);
    if (nextLayout !== currentLayout) {
      commitLayout(nextLayout);
      showToast(
        payload.kind === "section" ? "Section moved." : "Question moved.",
      );
    }
    clearDrag();
  };

  const dropOnItem = (
    event: DragEvent<HTMLElement>,
    index: number,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const before = event.clientY < rect.top + rect.height / 2;
    handleDropAt(before ? index : index + 1, event);
  };

  const dragOverItem = (
    event: DragEvent<HTMLElement>,
    index: number,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    const rect = event.currentTarget.getBoundingClientRect();
    const before = event.clientY < rect.top + rect.height / 2;
    const raw = before ? index : index + 1;
    const kind = dragging?.kind ?? dragRef.current?.kind ?? "question";
    setDropIndex(resolveDropIndex(raw, kind));
  };

  const questionsInSection = (sectionId: string): string[] => {
    const ids: string[] = [];
    let active = false;
    for (const item of layout) {
      if (item.type === "section") {
        active = item.id === sectionId;
        continue;
      }
      if (active) {
        ids.push(item.id);
      }
    }
    return ids;
  };

  const isDragging = dragging != null;

  return (
    <div className="flex min-h-0 flex-1">
      <aside
        style={{ width: outlineWidth }}
        className="relative flex shrink-0 flex-col gap-0.5 overflow-auto border-r border-gitter-line bg-white px-3 py-5"
      >
        <div className="px-2.5 pb-2.5 text-xs font-medium uppercase tracking-[0.04em] text-gitter-muted">
          Outline
        </div>
        {layout.length === 0 ? (
          <p className="px-2.5 text-[13px] leading-5 text-gitter-muted">
            Add a section or question to start building.
          </p>
        ) : null}
        {(() => {
          let outlineSection: string | null = null;
          return layout.map((item) => {
            if (item.type === "section") {
              outlineSection = item.id;
              const collapsed = collapsedSectionIds.has(item.id);
              const count = questionsInSection(item.id).length;
              return (
                <button
                  key={`outline-${item.id}`}
                  type="button"
                  onClick={() => toggleSectionCollapsed(item.id)}
                  className="flex w-full items-center gap-1.5 px-2.5 py-2 text-left text-[12px] font-semibold uppercase tracking-[0.04em] text-gitter-muted-2 hover:bg-[#f1f5f9]"
                  aria-expanded={!collapsed}
                >
                  <span className="inline-block w-3 text-[10px] text-gitter-muted" aria-hidden>
                    {collapsed ? "▸" : "▾"}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {sectionById.get(item.id)?.title || "Untitled section"}
                  </span>
                  <span className="font-mono text-[10px] font-normal normal-case tracking-normal text-gitter-muted">
                    {count}
                  </span>
                </button>
              );
            }
            if (outlineSection && collapsedSectionIds.has(outlineSection)) {
              return null;
            }
            return (
              <button
                key={`outline-q-${item.id}`}
                type="button"
                onClick={() => {
                  pendingScrollQuestionIdRef.current = item.id;
                  onOpenQuestionIdChange(item.id);
                  window.requestAnimationFrame(() => {
                    if (pendingScrollQuestionIdRef.current !== item.id) {
                      return;
                    }
                    if (scrollCanvasToQuestion(item.id)) {
                      pendingScrollQuestionIdRef.current = null;
                    }
                  });
                }}
                className={`flex items-baseline gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] text-gitter-ink-soft hover:bg-[#f1f5f9] ${
                  openQuestionId === item.id ? "bg-[#f1f5f9]" : "bg-transparent"
                }`}
              >
                <span className="min-w-7 font-mono text-xs text-gitter-blue">{item.id}</span>
                <span className="min-w-0 flex-1 truncate">
                  {questions.find((question) => question.id === item.id)?.prompt ??
                    "Question"}
                </span>
                {issueQuestionIds.has(item.id) ? (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-[#c0352b]"
                    title="Needs attention"
                  />
                ) : null}
              </button>
            );
          });
        })()}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize outline"
          aria-valuemin={OUTLINE_WIDTH_MIN}
          aria-valuemax={OUTLINE_WIDTH_MAX}
          aria-valuenow={outlineWidth}
          tabIndex={0}
          onPointerDown={startOutlineResize}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              const next = clampOutlineWidth(outlineWidth - 16);
              setOutlineWidth(next);
              persistOutlineWidth(next);
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              const next = clampOutlineWidth(outlineWidth + 16);
              setOutlineWidth(next);
              persistOutlineWidth(next);
            }
          }}
          className={`absolute inset-y-0 right-0 z-10 w-1.5 translate-x-1/2 cursor-col-resize touch-none ${
            outlineResizing ? "bg-gitter-blue/40" : "bg-transparent hover:bg-gitter-blue/25"
          }`}
        />
      </aside>

      <div
        ref={canvasRef}
        className={`flex-1 overflow-auto bg-gitter-canvas px-8 py-10 pb-40 ${
          outlineResizing ? "select-none" : ""
        }`}
      >
        <div className="mx-auto flex max-w-[760px] flex-col gap-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[#d7e3ff] bg-[#f3f7ff] px-4 py-3 text-[13.5px] leading-5 text-gitter-blue-hover">
            <span>
              Tip: create a section, then drag questions under its header — or use{" "}
              <b>Add question here</b> on the section. Collapse sections to keep long
              instruments manageable.
            </span>
            {sectionIdsInLayout.length > 0 ? (
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={collapseAllSections}
                  className="h-8 rounded-lg px-2.5 text-[12.5px] font-medium text-gitter-blue-hover hover:bg-white/70"
                >
                  Collapse all
                </button>
                <button
                  type="button"
                  onClick={expandAllSections}
                  className="h-8 rounded-lg px-2.5 text-[12.5px] font-medium text-gitter-blue-hover hover:bg-white/70"
                >
                  Expand all
                </button>
              </span>
            ) : null}
          </div>

          <div className="mb-2 flex flex-col gap-3 rounded-[14px] border border-gitter-line bg-white p-8">
            <input
              value={title}
              onChange={(event) => onTitleChange(event.target.value)}
              aria-label="Survey title"
              disabled={readOnly}
              className="w-full border-0 p-1 text-[28px] font-semibold tracking-[-0.02em] text-gitter-ink outline-none disabled:bg-transparent"
            />
            <MarkdownToolbarField
              value={description}
              onChange={onDescriptionChange}
              rows={5}
              ariaLabel="Introduction"
              placeholder="Introduction shown to participants"
              disabled={readOnly}
              textareaClassName="w-full resize-y border-0 bg-transparent px-1 py-1 text-[15px] leading-6 text-gitter-muted-2 outline-none disabled:bg-transparent"
            />
          </div>

          {branchingIssueCount > 0 ? (
            <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-[#f3dca8] bg-[#fff7e6] px-4 py-3 text-sm text-[#7a4a00]">
              <span>
                {branchingIssueCount} logic issue
                {branchingIssueCount === 1 ? "" : "s"} need attention.
              </span>
              <button
                type="button"
                onClick={onReviewLogic}
                className="font-semibold underline"
              >
                Review in logic map
              </button>
            </div>
          ) : null}

          <DropLine
            active={dropIndex === 0}
            dragging={isDragging}
            onDragOver={() => previewDropAt(0)}
            onDrop={() => handleDropAt(0)}
          />

          {(() => {
            let activeSectionId: string | null = null;
            return layout.map((item, index) => {
            if (item.type === "section") {
              activeSectionId = item.id;
              const section = sectionById.get(item.id);
              const childIds = questionsInSection(item.id);
              const collapsed = collapsedSectionIds.has(item.id);
              // After header (insert into section) vs after whole block (collapsed /
              // section-block moves — questions aren't rendered while collapsed).
              const afterSectionDropIndex = collapsed
                ? index + 1 + childIds.length
                : index + 1;
              return (
                <div key={`section-${item.id}`} className="flex flex-col gap-2">
                  <div
                    onDragOver={(event) => dragOverItem(event, index)}
                    onDrop={(event) => dropOnItem(event, index)}
                    className={`rounded-[14px] border border-[#d7e3f4] bg-gradient-to-b from-[#f5f8fd] to-[#eef3fa] px-4 py-3.5 ${
                      dragging?.id === item.id ? "opacity-50" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSectionCollapsed(item.id)}
                        aria-expanded={!collapsed}
                        aria-label={collapsed ? "Expand section" : "Collapse section"}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gitter-muted hover:bg-white/70"
                      >
                        <span aria-hidden className="text-[12px]">
                          {collapsed ? "▸" : "▾"}
                        </span>
                      </button>
                      {!readOnly ? (
                        <span
                          draggable
                          onDragStart={(event) =>
                            onDragStart(event, {
                              kind: "section",
                              id: item.id,
                              fromIndex: index,
                            })
                          }
                          onDragEnd={clearDrag}
                          aria-hidden
                          className="cursor-grab select-none px-1 text-gitter-muted active:cursor-grabbing"
                          title="Drag section"
                        >
                          ⋮⋮
                        </span>
                      ) : null}
                      <input
                        value={section?.title ?? ""}
                        onChange={(event) =>
                          onSectionsChange(
                            sections.map((entry) =>
                              entry.id === item.id
                                ? { ...entry, title: event.target.value }
                                : entry,
                            ),
                          )
                        }
                        aria-label="Section title"
                        placeholder="Section title"
                        disabled={readOnly}
                        className="flex-1 border-0 bg-transparent py-1 text-[13px] font-semibold uppercase tracking-[0.04em] text-gitter-ink-soft outline-none disabled:opacity-80"
                      />
                      {!readOnly ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setCollapsedSectionIds((prev) => {
                                if (!prev.has(item.id)) return prev;
                                const next = new Set(prev);
                                next.delete(item.id);
                                return next;
                              });
                              setAddTargetSectionId(item.id);
                              setAddOpen(true);
                            }}
                            className="h-8 rounded-lg px-2.5 text-[13px] font-medium text-gitter-blue-hover hover:bg-gitter-blue-soft"
                          >
                            + Add question
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSection(item.id)}
                            className="h-8 rounded-lg px-2.5 text-[13px] text-gitter-muted hover:bg-[#e8edf4]"
                          >
                            Remove
                          </button>
                        </>
                      ) : null}
                    </div>
                    {!collapsed ? (
                      <div className="mt-2 flex flex-col gap-2">
                        <MarkdownToolbarField
                          value={section?.description ?? ""}
                          onChange={(next) =>
                            onSectionsChange(
                              sections.map((entry) =>
                                entry.id === item.id
                                  ? {
                                      ...entry,
                                      description: next || undefined,
                                    }
                                  : entry,
                              ),
                            )
                          }
                          ariaLabel="Section description"
                          placeholder="Optional description — what this section is about"
                          disabled={readOnly}
                          rows={3}
                          textareaClassName="w-full resize-y rounded-[10px] border border-[#d7e3f4] bg-white/80 px-3 py-2 text-[13.5px] leading-5 text-gitter-ink-soft outline-none focus:border-gitter-blue disabled:opacity-80"
                        />
                        <label className="flex flex-wrap items-center gap-2 text-[12.5px] text-gitter-muted">
                          <span className="font-medium text-gitter-ink-soft">Question reveal</span>
                          <select
                            value={section?.reveal ?? "inherit"}
                            disabled={readOnly}
                            onChange={(event) =>
                              onSectionsChange(
                                sections.map((entry) =>
                                  entry.id === item.id
                                    ? {
                                        ...entry,
                                        reveal: event.target.value as
                                          | "inherit"
                                          | "all"
                                          | "progressive",
                                      }
                                    : entry,
                                ),
                              )
                            }
                            className="rounded-lg border border-[#d7e3f4] bg-white px-2 py-1.5 text-[12.5px] text-gitter-ink-soft outline-none focus:border-gitter-blue disabled:opacity-80"
                            aria-label="Section question reveal"
                          >
                            <option value="inherit">Use survey default</option>
                            <option value="progressive">
                              Progressive (one after another)
                            </option>
                            <option value="all">Show all at once</option>
                          </select>
                        </label>
                      </div>
                    ) : null}
                    {collapsed ? (
                      <button
                        type="button"
                        onClick={() => toggleSectionCollapsed(item.id)}
                        className="mt-2 text-left text-[12.5px] text-gitter-muted hover:text-gitter-blue-hover"
                      >
                        {childIds.length} question{childIds.length === 1 ? "" : "s"} ·
                        click to expand
                      </button>
                    ) : childIds.length === 0 ? (
                      <div
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          event.dataTransfer.dropEffect = "move";
                          previewDropAt(index + 1);
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          handleDropAt(index + 1, event);
                        }}
                        className="mt-3 rounded-[10px] border border-dashed border-[#9fb4e8] bg-gitter-blue-soft/40 px-4 py-5 text-center text-[13.5px] text-gitter-blue-hover"
                      >
                        Drop questions here to put them in this section
                      </div>
                    ) : (
                      <p className="mt-2 text-[12.5px] text-gitter-muted">
                        {childIds.length} question{childIds.length === 1 ? "" : "s"} in
                        this section · drag questions to reorder
                      </p>
                    )}
                  </div>
                  <DropLine
                    active={dropIndex === afterSectionDropIndex}
                    dragging={isDragging}
                    onDragOver={() => previewDropAt(afterSectionDropIndex)}
                    onDrop={() => handleDropAt(afterSectionDropIndex)}
                  />
                </div>
              );
            }

            if (activeSectionId && collapsedSectionIds.has(activeSectionId)) {
              return null;
            }

            const qIndex = questionIndex.get(item.id) ?? -1;
            const question = questions[qIndex];
            if (!question || qIndex < 0) {
              return null;
            }

            return (
              <div
                key={`question-${item.id}`}
                id={`editor-question-${item.id}`}
                className="flex flex-col gap-2"
              >
                <div
                  onDragOver={(event) => dragOverItem(event, index)}
                  onDrop={(event) => dropOnItem(event, index)}
                  className={`relative ${dragging?.id === item.id ? "opacity-50" : ""}`}
                >
                  {!readOnly ? (
                    <div
                      draggable
                      onDragStart={(event) =>
                        onDragStart(event, {
                          kind: "question",
                          id: item.id,
                          fromIndex: index,
                        })
                      }
                      onDragEnd={clearDrag}
                      className="absolute left-[-28px] top-5 hidden cursor-grab text-gitter-muted active:cursor-grabbing sm:block"
                      title="Drag question"
                      aria-hidden
                    >
                      ⋮⋮
                    </div>
                  ) : null}
                  {renderQuestionCard({
                    question,
                    index: qIndex,
                    needsAttention: issueQuestionIds.has(question.id),
                  })}
                </div>
                {!readOnly ? (
                  <DropLine
                    active={dropIndex === index + 1}
                    dragging={isDragging}
                    onDragOver={() => previewDropAt(index + 1)}
                    onDrop={() => handleDropAt(index + 1)}
                  />
                ) : null}
              </div>
            );
          });
          })()}

          {!readOnly ? (
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setAddTargetSectionId(null);
                  setAddOpen(true);
                }}
                className="h-11 rounded-xl border border-dashed border-[#9fb4e8] bg-white px-5 text-[15px] font-medium text-gitter-blue-hover hover:bg-gitter-blue-soft"
              >
                + Add question
              </button>
              <button
                type="button"
                onClick={() => addSection()}
                className="h-11 rounded-xl border border-dashed border-[#cbd5e1] bg-white px-5 text-[15px] text-gitter-muted-2 hover:bg-[#f1f5f9]"
              >
                + Add section
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {addOpen ? (
        <div className="fixed inset-0 z-[80] flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            aria-label="Dismiss add question"
            className="absolute inset-0 bg-[rgba(11,18,32,0.35)]"
            onClick={closeAddPicker}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-question-title"
            className="relative z-[1] w-full max-w-[420px] rounded-[16px] border border-[#e2e8f0] bg-white p-5 shadow-[0_16px_48px_rgba(15,23,42,0.18)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="add-question-title"
                  className="m-0 text-[17px] font-semibold tracking-[-0.01em] text-gitter-ink"
                >
                  Add question
                </h2>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  {addTargetSectionId
                    ? `Choose a type to add into “${
                        sectionById.get(addTargetSectionId)?.title || "section"
                      }”.`
                    : "Choose a question type to add to the survey."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeAddPicker}
                className="h-8 w-8 shrink-0 rounded-lg text-gitter-muted hover:bg-[#eef2f7]"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => addToggleQuestion(addTargetSectionId ?? undefined)}
                className="rounded-[10px] border border-[#cddcff] bg-gitter-blue-soft/50 px-3 py-3 text-left text-sm font-medium text-gitter-blue-hover hover:border-gitter-blue hover:bg-gitter-blue-soft"
              >
                Toggle (Yes/No)
              </button>
              {QUESTION_TYPES.map((type) => (
                <button
                  key={type.value}
                  type="button"
                  onClick={() =>
                    addQuestion(type.value, addTargetSectionId ?? undefined)
                  }
                  className="rounded-[10px] border border-[#e8edf4] px-3 py-3 text-left text-sm font-medium text-gitter-ink-soft hover:border-[#cddcff] hover:bg-gitter-blue-soft"
                >
                  {type.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={closeAddPicker}
              className="mt-4 h-10 w-full rounded-[10px] border border-[#dbe1ea] bg-white text-sm text-gitter-muted-2 hover:bg-[#f8fafc]"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div
          role="status"
          className="fixed bottom-7 left-1/2 z-[100] max-w-[90vw] -translate-x-1/2 rounded-xl bg-gitter-ink px-5 py-3 text-sm text-white shadow-[0_8px_24px_rgba(15,23,42,0.25)]"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
