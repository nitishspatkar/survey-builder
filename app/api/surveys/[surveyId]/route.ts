import { NextResponse } from "next/server";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import { deleteSurveyAttempts } from "@/lib/survey/attempts";
import { deleteSurveyDraftsForSurvey } from "@/lib/survey/drafts";
import { deletePilotInvitesForSurvey } from "@/lib/survey/pilot-invites";
import { deleteResponseUploads } from "@/lib/survey/response-files";
import { deleteSurveyResponses, listSurveyResponses } from "@/lib/survey/responses";
import { deleteSurveyUploads } from "@/lib/survey/uploads/storage";
import {
  deleteSurveyRecord,
  getSurveyRecordById,
  publicRefTaken,
  upsertSurveyRecord,
} from "@/lib/survey/catalog-store";
import { duplicateSurveyRecord } from "@/lib/survey/create-survey";
import { resolvePublicSlugUpdate } from "@/lib/survey/public-link";
import {
  mergeSurveyDraftWithExisting,
  validateSurveyDraft,
  type SurveyDraftInput,
} from "@/lib/survey/survey-draft";
import { surveyContactIssues } from "@/lib/survey/settings";
import { getResearcherSession } from "@/lib/auth/session";
import {
  assignSurveyToCollaborator,
  listCollaborators,
  unassignSurveyFromCollaborator,
} from "@/lib/auth/researcher-directory";

export async function GET(
  _request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  const access = await hasSurveyAccess(surveyId);
  if (!access) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }

  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, survey });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  const access = await hasSurveyAccess(surveyId);
  if (!access) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }

  const existing = getSurveyRecordById(surveyId);
  if (!existing) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  let payload: SurveyDraftInput;
  try {
    payload = (await request.json()) as SurveyDraftInput;
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request payload." },
      { status: 400 },
    );
  }

  if (payload.id !== surveyId) {
    return NextResponse.json(
      { ok: false, message: "Survey id mismatch." },
      { status: 400 },
    );
  }

  if (payload.settings && "contacts" in payload.settings) {
    const contactIssues = surveyContactIssues(payload.settings.contacts ?? []);
    if (contactIssues.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          message: contactIssues[0]?.message ?? "Contact details are incomplete.",
          issues: contactIssues.map((issue) => ({
            severity: "error" as const,
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }
  }

  const validation = validateSurveyDraft(mergeSurveyDraftWithExisting(payload, existing));
  if (!validation.ok || !validation.survey) {
    return NextResponse.json(
      {
        ok: false,
        message: "Survey draft validation failed.",
        issues: validation.issues,
      },
      { status: 400 },
    );
  }

  // Published surveys stay structure-locked until closed (status can still change).
  if (existing.status === "open" && validation.survey.status === "open") {
    const structureChanged =
      existing.title !== validation.survey.title ||
      existing.description !== validation.survey.description ||
      JSON.stringify(existing.questions) !== JSON.stringify(validation.survey.questions) ||
      JSON.stringify(existing.branching) !== JSON.stringify(validation.survey.branching) ||
      JSON.stringify(existing.sections ?? []) !==
        JSON.stringify(validation.survey.sections ?? []) ||
      JSON.stringify(existing.layout ?? []) !== JSON.stringify(validation.survey.layout ?? []) ||
      JSON.stringify(existing.supportedModes) !==
        JSON.stringify(validation.survey.supportedModes);

    if (structureChanged) {
      return NextResponse.json(
        {
          ok: false,
          message: "Close the survey before editing its structure.",
        },
        { status: 409 },
      );
    }
  }

  const slugUpdate = resolvePublicSlugUpdate(
    existing,
    payload.publicSlug,
    (slug) => publicRefTaken(slug, surveyId),
  );
  if (!slugUpdate.ok) {
    return NextResponse.json(
      {
        ok: false,
        message: "Survey draft validation failed.",
        issues: [{ severity: "error", message: slugUpdate.message }],
      },
      { status: 400 },
    );
  }

  const saved = upsertSurveyRecord({
    ...validation.survey,
    publicSlug: slugUpdate.publicSlug,
    previousPublicSlugs: slugUpdate.previousPublicSlugs,
  });
  return NextResponse.json({
    ok: true,
    survey: saved,
    issues: validation.issues.filter((issue) => issue.severity === "warning"),
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  const access = await hasSurveyAccess(surveyId);
  if (!access) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }

  const existing = getSurveyRecordById(surveyId);
  if (!existing) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  const responses = await listSurveyResponses(surveyId);
  for (const response of responses) {
    deleteResponseUploads(surveyId, response);
  }
  await deleteSurveyResponses(surveyId);
  deleteSurveyRecord(surveyId);
  deleteSurveyAttempts(surveyId);
  deleteSurveyDraftsForSurvey(surveyId);
  deletePilotInvitesForSurvey(surveyId);
  deleteSurveyUploads(surveyId);
  for (const collaborator of listCollaborators()) {
    if (collaborator.assignedSurveyIds.includes(surveyId)) {
      unassignSurveyFromCollaborator(collaborator.email, surveyId);
    }
  }
  return NextResponse.json({ ok: true });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  const access = await hasSurveyAccess(surveyId);
  if (!access) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }

  const existing = getSurveyRecordById(surveyId);
  if (!existing) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  let action = "duplicate";
  try {
    const body = (await request.json()) as { action?: string };
    if (body.action) {
      action = body.action;
    }
  } catch {
    // Empty body is fine for duplicate.
  }

  if (action !== "duplicate") {
    return NextResponse.json(
      { ok: false, message: "Unsupported action." },
      { status: 400 },
    );
  }

  const survey = duplicateSurveyRecord(existing);
  const session = await getResearcherSession();
  if (session?.role === "collaborator") {
    assignSurveyToCollaborator(session.email, survey.id);
  }
  return NextResponse.json({ ok: true, survey }, { status: 201 });
}
