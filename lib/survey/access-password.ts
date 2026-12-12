import { createHmac, timingSafeEqual } from "node:crypto";
import type { SurveySettings } from "./settings";

const ACCESS_TTL_SECONDS = 60 * 60 * 12;

export function accessPasswordCookieName(surveyId: string): string {
  return `gitter_survey_access_${surveyId}`;
}

export function surveyRequiresAccessPassword(
  status: string,
  settings: Pick<SurveySettings, "accessPassword">,
  staffTest = false,
): boolean {
  return (
    status === "open" &&
    !staffTest &&
    Boolean(settings.accessPassword.trim())
  );
}

export function accessPasswordsMatch(expected: string, given: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(given);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

function getAccessSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET?.trim() ?? "";
  if (!secret) {
    throw new Error("Missing AUTH_SESSION_SECRET");
  }
  return secret;
}

function sign(value: string): string {
  return createHmac("sha256", getAccessSecret()).update(value).digest("base64url");
}

export function createAccessPasswordCookieValue(
  surveyId: string,
  now = Date.now(),
): string {
  const exp = Math.floor(now / 1000) + ACCESS_TTL_SECONDS;
  const payload = `${surveyId}.${exp}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyAccessPasswordCookieValue(
  surveyId: string,
  value: string | null | undefined,
  now = Date.now(),
): boolean {
  if (!value) {
    return false;
  }
  const parts = value.split(".");
  if (parts.length !== 3) {
    return false;
  }
  const [cookieSurveyId, expRaw, signature] = parts;
  if (cookieSurveyId !== surveyId) {
    return false;
  }
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp * 1000 <= now) {
    return false;
  }
  const expected = sign(`${cookieSurveyId}.${expRaw}`);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function readRequestCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

export function requestHasAccessPassword(
  request: Request,
  surveyId: string,
  status: string,
  settings: Pick<SurveySettings, "accessPassword">,
  staffTest = false,
): boolean {
  if (!surveyRequiresAccessPassword(status, settings, staffTest)) {
    return true;
  }
  return verifyAccessPasswordCookieValue(
    surveyId,
    readRequestCookie(request, accessPasswordCookieName(surveyId)),
  );
}
