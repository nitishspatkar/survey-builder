import Link from "next/link";
import { GitterBrand } from "@/components/gitter/brand";
import { ResearcherHelpLink } from "@/components/researcher/help-link";
import { requireResearcherSession } from "@/lib/auth/session";
import { logoutResearcher } from "@/app/researcher/login/actions";
import { PasswordForm } from "./password-form";

export const instant = false;

export default async function ResearcherAccountPage() {
  const session = await requireResearcherSession();

  return (
    <div className="min-h-screen bg-gitter-canvas">
      <header className="flex h-[60px] items-center justify-between border-b border-gitter-line bg-white px-8">
        <GitterBrand size="sm" />
        <div className="flex items-center gap-3 text-sm text-gitter-muted-2">
          <Link
            href="/researcher/dashboard"
            className="rounded-lg px-2 py-1.5 text-gitter-muted no-underline hover:bg-[#eef2f7]"
          >
            Surveys
          </Link>
          <ResearcherHelpLink />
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

      <main className="mx-auto w-full max-w-[720px] px-8 py-14">
        <h1 className="m-0 text-[32px] font-semibold tracking-[-0.025em]">Account</h1>
        <p className="mt-2 text-[15px] leading-6 text-gitter-muted">
          Signed in as <span className="font-medium text-gitter-ink">{session.email}</span>. Change
          the password for this account here.
        </p>
        <div className="mt-8 rounded-[14px] border border-gitter-line bg-white px-6 py-6">
          <h2 className="m-0 text-[17px] font-semibold">Change password</h2>
          <p className="mt-1 mb-5 text-[13.5px] leading-5 text-gitter-muted">
            Enter the current password, then choose a new one with at least 8 characters.
          </p>
          <PasswordForm />
        </div>
      </main>
    </div>
  );
}
