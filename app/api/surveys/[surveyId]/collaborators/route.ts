import { NextResponse } from "next/server";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import {
  inviteCollaboratorToSurvey,
  listCollaboratorsForSurvey,
  unassignSurveyFromCollaborator,
} from "@/lib/auth/researcher-directory";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  if (!(await hasSurveyAccess(surveyId))) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }
  if (!getSurveyRecordById(surveyId)) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    collaborators: listCollaboratorsForSurvey(surveyId),
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  if (!(await hasSurveyAccess(surveyId))) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }
  if (!getSurveyRecordById(surveyId)) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  let payload: { email?: string; displayName?: string };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request payload." }, { status: 400 });
  }

  try {
    const result = inviteCollaboratorToSurvey({
      email: payload.email ?? "",
      displayName: payload.displayName,
      surveyId,
    });
    return NextResponse.json(
      {
        ok: true,
        collaborator: result.collaborator,
        invitePath: result.invitePath,
        alreadyActive: result.alreadyActive,
      },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Failed to invite collaborator.",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  if (!(await hasSurveyAccess(surveyId))) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }

  const email = new URL(request.url).searchParams.get("email")?.trim() ?? "";
  if (!email) {
    return NextResponse.json(
      { ok: false, message: "Collaborator email is required." },
      { status: 400 },
    );
  }

  const updated = unassignSurveyFromCollaborator(email, surveyId);
  if (!updated) {
    return NextResponse.json({ ok: false, message: "Collaborator not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, collaborator: updated });
}
