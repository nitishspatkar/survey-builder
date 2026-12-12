import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import type { PresentationMode } from "@/lib/survey/catalog";
import { completeSurveyAttempt, getSurveyAttempt } from "@/lib/survey/attempts";
import {
  findLiveResponseBySubmitToken,
  hashBrowserSubmitToken,
} from "@/lib/survey/browser-submit";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import {
  getActivePilotInviteByToken,
  markPilotInviteCompleted,
} from "@/lib/survey/pilot-invites";
import { evaluateParticipantAccess } from "@/lib/survey/participant-access";
import {
  createSurveyResponse,
  getLiveSurveyResponseCount,
} from "@/lib/survey/responses";
import { withSurveySettings } from "@/lib/survey/settings";
import {
  checkSubmissionRateLimit,
  isHoneypotTriggered,
} from "@/lib/survey/spam-guard";
import { getConfiguredStorageProviderName } from "@/lib/survey/storage";
import { validateSurveyAnswers, type SurveyAnswers } from "@/lib/survey/runtime";
import { isFileUploadAnswer } from "@/lib/survey/uploads/constants";
import { surveyUploadExists } from "@/lib/survey/uploads/storage";
import { requestHasAccessPassword } from "@/lib/survey/access-password";
import { attemptSecretMatches } from "@/lib/survey/attempts";
import { withLiveSubmitLock } from "@/lib/survey/live-submit-lock";
import { evaluateSurveyAccess } from "@/lib/survey/settings";

type SubmissionPayload = {
  answers: SurveyAnswers;
  mode?: PresentationMode;
  preview?: boolean;
  staffTest?: boolean;
  inviteToken?: string;
  submitToken?: string;
  website?: string;
  startedAt?: string;
  attemptId?: string;
  attemptSecret?: string;
  device?: "mobile" | "desktop";
};

