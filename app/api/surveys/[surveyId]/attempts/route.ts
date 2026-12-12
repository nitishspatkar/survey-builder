import { NextResponse } from "next/server";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import type { PresentationMode } from "@/lib/survey/catalog";
import { startSurveyAttempt } from "@/lib/survey/attempts";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import {
  getActivePilotInviteByToken,
  markPilotInviteOpened,
} from "@/lib/survey/pilot-invites";
import { evaluateParticipantAccess } from "@/lib/survey/participant-access";
import { getLiveSurveyResponseCount } from "@/lib/survey/responses";
import { withSurveySettings } from "@/lib/survey/settings";
import { checkSubmissionRateLimit } from "@/lib/survey/spam-guard";
import { requestHasAccessPassword } from "@/lib/survey/access-password";

type StartPayload = {
  mode?: PresentationMode;
  preview?: boolean;
  staffTest?: boolean;
  device?: "mobile" | "desktop";
  /** Personalized pilot invite token from ?invite= on the public link. */
  inviteToken?: string;
};

/** Records that a participant started the survey (no answers are stored). */
export async function POST(
  request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  let payload: StartPayload = {};
  try {
    payload = (await request.json()) as StartPayload;
  } catch {
    // Body is optional.
  }

  if (payload.preview) {
    return NextResponse.json({ ok: true, attemptId: null });
  }

  const staffRequested = Boolean(payload.staffTest);
  const staffAuthorized = staffRequested ? await hasSurveyAccess(surveyId) : false;
  const inviteToken = payload.inviteToken?.trim() ?? "";
  const invite =
    survey.status === "pilot" && inviteToken
      ? getActivePilotInviteByToken(surveyId, inviteToken)
      : null;
  const normalized = withSurveySettings(survey);
  const access = evaluateParticipantAccess({
    status: normalized.status,
    settings: normalized.settings,
    liveResponseCount: await getLiveSurveyResponseCount(surveyId),
    staffRequested,
    staffAuthorized,
    inviteToken,
    invite,
  });
  if (!access.accepting) {
    return NextResponse.json(
      { ok: false, message: access.message || "Survey is not accepting responses." },
      { status: 403 },
    );
  }
  if (
    !requestHasAccessPassword(
      request,
      surveyId,
      normalized.status,
      normalized.settings,
      access.run === "staff",
    )
  ) {
    return NextResponse.json(
      { ok: false, message: "Enter the survey password before starting." },
      { status: 403 },
    );
  }

  const rate = checkSubmissionRateLimit(
    `${surveyId}:attempt:${request.headers.get("x-forwarded-for") ?? "local"}`,
  );
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, message: rate.message ?? "Rate limit exceeded." },
      { status: 429 },
    );
  }

  const mode: PresentationMode =
    payload.mode === "all" || payload.mode === "single" ? payload.mode : "section";

  const attempt = startSurveyAttempt({
    surveyId,
    mode,
    pilot: survey.status === "pilot",
    device: payload.device === "mobile" || payload.device === "desktop" ? payload.device : undefined,
    pilotInviteId: access.run === "invite" ? invite?.id : undefined,
    pilotInviteEmail: access.run === "invite" ? invite?.email : undefined,
    staffTest: access.run === "staff",
  });

  if (access.run === "invite" && invite) {
    markPilotInviteOpened({
      surveyId,
      inviteId: invite.id,
      attemptId: attempt.id,
    });
  }

  return NextResponse.json({
    ok: true,
    attemptId: attempt.id,
    attemptSecret: attempt.accessSecret,
    invited: access.run === "invite",
    staffTest: access.run === "staff",
  });
}
