import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import {
  requireResearcherApiSession,
  sessionCanAccessSurvey,
} from "@/lib/auth/authorization";
import { normalizeSurveyBranding } from "@/lib/survey/branding";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { withSurveySettings } from "@/lib/survey/settings";
import { openSurveyUploadStream } from "@/lib/survey/uploads/storage";

/**
 * Logo fetch for participant branding.
 * Public when the file is listed in saved branding; researchers may preview
 * newly uploaded logos before save.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ surveyId: string; fileId: string }> },
) {
  const { surveyId, fileId } = await context.params;
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  const branding = normalizeSurveyBranding(withSurveySettings(survey).settings.branding);
  const listed = branding.logos.some((logo) => logo.fileId === fileId);
  if (!listed) {
    const session = await requireResearcherApiSession();
    if (!session || !sessionCanAccessSurvey(session, surveyId)) {
      return NextResponse.json({ ok: false, message: "Logo not found." }, { status: 404 });
    }
  }

  try {
    const opened = openSurveyUploadStream(surveyId, fileId);
    if (!opened) {
      return NextResponse.json({ ok: false, message: "Logo not found." }, { status: 404 });
    }

    const { meta, stream } = opened;
    if (meta.mimeType === "application/pdf") {
      return NextResponse.json({ ok: false, message: "Invalid logo." }, { status: 400 });
    }

    const webStream = Readable.toWeb(stream) as unknown as ReadableStream;
    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "content-type": meta.mimeType,
        "content-length": String(meta.sizeBytes),
        "content-disposition": `inline; filename="${meta.originalName.replace(/"/g, "")}"`,
        "cache-control": "public, max-age=3600",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Failed to load logo.",
      },
      { status: 400 },
    );
  }
}
