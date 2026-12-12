import { isFileUploadAnswer } from "./uploads/constants";
import { deleteSurveyUpload } from "./uploads/storage";
import type { SurveyResponseRecord } from "./storage/types";

export function fileIdsFromResponse(response: SurveyResponseRecord): string[] {
  const ids: string[] = [];
  for (const value of Object.values(response.answers)) {
    if (!isFileUploadAnswer(value)) {
      continue;
    }
    for (const file of value.files) {
      ids.push(file.fileId);
    }
  }
  return ids;
}

export function deleteResponseUploads(
  surveyId: string,
  response: SurveyResponseRecord,
): void {
  for (const fileId of fileIdsFromResponse(response)) {
    try {
      deleteSurveyUpload(surveyId, fileId);
    } catch {
      // Invalid leftover ids should not block response deletion.
    }
  }
}
