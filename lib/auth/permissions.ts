import type { SessionPayload } from "./token";

export function canAccessSurvey(
  session: SessionPayload,
  surveyId: string,
): boolean {
  if (session.role === "super_admin") {
    return true;
  }
  return session.assignedSurveyIds.includes(surveyId);
}

