import Link from "next/link";
import { ResearcherHelpLink } from "@/components/researcher/help-link";
import { requireSuperAdminSession } from "@/lib/auth/authorization";
import { listCollaborators } from "@/lib/auth/researcher-directory";
import { listSurveyRecords } from "@/lib/survey/catalog-store";
import { CollaboratorManager } from "./collaborator-manager";

export const instant = false;

export default async function ResearcherAdminPage() {
  const session = await requireSuperAdminSession();
  const collaborators = listCollaborators();
  const surveys = listSurveyRecords().map((survey) => ({
    id: survey.id,
    title: survey.title,
  }));

  return (
    <div className="min-h-screen bg-zinc-50">
      <main className="mx-auto w-full max-w-4xl space-y-6 px-6 py-12 sm:px-10">
        <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            Super-admin area
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-900">
            Collaborator management
          </h1>
          <p className="mt-2 text-sm leading-6 text-zinc-600">
            Signed in as <span className="font-medium">{session.email}</span>. Changes apply
            immediately for authorization checks and persist when file app-state storage is enabled.
          </p>
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <Link href="/researcher/dashboard" className="text-blue-700 underline">
              Back to dashboard
            </Link>
            <Link href="/researcher/account" className="text-blue-700 underline">
              Password
            </Link>
            <ResearcherHelpLink className="text-blue-700 underline" />
          </div>
        </section>

        <CollaboratorManager
          initialCollaborators={collaborators}
          surveys={surveys}
        />
      </main>
    </div>
  );
}
