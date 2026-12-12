import { hasSurveyAccess } from "@/lib/auth/authorization";
import { attemptSecretMatches, type SurveyAttemptRecord } from "./attempts";
import { requestHasAccessPassword } from "./access-password";
import type { SurveyRecord } from "./catalog";
import { getActivePilotInviteByToken } from "./pilot-invites";
import { evaluateParticipantAccess } from "./participant-access";
import { getLiveSurveyResponseCount } from "./responses";
import { withSurveySettings } from "./settings";

export function readAttemptSecret(request: Request, bodySecret?: string): string {
  return request.headers.get("x-attempt-secret")?.trim() || bodySecret?.trim() || "";
}

export async function authorizeAttemptRequest(input: {
  request: Request;
  survey: SurveyRecord;
  attempt: SurveyAttemptRecord;
  secret?: string;
  inviteToken?: string;
}): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  if (!attemptSecretMatches(input.attempt, input.secret)) {
    return { ok: false, status: 403, message: "This attempt cannot be updated." };
  }

  const normalized = withSurveySettings(input.survey);
  const staffRequested = Boolean(input.attempt.staffTest);
  if (staffRequested) {
    if (!(await hasSurveyAccess(input.survey.id))) {
      return { ok: false, status: 403, message: "This attempt cannot be updated." };
    }
  } else if (input.survey.status === "pilot") {
    const inviteToken = input.inviteToken?.trim() ?? "";
    const invite = inviteToken
      ? getActivePilotInviteByToken(input.survey.id, inviteToken)
      : null;
    if (!invite || invite.id !== input.attempt.pilotInviteId || invite.completedAt) {
      return { ok: false, status: 403, message: "This attempt cannot be updated." };
    }
  } else {
    const access = evaluateParticipantAccess({
      status: normalized.status,
      settings: normalized.settings,
      liveResponseCount: await getLiveSurveyResponseCount(input.survey.id),
    });
    if (!access.accepting) {
      return {
        ok: false,
        status: 403,
        message: access.message || "This survey is not accepting progress.",
      };
    }
  }

  if (
    !requestHasAccessPassword(
      input.request,
      input.survey.id,
      normalized.status,
      normalized.settings,
      staffRequested,
    )
  ) {
    return { ok: false, status: 403, message: "Enter the survey password before continuing." };
  }
  return { ok: true };
}
