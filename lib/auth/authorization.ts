import "server-only";

import { redirect } from "next/navigation";
import {
  getEffectiveAssignedSurveyIds,
  sessionCanAccessSurvey,
} from "./access";
import { canAccessSurvey } from "./permissions";
import { getResearcherSession, type SessionPayload } from "./session";

export { getEffectiveAssignedSurveyIds, sessionCanAccessSurvey };

export async function requireSuperAdminSession(): Promise<SessionPayload> {
  const session = await getResearcherSession();
  if (!session) {
    redirect("/researcher/login");
  }
  if (session.role !== "super_admin") {
    redirect("/researcher/dashboard?forbidden=super_admin");
  }
  return session;
}

export async function requireResearcherApiSession(): Promise<SessionPayload | null> {
  return getResearcherSession();
}

export async function requireSurveyAccess(
  surveyId: string,
): Promise<SessionPayload> {
  const session = await getResearcherSession();
  if (!session) {
    redirect("/researcher/login");
  }
  if (!sessionCanAccessSurvey(session, surveyId)) {
    redirect("/researcher/dashboard?forbidden=survey");
  }
  return session;
}

export async function hasSurveyAccess(surveyId: string): Promise<boolean> {
  const session = await getResearcherSession();
  if (!session) {
    return false;
  }
  return sessionCanAccessSurvey(session, surveyId);
}

export { canAccessSurvey };
