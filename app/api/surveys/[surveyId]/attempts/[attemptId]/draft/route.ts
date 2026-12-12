import { NextResponse } from "next/server";
import type { AnswerValue } from "@/lib/survey/branching";
import type { PresentationMode } from "@/lib/survey/catalog";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import {
  deleteSurveyDraft,
  getSurveyDraft,
  reconcileDraftAnswers,
  saveSurveyDraft,
} from "@/lib/survey/drafts";
import { structureKeyForQuestions } from "@/lib/survey/client-draft";
import { getSurveyAttempt, touchSurveyAttempt } from "@/lib/survey/attempts";
import { authorizeAttemptRequest, readAttemptSecret } from "@/lib/survey/attempt-access";

type DraftBody = {
  structureKey?: string;
  mode?: PresentationMode;
  step?: "questions" | "review";
  answers?: Record<string, AnswerValue>;
  rankingConfirmed?: Record<string, boolean>;
  currentId?: string | null;
  history?: string[];
  sectionIndex?: number;
  sectionHistory?: number[];
  startedAt?: string | null;
  device?: "mobile" | "desktop";
  attemptSecret?: string;
  inviteToken?: string;
};

function findAttempt(surveyId: string, attemptId: string) {
  return getSurveyAttempt(surveyId, attemptId);
}

async function authorizeDraft(
  request: Request,
  surveyId: string,
  attemptId: string,
  body?: DraftBody,
) {
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return { error: NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 }) };
  }
  const attempt = findAttempt(surveyId, attemptId);
  if (!attempt) {
    return { error: NextResponse.json({ ok: false, message: "Attempt not found." }, { status: 404 }) };
  }
  const allowed = await authorizeAttemptRequest({
    request,
    survey,
    attempt,
    secret: readAttemptSecret(request, body?.attemptSecret),
    inviteToken: body?.inviteToken ?? new URL(request.url).searchParams.get("invite") ?? undefined,
  });
  if (!allowed.ok) {
    return {
      error: NextResponse.json({ ok: false, message: allowed.message }, { status: allowed.status }),
    };
  }
  return { survey, attempt };
}

/** Load a durable in-progress draft (answers reconciled to the current survey). */
export async function GET(
  request: Request,
  context: { params: Promise<{ surveyId: string; attemptId: string }> },
) {
  const { surveyId, attemptId } = await context.params;
  const authorized = await authorizeDraft(request, surveyId, attemptId);
  if ("error" in authorized) {
    return authorized.error;
  }
  const { survey, attempt } = authorized;
  if (attempt.completedAt) {
    return NextResponse.json({ ok: true, draft: null, completed: true });
  }

  const draft = getSurveyDraft(surveyId, attemptId);
  if (!draft) {
    return NextResponse.json({ ok: true, draft: null });
  }

  const questionIds = survey.questions.map((question) => question.id);
  const currentKey = structureKeyForQuestions(questionIds);
  const reconciled = reconcileDraftAnswers(draft.answers, questionIds);
  const structureChanged = draft.structureKey !== currentKey;

  return NextResponse.json({
    ok: true,
    draft: {
      ...draft,
      structureKey: currentKey,
      answers: reconciled.answers,
      rankingConfirmed: Object.fromEntries(
        Object.entries(draft.rankingConfirmed ?? {}).filter(([id]) =>
          questionIds.includes(id),
        ),
      ),
    },
    structureChanged,
    droppedAnswerKeys: reconciled.droppedKeys,
  });
}

/** Upsert durable progress for an in-progress attempt. */
export async function PUT(
  request: Request,
  context: { params: Promise<{ surveyId: string; attemptId: string }> },
) {
  const { surveyId, attemptId } = await context.params;

  let body: DraftBody = {};
  try {
    body = (await request.json()) as DraftBody;
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request payload." }, { status: 400 });
  }

  const authorized = await authorizeDraft(request, surveyId, attemptId, body);
  if ("error" in authorized) {
    return authorized.error;
  }
  const { survey, attempt } = authorized;
  if (attempt.completedAt) {
    return NextResponse.json(
      { ok: false, message: "This attempt is already completed." },
      { status: 409 },
    );
  }

  const questionIds = survey.questions.map((question) => question.id);
  const reconciled = reconcileDraftAnswers(body.answers ?? {}, questionIds);
  const mode: PresentationMode =
    body.mode === "all" || body.mode === "single" ? body.mode : "section";
  const step = body.step === "review" ? "review" : "questions";

  const saved = saveSurveyDraft({
    surveyId,
    attemptId,
    structureKey: structureKeyForQuestions(questionIds),
    mode,
    step,
    answers: reconciled.answers,
    rankingConfirmed: body.rankingConfirmed ?? {},
    currentId: body.currentId ?? null,
    history: Array.isArray(body.history) ? body.history : [],
    sectionIndex: typeof body.sectionIndex === "number" ? body.sectionIndex : 0,
    sectionHistory: Array.isArray(body.sectionHistory) ? body.sectionHistory : [],
    startedAt: body.startedAt ?? null,
    device: body.device === "mobile" || body.device === "desktop" ? body.device : undefined,
  });

  touchSurveyAttempt({
    surveyId,
    attemptId,
    questionIds,
    lastQuestionId: body.currentId ?? undefined,
  });

  return NextResponse.json({ ok: true, draft: saved });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ surveyId: string; attemptId: string }> },
) {
  const { surveyId, attemptId } = await context.params;
  const authorized = await authorizeDraft(request, surveyId, attemptId);
  if ("error" in authorized) {
    return authorized.error;
  }
  deleteSurveyDraft(surveyId, attemptId);
  return NextResponse.json({ ok: true });
}
