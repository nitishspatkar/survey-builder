import { createHash, randomBytes } from "node:crypto";
import { listSurveyResponses } from "./responses";

export function createBrowserSubmitToken(): string {
  return randomBytes(24).toString("base64url");
}

export function hashBrowserSubmitToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}

export async function isBrowserSubmitTokenUsed(
  surveyId: string,
  token: string,
): Promise<boolean> {
  const trimmed = token.trim();
  if (!trimmed) {
    return false;
  }
  const hash = hashBrowserSubmitToken(trimmed);
  const responses = await listSurveyResponses(surveyId);
  return responses.some(
    (response) => !response.staffTest && response.submitTokenHash === hash,
  );
}
