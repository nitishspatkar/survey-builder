import { NextResponse } from "next/server";
import { getResearcherSession } from "@/lib/auth/session";
import {
  listCollaborators,
  removeCollaborator,
  upsertCollaborator,
} from "@/lib/auth/researcher-directory";
import { listSurveyRecords } from "@/lib/survey/catalog-store";

async function requireSuperAdminApi() {
  const session = await getResearcherSession();
  if (!session) {
    return { error: NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 }) };
  }
  if (session.role !== "super_admin") {
    return { error: NextResponse.json({ ok: false, message: "Forbidden." }, { status: 403 }) };
  }
  return { session };
}

export async function GET() {
  const auth = await requireSuperAdminApi();
  if (auth.error) {
    return auth.error;
  }

  return NextResponse.json({
    ok: true,
    collaborators: listCollaborators(),
    surveys: listSurveyRecords().map((survey) => ({
      id: survey.id,
      title: survey.title,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireSuperAdminApi();
  if (auth.error) {
    return auth.error;
  }

  let payload: {
    email?: string;
    displayName?: string;
    password?: string;
    assignedSurveyIds?: string[];
  };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request payload." },
      { status: 400 },
    );
  }

  try {
    const collaborator = upsertCollaborator({
      email: payload.email ?? "",
      displayName: payload.displayName ?? "",
      password: payload.password,
      assignedSurveyIds: payload.assignedSurveyIds,
    });
    return NextResponse.json({ ok: true, collaborator }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error ? error.message : "Failed to save collaborator.",
      },
      { status: 400 },
    );
  }
}

export async function PUT(request: Request) {
  const auth = await requireSuperAdminApi();
  if (auth.error) {
    return auth.error;
  }

  let payload: {
    email?: string;
    displayName?: string;
    password?: string;
    assignedSurveyIds?: string[];
  };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request payload." },
      { status: 400 },
    );
  }

  try {
    const collaborator = upsertCollaborator({
      email: payload.email ?? "",
      displayName: payload.displayName ?? "",
      password: payload.password || undefined,
      assignedSurveyIds: payload.assignedSurveyIds,
    });
    return NextResponse.json({ ok: true, collaborator });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error ? error.message : "Failed to update collaborator.",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireSuperAdminApi();
  if (auth.error) {
    return auth.error;
  }

  const email = new URL(request.url).searchParams.get("email")?.trim() ?? "";
  if (!email) {
    return NextResponse.json(
      { ok: false, message: "Collaborator email is required." },
      { status: 400 },
    );
  }

  const removed = removeCollaborator(email);
  if (!removed) {
    return NextResponse.json(
      { ok: false, message: "Collaborator not found." },
      { status: 404 },
    );
  }

  return NextResponse.json({ ok: true });
}
