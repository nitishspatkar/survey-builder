import { redirectIfAuthenticated } from "@/app/researcher/login/actions";
import { GitterBrand } from "@/components/gitter/brand";
import { getResearcherDirectoryStatus } from "@/lib/auth/researcher-directory";
import { LoginForm } from "./login-form";

export const instant = false;

export default async function ResearcherLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const query = await searchParams;
  await redirectIfAuthenticated(query.next);
  const directoryStatus = getResearcherDirectoryStatus();

  return (
    <div className="flex min-h-screen items-center justify-center bg-gitter-canvas px-6 py-10">
      <main className="flex w-full max-w-[400px] flex-col gap-5">
        <GitterBrand href="/" size="md" />
        <div>
          <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em] text-gitter-ink">
            Sign in
          </h1>
          <p className="mt-1.5 text-[15px] leading-6 text-gitter-muted">
            Survey builder for researchers.
            {process.env.NODE_ENV !== "production"
              ? " Demo credentials are filled in."
              : ""}
          </p>
        </div>

        {directoryStatus.ready ? (
          <LoginForm
            nextPath={query.next}
            fillDemoCredentials={process.env.NODE_ENV !== "production"}
          />
        ) : (
          <div className="space-y-3 rounded-[10px] border border-[#f3dca8] bg-gitter-warn-soft p-4 text-sm text-gitter-warn">
            <p className="font-medium">Researcher auth bootstrap is not configured.</p>
            <ul className="list-disc space-y-1 pl-5">
              {directoryStatus.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}
