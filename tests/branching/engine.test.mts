import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateCondition,
  resolveNextQuestion,
  validateBranching,
  type SurveyDefinition,
} from "../../lib/survey/branching";

function baseSurvey(): SurveyDefinition {
  return {
    questions: [
      { id: "q1", type: "single_choice", required: true },
      { id: "q2", type: "numeric", required: false },
      { id: "q3", type: "long_text", required: false },
      { id: "q4", type: "single_choice", required: false },
    ],
    branching: [],
  };
}

test("evaluateCondition supports choice contains and numeric comparisons", () => {
  assert.equal(
    evaluateCondition(["a", "b"], {
      questionId: "q1",
      operator: "contains_option",
      value: "b",
    }),
    true,
  );
  assert.equal(
    evaluateCondition(10, {
      questionId: "q2",
      operator: "greater_than",
      value: 5,
    }),
    true,
  );
  assert.equal(
    evaluateCondition("", { questionId: "q3", operator: "is_answered" }),
    false,
  );
});

test("resolveNextQuestion follows first matching rule deterministically", () => {
  const survey = baseSurvey();
  survey.branching = [
    {
      questionId: "q1",
      rules: [
        {
          id: "r1",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q1", operator: "equals", value: "yes" }],
          },
          destination: { kind: "question", questionId: "q3" },
        },
        {
          id: "r2",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q1", operator: "is_answered" }],
          },
          destination: { kind: "question", questionId: "q4" },
        },
      ],
    },
  ];

  const result = resolveNextQuestion(survey, "q1", { q1: "yes" });
  assert.equal(result.nextQuestionId, "q3");
  assert.equal(result.matchedRuleId, "r1");
});

test("resolveNextQuestion supports OR group and end destination", () => {
  const survey = baseSurvey();
  survey.branching = [
    {
      questionId: "q2",
      rules: [
        {
          id: "r-end",
          when: {
            combinator: "any",
            conditions: [
              { questionId: "q1", operator: "equals", value: "skip" },
              { questionId: "q2", operator: "less_than", value: 0 },
            ],
          },
          destination: { kind: "end" },
        },
      ],
    },
  ];

  const result = resolveNextQuestion(survey, "q2", { q1: "skip", q2: 10 });
  assert.equal(result.endSurvey, true);
  assert.equal(result.nextQuestionId, null);
});

test("resolveNextQuestion jumps to the first question in a section", () => {
  const survey = baseSurvey();
  survey.questions = [
    { id: "q1", type: "single_choice", required: true },
    { id: "q2", type: "numeric", required: false, sectionId: "s_followup" },
    { id: "q3", type: "long_text", required: false, sectionId: "s_followup" },
    { id: "q4", type: "single_choice", required: false, sectionId: "s_other" },
  ];
  survey.sections = [
    { id: "s_followup", title: "Follow-up" },
    { id: "s_other", title: "Other" },
  ];
  survey.branching = [
    {
      questionId: "q1",
      rules: [
        {
          id: "to-section",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q1", operator: "equals", value: "yes" }],
          },
          destination: { kind: "section", sectionId: "s_followup" },
        },
        {
          id: "to-other",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q1", operator: "equals", value: "no" }],
          },
          destination: { kind: "section", sectionId: "s_other" },
        },
      ],
    },
  ];

  assert.equal(
    resolveNextQuestion(survey, "q1", { q1: "yes" }).nextQuestionId,
    "q2",
  );
  assert.equal(
    resolveNextQuestion(survey, "q1", { q1: "no" }).nextQuestionId,
    "q4",
  );
});

test("validateBranching reports empty and unknown section destinations", () => {
  const survey = baseSurvey();
  survey.questions = [
    { id: "q1", type: "single_choice", required: true },
    { id: "q2", type: "numeric", required: false, sectionId: "s1" },
  ];
  survey.sections = [
    { id: "s1", title: "Filled" },
    { id: "s_empty", title: "Empty" },
  ];
  survey.branching = [
    {
      questionId: "q1",
      rules: [
        {
          id: "missing-section",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q1", operator: "is_answered" }],
          },
          destination: { kind: "section", sectionId: "gone" },
        },
        {
          id: "empty-section",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q1", operator: "equals", value: "x" }],
          },
          destination: { kind: "section", sectionId: "s_empty" },
        },
      ],
    },
  ];

  const issues = validateBranching(survey);
  assert.ok(issues.some((i) => i.code === "UNKNOWN_DESTINATION_SECTION"));
  assert.ok(issues.some((i) => i.code === "EMPTY_SECTION_DESTINATION"));
});

