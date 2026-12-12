import type { PresentationMode, SurveyRecord, SurveyStatus } from "./catalog";
import {
  DEFAULT_SURVEY_BRANDING,
  normalizeSurveyBranding,
  type SurveyBranding,
} from "./branding";

export type { SurveyBranding, SurveyBrandLogo } from "./branding";

export type SurveySettings = {
  consent: string;
  privacy: string;
  anonymous: boolean;
  showProgress: boolean;
  spamProtection: boolean;
  /** In all/section modes, reveal the next question only after the previous is answered. */
  progressiveWithinSection: boolean;
  openDate: string;
  closeDate: string;
  responseLimit: string;
  accessPassword: string;
  defaultMode: PresentationMode;
  branding: SurveyBranding;
};

export const DEFAULT_SURVEY_SETTINGS: SurveySettings = {
  consent:
    "Participation is voluntary and you may stop at any time. Your answers will be used for research only.",
  privacy:
    "The research team uses your answers for this study. Results are reported in aggregate. You can ask the research team to access or delete your response where it can be identified.",
  anonymous: true,
  showProgress: true,
  spamProtection: true,
  progressiveWithinSection: true,
  openDate: "",
  closeDate: "",
  responseLimit: "",
  accessPassword: "",
  defaultMode: "section",
  branding: DEFAULT_SURVEY_BRANDING,
};

export type SurveyRecordWithSettings = SurveyRecord & {
  settings: SurveySettings;
};

export function normalizeSurveySettings(
  settings?: Partial<SurveySettings> | null,
  supportedModes: PresentationMode[] = ["all", "single", "section"],
): SurveySettings {
  const merged = {
    ...DEFAULT_SURVEY_SETTINGS,
    ...(settings ?? {}),
  };
  // For now participants only take surveys one section at a time.
  void supportedModes;
  const defaultMode: PresentationMode = "section";
  return {
    ...merged,
    defaultMode,
    branding: normalizeSurveyBranding(settings?.branding ?? merged.branding),
  };
}

export function withSurveySettings(survey: SurveyRecord): SurveyRecordWithSettings {
  return {
    ...survey,
    settings: normalizeSurveySettings(
      (survey as SurveyRecordWithSettings).settings,
      survey.supportedModes,
    ),
  };
}

export type AccessGateReason =
  | "draft"
  | "closed"
  | "before_open"
  | "after_close"
  | "limit_reached"
  | null;

export function evaluateSurveyAccess(input: {
  status: SurveyStatus;
  settings: SurveySettings;
  responseCount: number;
  today?: string;
}): { accepting: boolean; reason: AccessGateReason; message: string } {
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  if (input.status === "draft") {
    return {
      accepting: false,
      reason: "draft",
      message: "This survey is still a draft and is not visible to participants.",
    };
  }
  if (input.status === "closed") {
    return {
      accepting: false,
      reason: "closed",
      message: "This survey is closed and is no longer accepting responses.",
    };
  }
  // Pilot accepts invited testers and staff tests without live dates or quotas.
  if (input.status === "pilot") {
    return { accepting: true, reason: null, message: "" };
  }
  if (input.settings.openDate && input.settings.openDate > today) {
    return {
      accepting: false,
      reason: "before_open",
      message: `This survey opens on ${input.settings.openDate}.`,
    };
  }
  if (input.settings.closeDate && input.settings.closeDate < today) {
    return {
      accepting: false,
      reason: "after_close",
      message: `This survey closed on ${input.settings.closeDate}.`,
    };
  }
  const limit = Number(input.settings.responseLimit);
  if (
    input.settings.responseLimit.trim() &&
    Number.isFinite(limit) &&
    limit > 0 &&
    input.responseCount >= limit
  ) {
    return {
      accepting: false,
      reason: "limit_reached",
      message: "This survey has reached its response limit.",
    };
  }
  return { accepting: true, reason: null, message: "" };
}
