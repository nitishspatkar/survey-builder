import { NextResponse } from "next/server";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { instrumentFilename } from "@/lib/survey/instrument";
import { buildInstrumentPdf } from "@/lib/survey/instrument-pdf";

export async function GET(
  _request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  const access = await hasSurveyAccess(surveyId);
  if (!access) {
    return NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 });
  }

  const pdf = await buildInstrumentPdf(survey);
  const filename = instrumentFilename(survey);
  return new NextResponse(Buffer.from(pdf), {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}
