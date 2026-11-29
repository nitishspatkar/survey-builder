import { notFound } from "next/navigation";
import { requireSurveyAccess } from "@/lib/auth/authorization";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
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

  return (
    <ResponsesWorkspace
      survey={survey}
      responses={responses}
      initialSelectedId={query.response ?? null}
    />
  );
}
