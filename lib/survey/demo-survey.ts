import type { SurveyRecord } from "./catalog";
import { DEFAULT_SURVEY_SETTINGS } from "./settings";

export const DEMO_SURVEY: SurveyRecord = {
  id: "demo-survey",
  title: "Research Methods Pilot Survey",
  description:
    "Pilot questionnaire for evaluating participant preferences and confidence levels.",
  status: "open",
  supportedModes: ["all", "single"],
  settings: {
    ...DEFAULT_SURVEY_SETTINGS,
    consent:
      "This pilot study is voluntary. You may stop at any time. Answers are used only for research tooling evaluation.",
    privacy:
      "No names, emails, or IP addresses are stored with your answers. Results are reported in aggregate.",
    defaultMode: "all",
  },
  questions: [
    {
      id: "q1_role",
      type: "single_choice",
      prompt: "What best describes your role?",
      required: true,
      options: ["Student", "Researcher", "Practitioner"],
      allowOther: true,
    },
    {
      id: "q2_experience_years",
      type: "numeric",
      prompt: "How many years of research experience do you have?",
      required: true,
      min: 0,
      max: 60,
    },
    {
      id: "q3_tools",
      type: "multiple_choice",
      prompt: "Which tools do you currently use for surveys?",
      required: false,
      options: ["Google Forms", "Microsoft Forms", "Qualtrics"],
      allowOther: true,
    },
    {
      id: "q4_confidence",
      type: "likert",
      prompt: "How confident are you with branching logic?",
      required: true,
      scaleMin: 1,
      scaleMax: 5,
      minLabel: "Not confident",
      maxLabel: "Very confident",
    },
    {
      id: "q5_feedback",
      type: "long_text",
      prompt: "Any additional feedback about survey tooling?",
      required: false,
      maxLength: 1200,
    },
    {
      id: "q6_priorities",
      type: "ranking",
      prompt: "Rank these features by importance (top = most important).",
      required: false,
      options: ["Branching rules", "Export formats", "Collaboration", "Mobile layout"],
    },
    {
      id: "q7_feature_matrix",
      type: "matrix",
      prompt: "Rate how useful each capability is for your work.",
      required: false,
      rows: ["Preview mode", "CSV export", "Google Sheets sync"],
      columns: ["Not useful", "Somewhat useful", "Very useful"],
      selectionMode: "single",
    },
  ],
  branching: [
    {
      questionId: "q1_role",
      rules: [
        {
          id: "student-shortcut",
          when: {
            combinator: "all",
            conditions: [
              { questionId: "q1_role", operator: "equals", value: "Student" },
            ],
          },
          destination: { kind: "question", questionId: "q4_confidence" },
        },
      ],
    },
    {
      questionId: "q4_confidence",
      rules: [
        {
          id: "low-confidence-end",
          when: {
            combinator: "all",
            conditions: [
              { questionId: "q4_confidence", operator: "less_or_equal", value: 2 },
            ],
          },
          destination: { kind: "end" },
        },
      ],
    },
  ],
};

export function getSurveySeedsFromEnv(): SurveyRecord[] {
  const fromEnv = process.env.SURVEYS_JSON?.trim();
  if (!fromEnv) {
    return [];
  }
  try {
    const parsed = JSON.parse(fromEnv) as SurveyRecord[];
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((survey) => Boolean(survey?.id));
  } catch {
    return [];
  }
}
