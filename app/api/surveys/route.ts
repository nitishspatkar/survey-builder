import { NextResponse } from "next/server";
import {
  getEffectiveAssignedSurveyIds,
  requireResearcherApiSession,
} from "@/lib/auth/authorization";
import { assignSurveyToCollaborator } from "@/lib/auth/researcher-directory";
import { listSurveyRecords } from "@/lib/survey/catalog-store";
import { createSurveyRecord } from "@/lib/survey/create-survey";

export async function GET() {
  const session = await requireResearcherApiSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  const all = listSurveyRecords();
  const surveys =
    session.role === "super_admin"
      ? all
      : all.filter((survey) =>
          getEffectiveAssignedSurveyIds(session).includes(survey.id),
        );

  return NextResponse.json({
    ok: true,
    surveys: surveys.map((survey) => ({
      id: survey.id,
      title: survey.title,
      description: survey.description,
      status: survey.status,
      questionCount: survey.questions.length,
    })),
  });
}

export async function POST(request: Request) {
  const session = await requireResearcherApiSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  let payload: {
    title?: string;
    description?: string;
    id?: string;
    template?: "blank" | "pilot";
  };
  try {
    payload = (await request.json()) as {
      title?: string;
      description?: string;
      id?: string;
      template?: "blank" | "pilot";
    };
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request payload." },
      { status: 400 },
    );
  }

  try {
    const survey = createSurveyRecord({
      title: payload.title ?? "",
      description: payload.description,
      id: payload.id,
      template: payload.template === "pilot" ? "pilot" : "blank",
    });

    if (session.role === "collaborator") {
      assignSurveyToCollaborator(session.email, survey.id);
    }

    return NextResponse.json({ ok: true, survey }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Failed to create survey.",
      },
      { status: 400 },
    );
  }
}
