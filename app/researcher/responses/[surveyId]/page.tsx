import { notFound } from "next/navigation";
import { requireSurveyAccess } from "@/lib/auth/authorization";
import { computeAbandonmentStats } from "@/lib/survey/attempt-stats";
import { listSurveyAttempts } from "@/lib/survey/attempts";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { listPilotInviteResponseLinks } from "@/lib/survey/pilot-invites";
import { listSurveyResponses } from "@/lib/survey/responses";
import { ResponsesWorkspace } from "./responses-workspace";

type ResponsesPageProps = {
  params: Promise<{ surveyId: string }>;
  searchParams: Promise<{ response?: string }>;
};

export const instant = false;

export default async function SurveyResponsesPage({
  params,
  searchParams,
}: ResponsesPageProps) {
  const { surveyId } = await params;
  const query = await searchParams;
  await requireSurveyAccess(surveyId);
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    notFound();
  }

  const responses = await listSurveyResponses(surveyId);
  const attempts = listSurveyAttempts(surveyId);
  const inviteLinks = listPilotInviteResponseLinks(surveyId);
  const responseIdentities: Record<string, { inviteEmail?: string }> = {};
  for (const attempt of attempts) {
    if (attempt.responseId && attempt.pilotInviteEmail) {
      responseIdentities[attempt.responseId] = {
        inviteEmail: attempt.pilotInviteEmail,
      };
    }
  }
  for (const link of inviteLinks) {
    responseIdentities[link.responseId] = { inviteEmail: link.email };
  }
  const questionOrder = survey.questions.map((question) => question.id);
  const now = Date.now();
  const abandonment = {
    live: computeAbandonmentStats(attempts, {
      pilot: false,
      now,
      questionOrder,
      invitedOnly: false,
    }),
    pilot: computeAbandonmentStats(attempts, {
      pilot: true,
      now,
      questionOrder,
      invitedOnly: true,
    }),
  };

  return (
    <ResponsesWorkspace
      survey={survey}
      responses={responses}
      responseIdentities={responseIdentities}
      abandonment={abandonment}
      initialSelectedId={query.response ?? null}
    />
  );
}
