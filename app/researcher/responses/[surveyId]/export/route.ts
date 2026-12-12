import { NextResponse } from "next/server";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import {
  buildCsvExport,
  buildXlsxExportBuffer,
  type ExportOptions,
} from "@/lib/survey/export";
import { listSurveyResponses } from "@/lib/survey/responses";

function readExportOptions(url: URL): Partial<ExportOptions> {
  const format = url.searchParams.get("format")?.toLowerCase();
  const multi = url.searchParams.get("multi");
  const values = url.searchParams.get("values");
  const labelRow = url.searchParams.get("labelRow");
  const includeExcluded = url.searchParams.get("includeExcluded");
  const run = url.searchParams.get("run");
  const responseId = url.searchParams.get("responseId")?.trim();
  const responseIds = url.searchParams
    .get("responseIds")
    ?.split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  return {
    format: format === "xlsx" ? "xlsx" : "csv",
    multiChoice: multi === "one" ? "one" : "cols",
    values: values === "codes" ? "codes" : "labels",
    labelRow: labelRow !== "no",
    includeExcluded: includeExcluded === "yes" || Boolean(responseId),
    run: run === "pilot" || run === "live" ? run : "all",
    responseId: responseId || undefined,
    responseIds: responseIds && responseIds.length > 0 ? responseIds : undefined,
  };
}

export async function GET(
  request: Request,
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

  const options = readExportOptions(new URL(request.url));
  const responses = await listSurveyResponses(surveyId);

  if (options.format === "xlsx") {
    const buffer = buildXlsxExportBuffer(survey, responses, options);
    const filename = options.responseId
      ? `${surveyId}-response-${options.responseId}.xlsx`
      : `${surveyId}-responses.xlsx`;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  const csv = buildCsvExport(survey, responses, options);
  const filename = options.responseId
    ? `${surveyId}-response-${options.responseId}.csv`
    : `${surveyId}-responses.csv`;
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}
