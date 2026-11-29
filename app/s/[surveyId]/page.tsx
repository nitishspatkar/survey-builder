import { notFound } from "next/navigation";
import type { PresentationMode } from "@/lib/survey/catalog";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { getSurveyResponseCount } from "@/lib/survey/responses";
import { withSurveySettings } from "@/lib/survey/settings";
import { SurveyRunner } from "./survey-runner";

type SurveyPageProps = {
  params: Promise<{ surveyId: string }>;
  searchParams: Promise<{ mode?: string }>;
};

export const instant = false;

export default async function SurveyPage({ params, searchParams }: SurveyPageProps) {
  const { surveyId } = await params;
  const search = await searchParams;
  const survey = getSurveyRecordById(surveyId);

  if (!survey) {
    notFound();
  }

  const normalized = withSurveySettings(survey);
  const responseCount = await getSurveyResponseCount(surveyId);
  const requestedMode = search.mode === "single" ? "single" : search.mode === "all" ? "all" : null;
  const mode: PresentationMode =
    requestedMode && normalized.supportedModes.includes(requestedMode)
      ? requestedMode
      : normalized.settings.defaultMode;

  return (
    <SurveyRunner
      survey={normalized}
      mode={mode}
      preview={false}
      responseCount={responseCount}
    />
  );
}
