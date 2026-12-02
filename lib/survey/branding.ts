export const BRANDING_MAX_LOGOS = 4;
export const BRANDING_DEFAULT_ACCENT = "#2f5fe3";
export const BRANDING_LOGO_MAX_BYTES = 2 * 1024 * 1024;

export type SurveyBrandLogo = {
  fileId: string;
  originalName: string;
  mimeType: string;
  /** Optional accessible name, e.g. "University of Bern". */
  alt?: string;
};

export type SurveyBranding = {
  logos: SurveyBrandLogo[];
  /** Hex accent used for primary actions and highlights. */
  accentColor: string;
  /** Short institutional attribution under logos. */
  conductedBy: string;
};

export const DEFAULT_SURVEY_BRANDING: SurveyBranding = {
  logos: [],
  accentColor: BRANDING_DEFAULT_ACCENT,
  conductedBy: "",
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;
const LOGO_FILE_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidAccentColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

export function normalizeSurveyBranding(
  branding?: Partial<SurveyBranding> | null,
): SurveyBranding {
  const logos = Array.isArray(branding?.logos)
    ? branding!.logos
        .filter(
          (logo): logo is SurveyBrandLogo =>
            Boolean(logo) &&
            typeof logo === "object" &&
            typeof logo.fileId === "string" &&
            LOGO_FILE_ID_RE.test(logo.fileId) &&
            typeof logo.originalName === "string" &&
            typeof logo.mimeType === "string",
        )
        .slice(0, BRANDING_MAX_LOGOS)
        .map((logo) => ({
          fileId: logo.fileId,
          originalName: logo.originalName,
          mimeType: logo.mimeType,
          alt: typeof logo.alt === "string" && logo.alt.trim() ? logo.alt.trim() : undefined,
        }))
    : [];

  const accentRaw =
    typeof branding?.accentColor === "string" ? branding.accentColor.trim() : "";
  const accentColor = isValidAccentColor(accentRaw)
    ? accentRaw.toLowerCase()
    : BRANDING_DEFAULT_ACCENT;

  const conductedBy =
    typeof branding?.conductedBy === "string" ? branding.conductedBy.trim().slice(0, 240) : "";

  return { logos, accentColor, conductedBy };
}

export function brandingLogoUrl(surveyId: string, fileId: string): string {
  return `/api/surveys/${encodeURIComponent(surveyId)}/branding/logo/${encodeURIComponent(fileId)}`;
}

/** Darken a #rrggbb accent slightly for hover states. */
export function darkenAccent(hex: string, amount = 0.12): string {
  if (!isValidAccentColor(hex)) {
    return BRANDING_DEFAULT_ACCENT;
  }
  const raw = hex.slice(1);
  const channels = [0, 2, 4].map((offset) => {
    const value = Number.parseInt(raw.slice(offset, offset + 2), 16);
    return Math.max(0, Math.min(255, Math.round(value * (1 - amount))));
  });
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
