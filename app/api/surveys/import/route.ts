import { NextResponse } from "next/server";
import {
  getEffectiveAssignedSurveyIds,
  requireResearcherApiSession,
} from "@/lib/auth/authorization";
import { assignSurveyToCollaborator } from "@/lib/auth/researcher-directory";
import { createSurveyFromInstrumentText } from "@/lib/survey/import/create-from-instrument";
import { extractTextFromDocx } from "@/lib/survey/import/extract-docx-text";

export const runtime = "nodejs";

const MAX_BYTES = 4 * 1024 * 1024;

async function readImportText(request: Request): Promise<{
  text: string;
  titleOverride?: string;
}> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const titleOverride = String(form.get("title") ?? "").trim() || undefined;
    const pasted = String(form.get("text") ?? "").trim();
    const file = form.get("file");

    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_BYTES) {
        throw new Error("File is too large. Maximum size is 4 MB.");
      }
      const name = file.name.toLowerCase();
      const buffer = Buffer.from(await file.arrayBuffer());
      if (name.endsWith(".docx")) {
        const text = await extractTextFromDocx(buffer);
        if (!text.trim()) {
          throw new Error("Could not read any text from that Word document.");
        }
        return { text, titleOverride };
      }
      if (name.endsWith(".txt") || name.endsWith(".md")) {
        return { text: buffer.toString("utf8"), titleOverride };
      }
      throw new Error("Supported uploads: .docx, .txt, or .md (or paste plain text).");
    }

    if (pasted) {
      return { text: pasted, titleOverride };
    }
    throw new Error("Upload a document or paste instrument text.");
  }

  const payload = (await request.json()) as {
    text?: string;
    title?: string;
  };
  const text = payload.text?.trim() ?? "";
  if (!text) {
    throw new Error("Instrument text is required.");
  }
  return {
    text,
    titleOverride: payload.title?.trim() || undefined,
  };
}

export async function POST(request: Request) {
  const session = await requireResearcherApiSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  try {
    const { text, titleOverride } = await readImportText(request);
    const { survey, warnings } = createSurveyFromInstrumentText({
      text,
      titleOverride,
    });

    if (session.role === "collaborator") {
      assignSurveyToCollaborator(session.email, survey.id);
    }

    // Collaborators only see assigned surveys; ensure id is in scope after create.
    if (
      session.role === "collaborator" &&
      !getEffectiveAssignedSurveyIds(session).includes(survey.id)
    ) {
      assignSurveyToCollaborator(session.email, survey.id);
    }

    return NextResponse.json(
      {
        ok: true,
        survey: {
          id: survey.id,
          title: survey.title,
          questionCount: survey.questions.length,
          sectionCount: survey.sections?.length ?? 0,
        },
        warnings,
      },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error ? error.message : "Failed to import survey instrument.",
      },
      { status: 400 },
    );
  }
}
