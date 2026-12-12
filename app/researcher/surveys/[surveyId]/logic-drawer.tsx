"use client";

import { useMemo } from "react";
import type {
  BranchCondition,
  BranchDestination,
  BranchOperator,
  BranchRule,
} from "@/lib/survey/branching";
import type { SurveyQuestion, SurveySection } from "@/lib/survey/catalog";
import {
  OPERATOR_LABELS,
  defaultCondition,
  destinationSelectValue,
  emptyRule,
  needsValue,
  operatorsFor,
  parseDestination,
  parseOptionalDestination,
  ruleSentence,
  shortText,
  usedEqualsValues,
  valueOptionsFor,
  destinationKey,
} from "./builder-model";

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

export function LogicDrawer({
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
