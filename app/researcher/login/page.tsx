import { redirectIfAuthenticated } from "@/app/researcher/login/actions";
import { TrellisBrand } from "@/components/trellis/brand";
import { getResearcherDirectoryStatus } from "@/lib/auth/researcher-directory";
import { LoginForm } from "./login-form";

export const instant = false;

export default async function ResearcherLoginPage() {
  await redirectIfAuthenticated();
  const directoryStatus = getResearcherDirectoryStatus();

  return (
    <div className="flex min-h-screen items-center justify-center bg-trellis-canvas px-6 py-10">
      <main className="flex w-full max-w-[400px] flex-col gap-5">
        <TrellisBrand href="/" size="md" />
        <div>
          <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em] text-trellis-ink">
            Sign in
          </h1>
          <p className="mt-1.5 text-[15px] leading-6 text-trellis-muted">
            Survey builder for researchers. Demo credentials are filled in.
          </p>
        </div>

        {directoryStatus.ready ? (
          <LoginForm />
        ) : (
          <div className="space-y-3 rounded-[10px] border border-[#f3dca8] bg-trellis-warn-soft p-4 text-sm text-trellis-warn">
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