export async function POST(
  request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json(
      { ok: false, message: "Survey not found." },
      { status: 404 },
    );
  }

  let payload: SubmissionPayload;
  try {
    payload = (await request.json()) as SubmissionPayload;
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request payload." },
      { status: 400 },
    );
  }

  const mode: PresentationMode =
    payload.mode === "all" || payload.mode === "single" ? payload.mode : "section";
  const preview = Boolean(payload.preview);
  const normalized = withSurveySettings(survey);

  const staffRequested = Boolean(payload.staffTest);
  const inviteToken = payload.inviteToken?.trim() ?? "";
  const invite =
    survey.status === "pilot" && inviteToken
      ? getActivePilotInviteByToken(surveyId, inviteToken)
      : null;
  const attempt =
    typeof payload.attemptId === "string" && payload.attemptId
      ? getSurveyAttempt(surveyId, payload.attemptId)
      : null;
  const run = preview
    ? "preview"
    : staffRequested || attempt?.staffTest
      ? "staff"
      : survey.status === "pilot"
        ? "invite"
        : "live";

  const finishExistingSubmit = (responseId: string, submittedAt: string) => {
    if (
      attempt &&
      attemptSecretMatches(attempt, payload.attemptSecret) &&
      Boolean(attempt.staffTest) === (run === "staff")
    ) {
      completeSurveyAttempt({
        surveyId: survey.id,
        attemptId: attempt.id,
        responseId,
      });
      if (attempt.pilotInviteId) {
        markPilotInviteCompleted({
          surveyId: survey.id,
          inviteId: attempt.pilotInviteId,
          responseId,
        });
      }
    }
    return NextResponse.json({
      ok: true,
      responseId,
      submittedAt,
      preview: false,
      alreadySubmitted: true,
      storageProvider: getConfiguredStorageProviderName(),
      message: "Response accepted.",
    });
  };

  if (!preview && run === "live") {
    const submitToken = payload.submitToken?.trim() ?? "";
    if (submitToken) {
      const existing = await findLiveResponseBySubmitToken(surveyId, submitToken);
      if (existing) {
        return finishExistingSubmit(existing.id, existing.submittedAt);
      }
    }
  }

  if (!preview && run === "invite" && invite?.completedAt && attempt) {
    if (
      attemptSecretMatches(attempt, payload.attemptSecret) &&
      (attempt.completedAt || invite.responseId)
    ) {
      return finishExistingSubmit(
        attempt.responseId || invite.responseId || randomUUID(),
        attempt.completedAt || invite.completedAt,
      );
    }
  }

  if (!preview) {
    const access = evaluateParticipantAccess({
      status: normalized.status,
      settings: normalized.settings,
      liveResponseCount: await getLiveSurveyResponseCount(surveyId),
      staffRequested: run === "staff",
      staffAuthorized: run === "staff" ? await hasSurveyAccess(surveyId) : false,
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
        { ok: false, message: "Enter the survey password before submitting." },
        { status: 403 },
      );
    }
    if (access.run === "live") {
      const submitToken = payload.submitToken?.trim() ?? "";
      if (!submitToken) {
        return NextResponse.json(
          { ok: false, message: "This browser could not confirm the submission." },
          { status: 400 },
        );
      }
    }

    if (normalized.settings.spamProtection) {
      if (isHoneypotTriggered(payload.website)) {
        return NextResponse.json({
          ok: true,
          responseId: randomUUID(),
          submittedAt: new Date().toISOString(),
          preview: false,
          storageProvider: null,
          message: "Response accepted.",
        });
      }
      const rate = checkSubmissionRateLimit(
        `${surveyId}:${request.headers.get("x-forwarded-for") ?? "local"}`,
      );
      if (!rate.ok) {
        return NextResponse.json(
          { ok: false, message: rate.message ?? "Rate limit exceeded." },
          { status: 429 },
        );
      }
    }
  }

  const validation = validateSurveyAnswers(survey, payload.answers ?? {}, mode);
  if (!validation.ok) {
    return NextResponse.json(
      {
        ok: false,
        message: "Validation failed.",
        errors: validation.errors,
      },
      { status: 400 },
    );
  }

  const answers = payload.answers ?? {};
  const fileErrors: Record<string, string> = {};
  for (const question of survey.questions) {
    if (question.type !== "file_upload") continue;
    const value = answers[question.id];
    if (!isFileUploadAnswer(value)) continue;
    for (const file of value.files) {
      if (!surveyUploadExists(survey.id, file.fileId)) {
        fileErrors[question.id] =
          "One or more uploaded files could not be found. Please upload again.";
        break;
      }
    }
  }
  if (Object.keys(fileErrors).length > 0) {
    return NextResponse.json(
      {
        ok: false,
        message: "Validation failed.",
        errors: fileErrors,
      },
      { status: 400 },
    );
  }

  try {
    const persistResponse = async () => {
      if (!preview && run === "live") {
        const submitToken = payload.submitToken?.trim() ?? "";
        const existing = await findLiveResponseBySubmitToken(surveyId, submitToken);
        if (existing) {
          return { existing };
        }
        const liveAccess = evaluateSurveyAccess({
          status: normalized.status,
          settings: normalized.settings,
          responseCount: await getLiveSurveyResponseCount(surveyId),
        });
        if (!liveAccess.accepting) {
          return {
            error: NextResponse.json(
              { ok: false, message: liveAccess.message || "Survey is not accepting responses." },
              { status: 403 },
            ),
          };
        }
      }
      const persisted = !preview
        ? await createSurveyResponse({
            surveyId: survey.id,
            answers: payload.answers,
            mode,
            pilot: survey.status === "pilot",
            startedAt: payload.startedAt,
            device:
              payload.device === "mobile" || payload.device === "desktop"
                ? payload.device
                : undefined,
            staffTest: run === "staff",
            submitTokenHash:
              run === "live" && payload.submitToken?.trim()
                ? hashBrowserSubmitToken(payload.submitToken)
                : undefined,
          })
        : null;
      return { persisted };
    };

    const outcome =
      !preview && run === "live"
        ? await withLiveSubmitLock(persistResponse)
        : await persistResponse();
    if ("error" in outcome) {
      return outcome.error;
    }
    if ("existing" in outcome && outcome.existing) {
      return finishExistingSubmit(outcome.existing.id, outcome.existing.submittedAt);
    }
    const persisted = outcome.persisted ?? null;
    const responseId = persisted?.id ?? randomUUID();
    const submittedAt = persisted?.submittedAt ?? new Date().toISOString();
    if (
      persisted &&
      attempt &&
      attemptSecretMatches(attempt, payload.attemptSecret) &&
      Boolean(attempt.staffTest) === (run === "staff")
    ) {
      completeSurveyAttempt({
        surveyId: survey.id,
        attemptId: attempt.id,
        responseId: persisted.id,
      });
      if (attempt.pilotInviteId) {
        markPilotInviteCompleted({
          surveyId: survey.id,
          inviteId: attempt.pilotInviteId,
          responseId: persisted.id,
        });
      }
    }
    const provider = getConfiguredStorageProviderName();

    return NextResponse.json({
      ok: true,
      responseId,
      submittedAt,
      preview,
      storageProvider: preview ? null : provider,
      message: preview
        ? "Preview response accepted (not persisted)."
        : `Response accepted and stored via ${provider}.`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Failed to persist survey response.",
      },
      { status: 500 },
    );
  }
}
