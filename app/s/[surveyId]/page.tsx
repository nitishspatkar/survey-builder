import { notFound, redirect } from "next/navigation";
import {
  parsePresentationMode,
  type PresentationMode,
} from "@/lib/survey/catalog";
import { getSurveyRecordByPublicRef } from "@/lib/survey/catalog-store";
import { getSurveyResponseCount } from "@/lib/survey/responses";
import { withSurveySettings } from "@/lib/survey/settings";
import { SurveyRunner } from "./survey-runner";

type SurveyPageProps = {
  // Participant link segment: current public slug, survey id, or a retired slug.
  params: Promise<{ surveyId: string }>;
  searchParams: Promise<{ mode?: string; invite?: string }>;
};

export const instant = false;

function buildSurveyQuery(search: { mode?: string; invite?: string }): string {
  const params = new URLSearchParams();
  if (search.mode) {
    params.set("mode", search.mode);
  }
  if (search.invite) {
    params.set("invite", search.invite);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export default async function SurveyPage({ params, searchParams }: SurveyPageProps) {
  const { surveyId: ref } = await params;
  const search = await searchParams;
  const survey = getSurveyRecordByPublicRef(ref);

  if (!survey) {
    notFound();
  }

  // Older links (survey id or retired slug) land on the current short link.
  if (survey.publicSlug && ref !== survey.publicSlug) {
    redirect(`/s/${survey.publicSlug}${buildSurveyQuery(search)}`);
  }

  const normalized = withSurveySettings(survey);
  const responseCount = await getSurveyResponseCount(survey.id);
  const requestedMode = parsePresentationMode(search.mode);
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
      inviteToken={search.invite?.trim() || undefined}
    />
  );
}
