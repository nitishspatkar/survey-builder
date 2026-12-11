import { NextResponse } from "next/server";
import {
  acceptCollaboratorInvite,
  getInviteByToken,
} from "@/lib/auth/researcher-directory";
import { listSurveyRecords } from "@/lib/survey/catalog-store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const invite = getInviteByToken(token);
  if (!invite) {
    return NextResponse.json(
      { ok: false, message: "This invite link is invalid or has already been used." },
      { status: 404 },
    );
  }
  const surveys = listSurveyRecords()
    .filter((survey) => invite.surveyIds.includes(survey.id))
    .map((survey) => ({ id: survey.id, title: survey.title }));
  return NextResponse.json({
    ok: true,
    email: invite.email,
    displayName: invite.displayName,
    expired: invite.expired,
    surveys,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  let payload: { password?: string; displayName?: string };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request payload." }, { status: 400 });
  }

  try {
    const collaborator = acceptCollaboratorInvite({
      token,
      password: payload.password ?? "",
      displayName: payload.displayName,
    });
    return NextResponse.json({ ok: true, collaborator });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Could not accept invite.",
      },
      { status: 400 },
    );
  }
}
