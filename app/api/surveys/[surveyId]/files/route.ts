import { NextResponse } from "next/server";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { getActivePilotInviteByToken } from "@/lib/survey/pilot-invites";
import { evaluateParticipantAccess } from "@/lib/survey/participant-access";
import { getLiveSurveyResponseCount } from "@/lib/survey/responses";
import { withSurveySettings } from "@/lib/survey/settings";
import { storeSurveyUpload } from "@/lib/survey/uploads/storage";
import { requestHasAccessPassword } from "@/lib/survey/access-password";

export async function POST(
  request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Expected multipart form data." },
      { status: 400 },
    );
  }

  const preview = String(form.get("preview") ?? "") === "true";
  const staffRequested = String(form.get("staffTest") ?? "") === "true";
  const inviteToken = String(form.get("inviteToken") ?? "").trim();
  const normalized = withSurveySettings(survey);

  if (preview) {
    if (!(await hasSurveyAccess(surveyId))) {
      return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
    }
  } else {
    const staffAuthorized = staffRequested ? await hasSurveyAccess(surveyId) : false;
    const invite =
      survey.status === "pilot" && inviteToken
        ? getActivePilotInviteByToken(surveyId, inviteToken)
        : null;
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
        { ok: false, message: access.message || "Survey is not accepting uploads." },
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
        { ok: false, message: "Enter the survey password before uploading." },
        { status: 403 },
      );
    }
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json(
      { ok: false, message: "Choose a file to upload." },
      { status: 400 },
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const stored = storeSurveyUpload({
      surveyId,
      buffer,
      originalName: file.name || "upload",
      declaredMime: file.type || undefined,
      preview,
    });
    return NextResponse.json({ ok: true, file: stored }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Upload failed.",
      },
      { status: 400 },
    );
  }
}