test("resolveNextQuestion uses linear fallback when no rule matches", () => {
  const survey = baseSurvey();
  survey.branching = [
    {
      questionId: "q1",
      rules: [
        {
          id: "never",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q1", operator: "equals", value: "nope" }],
          },
          destination: { kind: "question", questionId: "q4" },
        },
      ],
    },
  ];

  const result = resolveNextQuestion(survey, "q1", { q1: "yes" });
  assert.equal(result.nextQuestionId, "q2");
  assert.equal(result.endSurvey, false);
});

test("validateBranching reports invalid destination and condition issues", () => {
  const survey = baseSurvey();
  survey.branching = [
    {
      questionId: "q2",
      rules: [
        {
          id: "always-first",
          when: { combinator: "all", conditions: [] },
          destination: { kind: "question", questionId: "q3" },
        },
        {
          id: "bad-destination",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q2", operator: "is_answered" }],
          },
          destination: { kind: "question", questionId: "missing" },
        },
        {
          id: "bad-reference",
          when: {
            combinator: "all",
            conditions: [
              { questionId: "q4", operator: "equals", value: "x" }, // future reference
            ],
          },
          destination: { kind: "question", questionId: "q3" },
        },
      ],
    },
  ];

  const issues = validateBranching(survey);
  assert.ok(issues.some((i) => i.code === "ALWAYS_RULE_SHADOWS"));
  assert.ok(issues.some((i) => i.code === "UNKNOWN_DESTINATION_QUESTION"));
  assert.ok(issues.some((i) => i.code === "NON_PRIOR_CONDITION_REFERENCE"));
});

test("resolveNextQuestion supports mango/apple skip and converge", () => {
  const survey: SurveyDefinition = {
    questions: [
      { id: "fruit", type: "single_choice", required: true, sectionId: "fruit_sec" },
      { id: "mango_q", type: "short_text", required: false, sectionId: "fruit_sec" },
      { id: "apple_q", type: "short_text", required: false, sectionId: "fruit_sec" },
      { id: "followup", type: "short_text", required: false, sectionId: "fruit_sec" },
      { id: "next_sec_q", type: "short_text", required: false, sectionId: "next_sec" },
    ],
    sections: [
      { id: "fruit_sec", title: "Fruit" },
      { id: "next_sec", title: "Next section" },
    ],
    branching: [
      {
        questionId: "fruit",
        rules: [
          {
            id: "to-mango",
            when: {
              combinator: "all",
              conditions: [
                { questionId: "fruit", operator: "equals", value: "Mango" },
              ],
            },
            destination: { kind: "question", questionId: "mango_q" },
          },
          {
            id: "to-apple",
            when: {
              combinator: "all",
              conditions: [
                { questionId: "fruit", operator: "equals", value: "Apple" },
              ],
            },
            destination: { kind: "question", questionId: "apple_q" },
          },
        ],
      },
      {
        questionId: "followup",
        rules: [],
        defaultDestination: { kind: "section", sectionId: "next_sec" },
      },
    ],
  };

  assert.equal(
    resolveNextQuestion(survey, "fruit", { fruit: "Mango" }).nextQuestionId,
    "mango_q",
  );
  assert.equal(
    resolveNextQuestion(survey, "fruit", { fruit: "Apple" }).nextQuestionId,
    "apple_q",
  );
  // After mango, skip the unmatched apple arm and continue to shared follow-up.
  assert.equal(
    resolveNextQuestion(survey, "mango_q", { fruit: "Mango", mango_q: "sweet" })
      .nextQuestionId,
    "followup",
  );
  assert.equal(
    resolveNextQuestion(survey, "apple_q", { fruit: "Apple", apple_q: "crisp" })
      .nextQuestionId,
    "followup",
  );
  assert.equal(
    resolveNextQuestion(survey, "followup", {
      fruit: "Mango",
      mango_q: "sweet",
      followup: "done",
    }).nextQuestionId,
    "next_sec_q",
  );
});

