import type { PresentationMode, SurveyRecord, SurveyStatus } from "./catalog";
import {
  DEFAULT_SURVEY_BRANDING,
  normalizeSurveyBranding,
  type SurveyBranding,
} from "./branding";

export type { SurveyBranding, SurveyBrandLogo } from "./branding";

export type SurveyContact = {
  name: string;
  email: string;
};

/** Built-in participant notice. New surveys start with this text, and researchers can edit it. */
export const DEFAULT_GDPR_NOTICE_PARAGRAPHS = [
  "The research team responsible for this survey is the data controller. Contact the research team named on this page for privacy questions.",
  "We store your answers, in-progress drafts, and basic technical records such as start time and device type. Pilot invite emails are stored with those tester links. We do not store IP addresses with your answers. This browser keeps a local progress record, and after a live submit it remembers that this browser already submitted.",
  "Drafts are kept for up to 90 days. Submitted responses are kept until the research team deletes them or the survey. You may ask for access, correction, or deletion where your response can be identified, and you may complain to your data protection authority.",
] as const;

export const DEFAULT_GDPR_NOTICE = DEFAULT_GDPR_NOTICE_PARAGRAPHS.join("\n\n");

export function normalizeGdprNotice(value: unknown): string {
  if (typeof value !== "string") {
    return DEFAULT_GDPR_NOTICE;
  }
  const trimmed = value.trim();
  return trimmed || DEFAULT_GDPR_NOTICE;
}

export function gdprNoticeParagraphs(notice: string): string[] {
  return notice
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

export const SURVEY_CONTACTS_MAX = 8;

export type SurveySettings = {
  /** Approximate time shown on the welcome page, for example “Approximately 15 minutes”. */
  estimatedDuration: string;
  consent: string;
  /** Participant GDPR notice. Starts as the default text and can be edited per survey. */
  gdprNotice: string;
  /** Optional study-specific privacy notes. Shown after the GDPR notice. */
  privacy: string;
  contacts: SurveyContact[];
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
  /** Optional participant text when branching ends the survey early. Blank uses the default. */
  screenOutMessage: string;
};

export const DEFAULT_SURVEY_SETTINGS: SurveySettings = {
  estimatedDuration: "",
  consent:
    "Participation is voluntary and you may stop at any time. Your answers will be used for research only.",
  gdprNotice: DEFAULT_GDPR_NOTICE,
  privacy:
    "The research team uses your answers for this study. Results are reported in aggregate. You can ask the research team to access or delete your response where it can be identified.",
  contacts: [],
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
  screenOutMessage: "",
};

export const DEFAULT_SCREEN_OUT_MESSAGE =
  "Your answers mean you cannot continue with this survey. You can go back and change them, or submit and finish.";

export function screenOutMessageDisplay(value: string): string {
  const trimmed = value.trim();
  return trimmed || DEFAULT_SCREEN_OUT_MESSAGE;
}

export type SurveyRecordWithSettings = SurveyRecord & {
  settings: SurveySettings;
};

const CONTACT_EMAIL_RE =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function isSurveyContactEmail(email: string): boolean {
  return CONTACT_EMAIL_RE.test(email.trim());
}

export type SurveyContactIssue = {
  index: number;
  field: "name" | "email";
  message: string;
};

export function surveyContactIssues(
  contacts: Array<Partial<SurveyContact> | null> | null | undefined,
): SurveyContactIssue[] {
  if (!Array.isArray(contacts)) {
    return [];
  }
  const issues: SurveyContactIssue[] = [];
  const seen = new Map<string, number>();
  contacts.forEach((contact, index) => {
    const name = typeof contact?.name === "string" ? contact.name.trim() : "";
    const email = typeof contact?.email === "string" ? contact.email.trim() : "";
    if (!name) {
      issues.push({ index, field: "name", message: "Enter a contact name." });
    }
    if (!email) {
      issues.push({ index, field: "email", message: "Enter an email address." });
    } else if (!isSurveyContactEmail(email)) {
      issues.push({
        index,
        field: "email",
        message: "Enter a valid email address, for example name@example.org.",
      });
    } else {
      const key = email.toLowerCase();
      const previous = seen.get(key);
      if (previous !== undefined) {
        issues.push({
          index,
          field: "email",
          message: "Each contact needs a different email address.",
        });
      } else {
        seen.set(key, index);
      }
    }
  });
  return issues;
}

export function normalizeSurveyContacts(
  contacts?: Array<Partial<SurveyContact> | null> | null,
): SurveyContact[] {
  if (!Array.isArray(contacts)) {
    return [];
  }
  const seen = new Set<string>();
  const normalized: SurveyContact[] = [];
  for (const contact of contacts) {
    if (!contact || typeof contact !== "object") {
      continue;
    }
    const name = typeof contact.name === "string" ? contact.name.trim().slice(0, 120) : "";
    const email =
      typeof contact.email === "string" ? contact.email.trim().toLowerCase().slice(0, 160) : "";
    if (!name || !isSurveyContactEmail(email) || seen.has(email)) {
      continue;
    }
    seen.add(email);
    normalized.push({ name, email });
    if (normalized.length >= SURVEY_CONTACTS_MAX) {
      break;
    }
  }
  return normalized;
}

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
  const estimatedDuration =
    typeof (settings?.estimatedDuration ?? merged.estimatedDuration) === "string"
      ? (settings?.estimatedDuration ?? merged.estimatedDuration).trim().slice(0, 120)
      : "";
  const screenOutMessage =
    typeof (settings?.screenOutMessage ?? merged.screenOutMessage) === "string"
      ? (settings?.screenOutMessage ?? merged.screenOutMessage).trim().slice(0, 600)
      : "";
  return {
    ...merged,
    estimatedDuration,
    screenOutMessage,
    defaultMode,
    gdprNotice: normalizeGdprNotice(settings?.gdprNotice ?? merged.gdprNotice),
    branding: normalizeSurveyBranding(settings?.branding ?? merged.branding),
    contacts: normalizeSurveyContacts(settings?.contacts ?? merged.contacts),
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

const SURVEY_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Readable survey date for participants, for example “20 March 2026”. */
export function formatSurveyDate(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${day} ${SURVEY_MONTHS[month - 1]} ${year}`;
}

/**
 * Live welcome schedule. Dates apply after publish only.
 * The close date is inclusive: the survey stays open through that day.
 */
export function welcomeScheduleDisplay(
  status: string,
  openDate: string,
  closeDate: string,
): { label: string; value: string } | null {
  if (status !== "open") return null;
  const opens = formatSurveyDate(openDate);
  const closes = formatSurveyDate(closeDate);
  if (opens && closes) {
    return { label: "Open from:", value: `${opens} until ${closes}` };
  }
  if (closes) return { label: "Open until:", value: closes };
  if (opens) return { label: "Open from:", value: opens };
  return null;
}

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
    const opens = formatSurveyDate(input.settings.openDate) ?? input.settings.openDate;
    return {
      accepting: false,
      reason: "before_open",
      message: `This survey opens on ${opens}.`,
    };
  }
  if (input.settings.closeDate && input.settings.closeDate < today) {
    const closes = formatSurveyDate(input.settings.closeDate) ?? input.settings.closeDate;
    return {
      accepting: false,
      reason: "after_close",
      message: `This survey closed on ${closes}.`,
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
