import { NextResponse } from "next/server";
import { touchSurveyAttempt } from "@/lib/survey/attempts";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";

type ProgressPayload = {
  lastQuestionId?: string;
};

/** Updates activity + furthest question reached for an in-progress attempt. */
export async function POST(
  request: Request,
  context: { params: Promise<{ surveyId: string; attemptId: string }> },
) {
  const { surveyId, attemptId } = await context.params;
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  let payload: ProgressPayload = {};
  try {
    payload = (await request.json()) as ProgressPayload;
  } catch {
    // Allow empty heartbeat bodies.
  }

  const attempt = touchSurveyAttempt({
    surveyId,
    attemptId,
    questionIds: survey.questions.map((question) => question.id),
    lastQuestionId:
      typeof payload.lastQuestionId === "string" ? payload.lastQuestionId : undefined,
  });
  if (!attempt) {
    return NextResponse.json({ ok: false, message: "Attempt not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
