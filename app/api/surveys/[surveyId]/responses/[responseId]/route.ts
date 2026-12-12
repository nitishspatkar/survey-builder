import { NextResponse } from "next/server";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import { deleteResponseUploads } from "@/lib/survey/response-files";
import {
  deleteSurveyResponse,
  getSurveyResponseById,
  updateSurveyResponse,
} from "@/lib/survey/responses";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ surveyId: string; responseId: string }> },
) {
  const { surveyId, responseId } = await context.params;
  const access = await hasSurveyAccess(surveyId);
  if (!access) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }

  let payload: { excluded?: boolean };
  try {
    payload = (await request.json()) as { excluded?: boolean };
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request payload." },
      { status: 400 },
    );
  }

  if (typeof payload.excluded !== "boolean") {
    return NextResponse.json(
      { ok: false, message: "excluded boolean is required." },
      { status: 400 },
    );
  }

  const updated = await updateSurveyResponse(surveyId, responseId, {
    excluded: payload.excluded,
  });
  if (!updated) {
    return NextResponse.json({ ok: false, message: "Response not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, response: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ surveyId: string; responseId: string }> },
) {
  const { surveyId, responseId } = await context.params;
  const access = await hasSurveyAccess(surveyId);
  if (!access) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }

  const existing = await getSurveyResponseById(surveyId, responseId);
  if (!existing) {
    return NextResponse.json({ ok: false, message: "Response not found." }, { status: 404 });
  }

  deleteResponseUploads(surveyId, existing);
  await deleteSurveyResponse(surveyId, responseId);
  return NextResponse.json({ ok: true });
}