test("resolveNextQuestion skips entire unmatched exclusive sections", () => {
  const survey: SurveyDefinition = {
    questions: [
      { id: "topic", type: "single_choice", required: true, sectionId: "intro" },
      { id: "math_1", type: "short_text", required: true, sectionId: "math" },
      { id: "math_2", type: "numeric", required: true, sectionId: "math" },
      { id: "history_1", type: "short_text", required: true, sectionId: "history" },
      { id: "history_2", type: "short_text", required: true, sectionId: "history" },
      { id: "contact", type: "short_text", required: true, sectionId: "contact" },
    ],
    sections: [
      { id: "intro", title: "Intro" },
      { id: "math", title: "Math" },
      { id: "history", title: "History" },
      { id: "contact", title: "Contact" },
    ],
    branching: [
      {
        questionId: "topic",
        rules: [
          {
            id: "to-math",
            when: {
              combinator: "all",
              conditions: [
                { questionId: "topic", operator: "equals", value: "Math" },
              ],
            },
            destination: { kind: "section", sectionId: "math" },
          },
          {
            id: "to-history",
            when: {
              combinator: "all",
              conditions: [
                { questionId: "topic", operator: "equals", value: "History" },
              ],
            },
            destination: { kind: "section", sectionId: "history" },
          },
        ],
      },
    ],
  };

  assert.equal(
    resolveNextQuestion(survey, "topic", { topic: "Math" }).nextQuestionId,
    "math_1",
  );
  assert.equal(
    resolveNextQuestion(survey, "math_1", {
      topic: "Math",
      math_1: "algebra",
    }).nextQuestionId,
    "math_2",
  );
  // After the Math arm, skip all History questions and continue to Contact.
  assert.equal(
    resolveNextQuestion(survey, "math_2", {
      topic: "Math",
      math_1: "algebra",
      math_2: 42,
    }).nextQuestionId,
    "contact",
  );
});

test("equals trims choice values so option 2 still matches", () => {
  const survey: SurveyDefinition = {
    questions: [
      { id: "q1", type: "single_choice", required: true },
      { id: "q_a", type: "short_text", required: false },
      { id: "q_b", type: "short_text", required: false },
    ],
    branching: [
      {
        questionId: "q1",
        rules: [
          {
            id: "a",
            when: {
              combinator: "all",
              conditions: [{ questionId: "q1", operator: "equals", value: "A" }],
            },
            destination: { kind: "question", questionId: "q_a" },
          },
          {
            id: "b",
            when: {
              combinator: "all",
              conditions: [{ questionId: "q1", operator: "equals", value: "B" }],
            },
            destination: { kind: "question", questionId: "q_b" },
          },
        ],
      },
    ],
  };
  assert.equal(
    resolveNextQuestion(survey, "q1", { q1: " B " }).nextQuestionId,
    "q_b",
  );
});

test("validateBranching detects potential loops and unreachable questions", () => {
  const survey = baseSurvey();
  survey.branching = [
    {
      questionId: "q1",
      rules: [
        {
          id: "to-q3",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q1", operator: "is_answered" }],
          },
          destination: { kind: "question", questionId: "q3" },
        },
      ],
    },
    {
      questionId: "q3",
      rules: [
        {
          id: "back-to-q1",
          when: {
            combinator: "all",
            conditions: [{ questionId: "q1", operator: "is_answered" }],
          },
          destination: { kind: "question", questionId: "q1" },
        },
      ],
    },
  ];

  const issues = validateBranching(survey);
  assert.ok(issues.some((i) => i.code === "POTENTIAL_LOOP"));
  assert.ok(issues.some((i) => i.code === "UNREACHABLE_QUESTION" && i.questionId === "q2"));
});

