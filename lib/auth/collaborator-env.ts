import type { PersistedCollaborator } from "@/lib/app-state/types";
import { isValidPasswordHashFormat } from "./password-hash";

type CollaboratorJsonEntry = {
  email?: unknown;
  displayName?: unknown;
  passwordHash?: unknown;
  assignedSurveyIds?: unknown;
};

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function parseCollaboratorEntriesFromEnv(): PersistedCollaborator[] {
  const raw = process.env.COLLABORATOR_ACCOUNTS_JSON?.trim() ?? "";
  if (!raw) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("COLLABORATOR_ACCOUNTS_JSON is not valid JSON.");
  }

  if (!Array.isArray(parsed)) {
    throw new Error("COLLABORATOR_ACCOUNTS_JSON must be a JSON array.");
  }

  const collaborators: PersistedCollaborator[] = [];
  for (const item of parsed as CollaboratorJsonEntry[]) {
    const email = typeof item.email === "string" ? normalizeEmail(item.email) : "";
    const displayName =
      typeof item.displayName === "string" && item.displayName.trim()
        ? item.displayName.trim()
        : "";
    const passwordHash =
      typeof item.passwordHash === "string" ? item.passwordHash.trim() : "";
    const assignedSurveyIds = Array.isArray(item.assignedSurveyIds)
      ? item.assignedSurveyIds.filter((id): id is string => typeof id === "string")
      : [];

    if (!email || !displayName || !passwordHash) {
      throw new Error(
        "Each collaborator entry requires email, displayName, and passwordHash.",
      );
    }

    if (!isValidPasswordHashFormat(passwordHash)) {
      throw new Error(`Collaborator passwordHash has invalid format for ${email}.`);
    }

    collaborators.push({
      email,
      displayName,
      role: "collaborator",
      passwordHash,
      assignedSurveyIds,
    });
  }

  return collaborators;
}

export function getCollaboratorEnvStatus(): { ready: boolean; issues: string[] } {
  try {
    parseCollaboratorEntriesFromEnv();
    return { ready: true, issues: [] };
  } catch (error) {
    return {
      ready: false,
      issues: [
        error instanceof Error ? error.message : "Invalid collaborator config.",
      ],
    };
  }
}
