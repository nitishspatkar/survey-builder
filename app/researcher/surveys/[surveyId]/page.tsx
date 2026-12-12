import { notFound } from "next/navigation";
import { requireSurveyAccess } from "@/lib/auth/authorization";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { getLiveSurveyResponseCount } from "@/lib/survey/responses";
import { SurveyBuilder } from "./survey-builder";

export const instant = false;

type SurveyWorkspacePageProps = {
  params: Promise<{ surveyId: string }>;
};

export default async function SurveyWorkspacePage({ params }: SurveyWorkspacePageProps) {
  const { surveyId } = await params;
  await requireSurveyAccess(surveyId);
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    notFound();
  }
  const responseCount = await getLiveSurveyResponseCount(surveyId);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-gitter-canvas">
      <SurveyBuilder initialSurvey={survey} responseCount={responseCount} />
    </div>
  );
}
