import { notFound } from "next/navigation";
import { requireSurveyAccess } from "@/lib/auth/authorization";
import type { PresentationMode } from "@/lib/survey/catalog";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { withSurveySettings } from "@/lib/survey/settings";
import { SurveyRunner } from "@/app/s/[surveyId]/survey-runner";

type PreviewPageProps = {
  params: Promise<{ surveyId: string }>;
  searchParams: Promise<{ mode?: string }>;
};

export const instant = false;

export default async function SurveyPreviewPage({
  params,
  searchParams,
}: PreviewPageProps) {
  const { surveyId } = await params;
  await requireSurveyAccess(surveyId);
  const search = await searchParams;
  const survey = getSurveyRecordById(surveyId);

  if (!survey) {
    notFound();
  }

  const normalized = withSurveySettings(survey);
  const requestedMode = search.mode === "single" ? "single" : search.mode === "all" ? "all" : null;
  const mode: PresentationMode =
    requestedMode && normalized.supportedModes.includes(requestedMode)
      ? requestedMode
      : normalized.settings.defaultMode;

  return (
    <SurveyRunner
      survey={normalized}
      mode={mode}
      preview
      backHref={`/researcher/surveys/${surveyId}`}
      backLabel="Editor"
    />
  );
}
