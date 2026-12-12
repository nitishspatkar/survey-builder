"use client";

import type { Dispatch, SetStateAction } from "react";
import { validateBranching, type QuestionBranching } from "@/lib/survey/branching";
import type { SurveyQuestion, SurveySection } from "@/lib/survey/catalog";
import {
  destinationChipLabel,
  mapQuestionLabel,
  ruleChipLabel,
  shortText,
  typeLabel,
  valueOptionsFor,
  type TraceAnswers,
} from "./builder-model";

type LogicMapPanelProps = {
  questions: SurveyQuestion[];
  mapMeta: {
    nodeHeight: number;
    edges: Array<{ d: string; color: string; opacity: number }>;
  };
  branching: QuestionBranching[];
  traceOn: boolean;
  onPath: Set<string>;
  unreachableIds: Set<string>;
  sections: SurveySection[];
  questionIndexById: Map<string, number>;
  openLogic: (questionId: string) => void;
  branchingIssues: ReturnType<typeof validateBranching>;
  setBranching: Dispatch<SetStateAction<QuestionBranching[]>>;
  setMessage: Dispatch<SetStateAction<string | null>>;
  traceSources: SurveyQuestion[];
  trace: TraceAnswers;
  setTrace: Dispatch<SetStateAction<TraceAnswers>>;
};

export function LogicMapPanel({
  questions,
  mapMeta,
  branching,
  traceOn,
  onPath,
  unreachableIds,
  sections,
  questionIndexById,
  openLogic,
  branchingIssues,
  setBranching,
  setMessage,
  traceSources,
  trace,
  setTrace,
}: LogicMapPanelProps) {
  return (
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
  );
}
