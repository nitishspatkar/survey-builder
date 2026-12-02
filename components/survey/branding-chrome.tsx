import {
  brandingLogoUrl,
  type SurveyBranding,
} from "@/lib/survey/branding";

export function SurveyLogoRow({
  surveyId,
  branding,
  className,
}: {
  surveyId: string;
  branding: SurveyBranding;
  className?: string;
}) {
  if (branding.logos.length === 0 && !branding.conductedBy) {
    return null;
  }

  return (
    <div className={className}>
      {branding.logos.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {branding.logos.map((logo) => (
            <img
              key={logo.fileId}
              src={brandingLogoUrl(surveyId, logo.fileId)}
              alt={logo.alt || logo.originalName || "Institution logo"}
              className="h-10 w-auto max-w-[160px] object-contain sm:h-12"
            />
          ))}
        </div>
      ) : null}
      {branding.conductedBy ? (
        <p
          className={`m-0 text-[14px] leading-5 text-gitter-muted ${
            branding.logos.length > 0 ? "mt-3" : ""
          }`}
        >
          {branding.conductedBy}
        </p>
      ) : null}
    </div>
  );
}

export function PoweredByGitter({ className }: { className?: string }) {
  return (
    <p
      className={
        className ??
        "m-0 flex items-center gap-2 text-[12.5px] text-gitter-muted"
      }
    >
      <img
        src="/gitter-mark.svg"
        alt=""
        aria-hidden
        className="h-4 w-4 object-contain opacity-80"
      />
      Powered by Gitter
    </p>
  );
}
