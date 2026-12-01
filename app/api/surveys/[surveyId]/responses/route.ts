import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { PresentationMode } from "@/lib/survey/catalog";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { createSurveyResponse, getSurveyResponseCount } from "@/lib/survey/responses";
import { evaluateSurveyAccess, withSurveySettings } from "@/lib/survey/settings";
import {
  checkSubmissionRateLimit,
  isHoneypotTriggered,
} from "@/lib/survey/spam-guard";
import { getConfiguredStorageProviderName } from "@/lib/survey/storage";
import { validateSurveyAnswers, type SurveyAnswers } from "@/lib/survey/runtime";

type SubmissionPayload = {
  answers: SurveyAnswers;
  mode?: PresentationMode;
  preview?: boolean;
  website?: string;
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

  try {
    const persisted = !preview
      ? await createSurveyResponse({
          surveyId: survey.id,
          answers: payload.answers,
          mode,
          pilot: survey.status === "pilot",
        })
      : null;
    const responseId = persisted?.id ?? randomUUID();
    const submittedAt = persisted?.submittedAt ?? new Date().toISOString();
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
