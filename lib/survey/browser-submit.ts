import { createHash } from "node:crypto";
import { listSurveyResponses } from "./responses";

export function hashBrowserSubmitToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}

export async function findLiveResponseBySubmitToken(
  surveyId: string,
  token: string,
) {
  const trimmed = token.trim();
  if (!trimmed) {
    return null;
  }
  const hash = hashBrowserSubmitToken(trimmed);
  const responses = await listSurveyResponses(surveyId);
  return (
    responses.find(
      (response) => !response.staffTest && response.submitTokenHash === hash,
    ) ?? null
  );
}

export async function isBrowserSubmitTokenUsed(
  surveyId: string,
  token: string,
): Promise<boolean> {
  return Boolean(await findLiveResponseBySubmitToken(surveyId, token));
}
