import { notFound } from "next/navigation";
import { requireSurveyAccess } from "@/lib/auth/authorization";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { withSurveySettings } from "@/lib/survey/settings";
import { SurveyRunner } from "@/app/s/[surveyId]/survey-runner";

type PreviewPageProps = {
  params: Promise<{ surveyId: string }>;
};

export const instant = false;

export default async function SurveyPreviewPage({ params }: PreviewPageProps) {
  const { surveyId } = await params;
  await requireSurveyAccess(surveyId);
  const survey = getSurveyRecordById(surveyId);

  if (!survey) {
    notFound();
  }

  const normalized = withSurveySettings(survey);

  return (
    <SurveyRunner
      survey={normalized}
      mode="section"
      preview
      backHref={`/researcher/surveys/${surveyId}`}
      backLabel="Editor"
    />
  );
}
