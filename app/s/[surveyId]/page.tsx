import { notFound, redirect } from "next/navigation";
import { hasSurveyAccess } from "@/lib/auth/authorization";
import { getResearcherSession } from "@/lib/auth/session";
import { getSurveyRecordByPublicRef } from "@/lib/survey/catalog-store";
import { getActivePilotInviteByToken } from "@/lib/survey/pilot-invites";
import { evaluateParticipantAccess } from "@/lib/survey/participant-access";
import { getLiveSurveyResponseCount } from "@/lib/survey/responses";
import { withSurveySettings } from "@/lib/survey/settings";
import { cookies } from "next/headers";
import {
  accessPasswordCookieName,
  surveyRequiresAccessPassword,
  verifyAccessPasswordCookieValue,
} from "@/lib/survey/access-password";
import { SurveyRunner } from "./survey-runner";

type SurveyPageProps = {
  // Participant link segment: current public slug, survey id, or a retired slug.
  params: Promise<{ surveyId: string }>;
  searchParams: Promise<{ mode?: string; invite?: string; staff?: string }>;
};

export const instant = false;

function buildSurveyQuery(search: { invite?: string; staff?: string }): string {
  const params = new URLSearchParams();
  if (search.invite) {
    params.set("invite", search.invite);
  }
  if (search.staff === "1") {
    params.set("staff", "1");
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

  const staffRequested = search.staff === "1";
  if (staffRequested) {
    const session = await getResearcherSession();
    if (!session) {
      const next = `/s/${survey.publicSlug || survey.id}${buildSurveyQuery(search)}`;
      redirect(`/researcher/login?next=${encodeURIComponent(next)}`);
    }
  }

  const staffAuthorized = staffRequested ? await hasSurveyAccess(survey.id) : false;
  const inviteToken = search.invite?.trim() || undefined;
  const invite =
    survey.status === "pilot" && inviteToken
      ? getActivePilotInviteByToken(survey.id, inviteToken)
      : null;
  const normalized = withSurveySettings(survey);
  const liveResponseCount = await getLiveSurveyResponseCount(survey.id);
  const access = evaluateParticipantAccess({
    status: normalized.status,
    settings: normalized.settings,
    liveResponseCount,
    staffRequested,
    staffAuthorized,
    inviteToken,
    invite,
  });

  const staffTest = access.run === "staff";
  const passwordRequired = surveyRequiresAccessPassword(
    normalized.status,
    normalized.settings,
    staffTest,
  );
  const cookieStore = await cookies();
  const passwordUnlocked =
    !passwordRequired ||
    verifyAccessPasswordCookieValue(
      survey.id,
      cookieStore.get(accessPasswordCookieName(survey.id))?.value,
    );
  const clientSurvey = {
    ...normalized,
    settings: {
      ...normalized.settings,
      accessPassword: "",
    },
    questions: access.accepting || staffTest ? normalized.questions : [],
    branching: access.accepting || staffTest ? normalized.branching : [],
  };

  return (
    <SurveyRunner
      survey={clientSurvey}
      mode="section"
      preview={false}
      responseCount={liveResponseCount}
      inviteToken={inviteToken}
      staffTest={staffTest}
      participantAccess={access}
      accessPasswordRequired={passwordRequired}
      accessPasswordUnlocked={passwordUnlocked}
    />
  );
}
