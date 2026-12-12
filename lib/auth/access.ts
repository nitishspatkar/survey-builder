import { findResearcherByEmail } from "./researcher-directory";
import type { SessionPayload } from "./token";

export function getEffectiveAssignedSurveyIds(session: SessionPayload): string[] {
  if (session.role === "super_admin") {
    return [];
  }
  const live = findResearcherByEmail(session.email);
  // A removed collaborator must lose access immediately, even if the session cookie is still valid.
  return live?.assignedSurveyIds ?? [];
}

export function sessionCanAccessSurvey(
  session: SessionPayload,
  surveyId: string,
): boolean {
  if (session.role === "super_admin") {
    return true;
  }
  return getEffectiveAssignedSurveyIds(session).includes(surveyId);
}
