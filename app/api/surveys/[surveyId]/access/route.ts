import { NextResponse } from "next/server";
import {
  accessPasswordCookieName,
  accessPasswordsMatch,
  createAccessPasswordCookieValue,
  surveyRequiresAccessPassword,
} from "@/lib/survey/access-password";
import { getSurveyRecordById } from "@/lib/survey/catalog-store";
import { withSurveySettings } from "@/lib/survey/settings";

export async function POST(
  request: Request,
  context: { params: Promise<{ surveyId: string }> },
) {
  const { surveyId } = await context.params;
  const survey = getSurveyRecordById(surveyId);
  if (!survey) {
    return NextResponse.json({ ok: false, message: "Survey not found." }, { status: 404 });
  }

  const normalized = withSurveySettings(survey);
  if (!surveyRequiresAccessPassword(normalized.status, normalized.settings)) {
    return NextResponse.json({ ok: true });
  }

  let password = "";
  try {
    const body = (await request.json()) as { password?: string };
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json(
      { ok: false, message: "Enter the survey password." },
      { status: 400 },
    );
  }

  if (!accessPasswordsMatch(normalized.settings.accessPassword, password)) {
    return NextResponse.json(
      { ok: false, message: "That password is not correct." },
      { status: 403 },
    );
  }

  const response = NextResponse.json({ ok: true });
  const useSecureCookie =
    (process.env.AUTH_COOKIE_SECURE ?? "false").trim().toLowerCase() === "true";
  response.cookies.set(accessPasswordCookieName(surveyId), createAccessPasswordCookieValue(surveyId), {
    httpOnly: true,
    sameSite: "lax",
    secure: useSecureCookie,
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
