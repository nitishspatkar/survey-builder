import Link from "next/link";

export function ResearcherHelpLink({ className }: { className?: string }) {
  return (
    <Link
      href="/researcher/help"
      className={
        className ??
        "rounded-lg px-2 py-1.5 text-sm text-gitter-muted no-underline hover:bg-[#eef2f7]"
      }
    >
      Guide
    </Link>
  );
}
