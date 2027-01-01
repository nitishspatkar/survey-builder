import type { SurveyStatus } from "./catalog";
import {
  evaluateSurveyAccess,
  type AccessGateReason,
  type SurveySettings,
} from "./settings";
import type { PilotInviteRecord } from "./pilot-invites";

export type ParticipantRunKind = "preview" | "staff" | "invite" | "live";

export type ParticipantAccessReason =
  | AccessGateReason
  | "invite_required"
  | "invite_invalid"
  | "invite_completed"
  | "already_submitted"
  | "staff_login";

export type ParticipantAccess = {
  accepting: boolean;
  reason: ParticipantAccessReason;
  message: string;
  run: ParticipantRunKind;
};

export function isClosedSurveyNotice(
  reason: ParticipantAccessReason,
): reason is "closed" | "after_close" {
  return reason === "closed" || reason === "after_close";
}

/** Participant copy when a distributed link is no longer collecting responses. */
export function closedSurveyThankYouMessage(
  reason: ParticipantAccessReason,
  accessMessage: string,
): string | null {
  if (reason === "closed") {
    return "Thank you for your interest. This survey has been closed.";
  }
  if (reason === "after_close") {
    const detail = accessMessage.trim() || "This survey has been closed.";
    return `Thank you for your interest. ${detail}`;
  }
  return null;
}

export const CLOSED_SURVEY_PARTICIPATE_PROMPT =
  "If you would like to participate, please email the research team.";

export function evaluateParticipantAccess(input: {
  status: SurveyStatus;
  settings: SurveySettings;
  liveResponseCount: number;
  preview?: boolean;
  staffRequested?: boolean;
  staffAuthorized?: boolean;
  inviteToken?: string;
  invite?: PilotInviteRecord | null;
  alreadySubmitted?: boolean;
  today?: string;
}): ParticipantAccess {
  if (input.preview) {
    return { accepting: true, reason: null, message: "", run: "preview" };
  }

  if (input.status === "draft") {
    return {
      accepting: false,
      reason: "draft",
      message: "This survey is still a draft and is not visible to participants.",
      run: "live",
    };
  }
  if (input.status === "closed") {
    return {
      accepting: false,
      reason: "closed",
      message: "This survey is closed and is no longer accepting responses.",
      run: "live",
    };
  }

  if (input.staffRequested) {
    if (!input.staffAuthorized) {
      return {
        accepting: false,
        reason: "staff_login",
        message: "Sign in as a researcher with access to this survey to run a staff test.",
        run: "staff",
      };
    }
    if (input.status === "pilot" || input.status === "open") {
      return { accepting: true, reason: null, message: "", run: "staff" };
    }
  }

  if (input.status === "pilot") {
    if (!input.inviteToken?.trim()) {
      return {
        accepting: false,
        reason: "invite_required",
        message:
          "This pilot is invite-only. Use the personalized link you were sent.",
        run: "invite",
      };
    }
    if (!input.invite) {
      return {
        accepting: false,
        reason: "invite_invalid",
        message: "This pilot link is not valid or is no longer active.",
        run: "invite",
      };
    }
    if (input.invite.completedAt) {
      return {
        accepting: false,
        reason: "invite_completed",
        message: "You have already submitted this pilot survey.",
        run: "invite",
      };
    }
    return { accepting: true, reason: null, message: "", run: "invite" };
  }

  if (input.alreadySubmitted) {
    return {
      accepting: false,
      reason: "already_submitted",
      message: "You have already submitted this survey on this browser.",
      run: "live",
    };
  }

  const live = evaluateSurveyAccess({
    status: input.status,
    settings: input.settings,
    responseCount: input.liveResponseCount,
    today: input.today,
  });
  return {
    accepting: live.accepting,
    reason: live.reason,
    message: live.message,
    run: "live",
  };
}
