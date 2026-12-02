import { NextResponse } from "next/server";
import {
  requireResearcherApiSession,
  sessionCanAccessSurvey,
} from "@/lib/auth/authorization";
import { BRANDING_LOGO_MAX_BYTES } from "@/lib/survey/branding";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { storeSurveyUpload } from "@/lib/survey/uploads/storage";

export async function POST(
  request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const session = await requireResearcherApiSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  const { surveyId } = await context.params;
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }
  if (!sessionCanAccessSurvey(session, surveyId)) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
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

  const file = form.get("file");
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json(
      { ok: false, message: "Choose an image to upload." },
      { status: 400 },
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const stored = storeSurveyUpload({
      surveyId,
      buffer,
      originalName: file.name || "logo",
      declaredMime: file.type || undefined,
      imagesOnly: true,
      maxBytes: BRANDING_LOGO_MAX_BYTES,
      preview: false,
    });
    return NextResponse.json(
      {
        ok: true,
        logo: {
          fileId: stored.fileId,
          originalName: stored.originalName,
          mimeType: stored.mimeType,
        },
      },
      { status: 201 },
    );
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
