import { NextResponse } from "next/server";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import {
  createPilotInvite,
  listPilotInvites,
  revokePilotInvite,
  revokePilotInviteByEmail,
} from "@/lib/survey/pilot-invites";

export async function GET(
  _request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  if (!(await hasSurveyAccess(surveyId))) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    invites: listPilotInvites(surveyId, { publicSlug: survey.publicSlug }),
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
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  let payload: { email?: string };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request payload." }, { status: 400 });
  }

  try {
    const result = createPilotInvite({
      surveyId,
      email: payload.email ?? "",
      publicSlug: survey.publicSlug,
    });
    return NextResponse.json(
      {
        ok: true,
        invite: result.invite,
        invitePath: result.invite.invitePath,
        created: result.created,
      },
      { status: result.created ? 201 : 200 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Failed to create invite.",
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
  if (!getSurveyRecordById(surveyId)) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  const url = new URL(request.url);
  const inviteId = url.searchParams.get("id")?.trim() ?? "";
  const email = url.searchParams.get("email")?.trim() ?? "";

  const revoked = inviteId
    ? revokePilotInvite(surveyId, inviteId)
    : email
      ? revokePilotInviteByEmail(surveyId, email)
      : null;

  if (!revoked) {
    return NextResponse.json({ ok: false, message: "Invite not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, invite: revoked });
}
