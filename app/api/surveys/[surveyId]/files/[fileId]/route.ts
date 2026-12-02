import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import {
  requireResearcherApiSession,
  sessionCanAccessSurvey,
} from "@/lib/auth/authorization";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { openSurveyUploadStream } from "@/lib/survey/uploads/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ surveyId: string; fileId: string }> },
) {
  const session = await requireResearcherApiSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  const { surveyId, fileId } = await context.params;
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }
  if (!sessionCanAccessSurvey(session, surveyId)) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }

  try {
    const opened = openSurveyUploadStream(surveyId, fileId);
    if (!opened) {
      return NextResponse.json({ ok: false, message: "File not found." }, { status: 404 });
    }

    const { meta, stream } = opened;
    const webStream = Readable.toWeb(stream) as unknown as ReadableStream;

    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "content-type": meta.mimeType,
        "content-length": String(meta.sizeBytes),
        "content-disposition": `attachment; filename="${meta.originalName.replace(/"/g, "")}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Failed to download file.",
      },
      { status: 400 },
    );
  }
}
