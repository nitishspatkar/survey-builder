import { InviteAcceptForm } from "./invite-accept-form";

type InvitePageProps = {
  params: Promise<{ token: string }>;
};

export const instant = false;

export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;
  return (
    <div className="flex min-h-screen items-center justify-center bg-gitter-canvas px-6 py-16">
      <div className="w-full max-w-[420px] rounded-[16px] border border-gitter-line bg-white p-8 shadow-[0_16px_40px_rgba(15,23,42,0.08)]">
        <h1 className="m-0 text-[26px] font-semibold tracking-[-0.02em]">Join as collaborator</h1>
        <p className="mt-2 text-[14.5px] leading-6 text-gitter-muted">
          Choose a password to access the survey you were invited to. You will have full edit access.
        </p>
        <InviteAcceptForm token={token} />
      </div>
    </div>
  );
}
