import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { PresentationMode } from "@/lib/survey/catalog";
import { completeSurveyAttempt } from "@/lib/survey/attempts";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { createSurveyResponse, getSurveyResponseCount } from "@/lib/survey/responses";
import { evaluateSurveyAccess, withSurveySettings } from "@/lib/survey/settings";
import {
  checkSubmissionRateLimit,
  isHoneypotTriggered,
} from "@/lib/survey/spam-guard";
import { getConfiguredStorageProviderName } from "@/lib/survey/storage";
import { validateSurveyAnswers, type SurveyAnswers } from "@/lib/survey/runtime";
import { isFileUploadAnswer } from "@/lib/survey/uploads/constants";
import { surveyUploadExists } from "@/lib/survey/uploads/storage";

type SubmissionPayload = {
  answers: SurveyAnswers;
  mode?: PresentationMode;
  preview?: boolean;
  website?: string;
  startedAt?: string;
  attemptId?: string;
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
    payload.mode === "single" || payload.mode === "section" ? payload.mode : "all";
  const preview = Boolean(payload.preview);
  const normalized = withSurveySettings(survey);

  if (!preview) {
    const responseCount = await getSurveyResponseCount(surveyId);
    const access = evaluateSurveyAccess({
      status: normalized.status,
      settings: normalized.settings,
      responseCount,
    });
    if (!access.accepting) {
      return NextResponse.json(
        { ok: false, message: access.message || "Survey is not accepting responses." },
        { status: 403 },
      );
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
        })
      : null;
    const responseId = persisted?.id ?? randomUUID();
    const submittedAt = persisted?.submittedAt ?? new Date().toISOString();
    if (persisted && typeof payload.attemptId === "string" && payload.attemptId) {
      completeSurveyAttempt({
        surveyId: survey.id,
        attemptId: payload.attemptId,
        responseId: persisted.id,
      });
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
