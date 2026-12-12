import Link from "next/link";
import { logoutResearcher } from "@/app/researcher/login/actions";
import { statusLabel, statusTone, GitterBrand } from "@/components/gitter/brand";
import { getEffectiveAssignedSurveyIds } from "@/lib/auth/authorization";
import { requireResearcherSession } from "@/lib/auth/session";
import { listSurveyRecords } from "@/lib/survey/catalog-store";
import { getSurveyResponseCount } from "@/lib/survey/responses";
import { ResearcherHelpLink } from "@/components/researcher/help-link";
import { NewSurveyButton } from "./create-survey-form";
import { SurveyRowActions } from "./survey-row-actions";

export const instant = false;

type DashboardPageProps = {
  searchParams: Promise<{ forbidden?: string }>;
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "??";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export default async function ResearcherDashboardPage({
  searchParams,
}: DashboardPageProps) {
  const session = await requireResearcherSession();
  const params = await searchParams;
  const forbiddenReason = params.forbidden;

  const allSurveys = listSurveyRecords();
  const surveys =
    session.role === "super_admin"
      ? allSurveys
      : allSurveys.filter((survey) =>
          getEffectiveAssignedSurveyIds(session).includes(survey.id),
        );

  const rows = await Promise.all(
    surveys.map(async (survey) => ({
      survey,
      count: await getSurveyResponseCount(survey.id),
    })),
  );

  const published = surveys.filter((survey) => survey.status === "open").length;
  const piloting = surveys.filter((survey) => survey.status === "pilot").length;
  const summary =
    surveys.length === 0
      ? "Create your first survey to get started."
      : `${surveys.length} survey${surveys.length === 1 ? "" : "s"} · ${published} published${
          piloting > 0 ? ` · ${piloting} pilot` : ""
        }`;

  return (
    <div className="min-h-screen bg-gitter-canvas">
      <header className="flex h-[60px] items-center justify-between border-b border-gitter-line bg-white px-8">
        <GitterBrand size="sm" />
        <div className="flex items-center gap-3.5 text-sm text-gitter-muted-2">
          <span className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full bg-gitter-blue-soft text-xs font-semibold text-gitter-blue">
            {initials(session.displayName)}
          </span>
          <span>{session.displayName}</span>
          <ResearcherHelpLink />
          <Link
            href="/researcher/account"
            className="rounded-lg px-2 py-1.5 text-gitter-muted no-underline hover:bg-[#eef2f7]"
          >
            Password
          </Link>
          {session.role === "super_admin" ? (
            <Link
              href="/researcher/admin"
              className="rounded-lg px-2 py-1.5 text-gitter-muted no-underline hover:bg-[#eef2f7]"
            >
              Admin
            </Link>
          ) : null}
          <form action={logoutResearcher}>
            <button
              type="submit"
              className="rounded-lg px-2 py-1.5 text-gitter-muted hover:bg-[#eef2f7]"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1040px] flex-col gap-8 px-8 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="m-0 text-[32px] font-semibold tracking-[-0.025em]">Surveys</h1>
            <p className="mt-1.5 text-[15px] text-gitter-muted">{summary}</p>
          </div>
          <NewSurveyButton />
        </div>

        {forbiddenReason ? (
          <p className="rounded-[10px] bg-gitter-warn-soft px-3 py-2 text-sm text-gitter-warn">
            Access denied for requested resource ({forbiddenReason}).
          </p>
        ) : null}

        <section className="overflow-visible rounded-[14px] border border-gitter-line bg-white">
          {rows.length === 0 ? (
            <div className="px-6 py-10 text-sm text-gitter-muted">
              No surveys yet. Create one to open the Gitter editor.
            </div>
          ) : (
            rows.map(({ survey, count }, index) => {
              const tone = statusTone(survey.status);
              return (
                <div
                  key={survey.id}
                  className={`grid grid-cols-1 items-center gap-4 px-6 py-[22px] md:grid-cols-[minmax(220px,1fr)_auto] ${
                    index === 0 ? "" : "border-t border-gitter-line"
                  }`}
                >
                  <div className="flex min-w-0 flex-col gap-2">
                    <Link
                      href={`/researcher/surveys/${survey.id}`}
                      className="truncate text-left text-[17px] font-semibold tracking-[-0.01em] text-gitter-ink no-underline hover:text-gitter-blue"
                    >
                      {survey.title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-3.5 text-sm text-gitter-muted">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12.5px] font-medium ${tone.bg} ${tone.fg}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                        {statusLabel(survey.status)}
                      </span>
                      <span>
                        {count} response{count === 1 ? "" : "s"}
                      </span>
                      <span>
                        {survey.questions.length} question
                        {survey.questions.length === 1 ? "" : "s"}
                      </span>
                    </div>
                  </div>
                  <SurveyRowActions
                    surveyId={survey.id}
                    publicRef={survey.publicSlug ?? survey.id}
                    title={survey.title}
                    status={survey.status}
                    responseCount={count}
                  />
                </div>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}
