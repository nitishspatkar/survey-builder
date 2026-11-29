import {
  getCollaboratorFromAppState,
  listCollaboratorsFromAppState,
  removeCollaboratorFromAppState,
  resetAppStateForTests,
  upsertCollaboratorInAppState,
} from "@/lib/app-state/runtime";
import { getCollaboratorEnvStatus } from "./collaborator-env";
import {
  createPasswordHash,
  verifyPasswordHash,
} from "./password-hash";
import {
  getSuperAdminBootstrapConfig,
  getSuperAdminBootstrapStatus,
} from "./super-admin";

export type ResearcherRole = "super_admin" | "collaborator";

export type ResearcherRecord = {
  email: string;
  displayName: string;
  role: ResearcherRole;
  passwordHash: string;
  assignedSurveyIds: string[];
};

export type CollaboratorPublicRecord = Omit<ResearcherRecord, "passwordHash">;

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function resetCollaboratorStoreForTests(): void {
  resetAppStateForTests();
}

export function getResearcherDirectoryStatus(): {
  ready: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  const superAdminStatus = getSuperAdminBootstrapStatus();
  if (!superAdminStatus.ready) {
    issues.push(...superAdminStatus.issues);
  }

  const collaboratorStatus = getCollaboratorEnvStatus();
  if (!collaboratorStatus.ready) {
    issues.push(...collaboratorStatus.issues);
  }

  return { ready: issues.length === 0, issues };
}

function getSuperAdminRecord(): ResearcherRecord {
  const superAdmin = getSuperAdminBootstrapConfig();
  return {
    email: superAdmin.email,
    displayName: superAdmin.displayName,
    role: "super_admin",
    passwordHash: superAdmin.passwordHash,
    assignedSurveyIds: [],
  };
}

export function getResearcherDirectory(): ResearcherRecord[] {
  const status = getResearcherDirectoryStatus();
  if (!status.ready) {
    throw new Error(`Researcher directory is not configured: ${status.issues.join(", ")}`);
  }

  return [
    getSuperAdminRecord(),
    ...listCollaboratorsFromAppState().map((collaborator) => ({
      email: collaborator.email,
      displayName: collaborator.displayName,
      role: collaborator.role,
      passwordHash: collaborator.passwordHash,
      assignedSurveyIds: [...collaborator.assignedSurveyIds],
    })),
  ];
}

export function findResearcherByEmail(email: string): ResearcherRecord | null {
  const normalized = normalizeEmail(email);
  return getResearcherDirectory().find((record) => record.email === normalized) ?? null;
}

export function listCollaborators(): CollaboratorPublicRecord[] {
  return listCollaboratorsFromAppState().map((collaborator) => ({
    email: collaborator.email,
    displayName: collaborator.displayName,
    role: collaborator.role,
    assignedSurveyIds: [...collaborator.assignedSurveyIds],
  }));
}

export function upsertCollaborator(input: {
  email: string;
  displayName: string;
  password?: string;
  assignedSurveyIds?: string[];
}): CollaboratorPublicRecord {
  const email = normalizeEmail(input.email);
  const displayName = input.displayName.trim();
  if (!email || !displayName) {
    throw new Error("Collaborator email and display name are required.");
  }

  const existing = getCollaboratorFromAppState(email);
  if (!existing && !input.password) {
    throw new Error("Password is required when creating a collaborator.");
  }

  const passwordHash = input.password
    ? createPasswordHash(input.password)
    : existing!.passwordHash;

  const saved = upsertCollaboratorInAppState({
    email,
    displayName,
    role: "collaborator",
    passwordHash,
    assignedSurveyIds: [
      ...new Set(
        (input.assignedSurveyIds ?? existing?.assignedSurveyIds ?? []).filter(Boolean),
      ),
    ],
  });

  return {
    email: saved.email,
    displayName: saved.displayName,
    role: saved.role,
    assignedSurveyIds: [...saved.assignedSurveyIds],
  };
}

export function removeCollaborator(email: string): boolean {
  return removeCollaboratorFromAppState(email);
}

export function assignSurveyToCollaborator(
  email: string,
  surveyId: string,
): CollaboratorPublicRecord | null {
  const existing = getCollaboratorFromAppState(normalizeEmail(email));
  if (!existing) {
    return null;
  }
  const assignedSurveyIds = existing.assignedSurveyIds.includes(surveyId)
    ? existing.assignedSurveyIds
    : [...existing.assignedSurveyIds, surveyId];
  const saved = upsertCollaboratorInAppState({
    ...existing,
    assignedSurveyIds,
  });
  return {
    email: saved.email,
    displayName: saved.displayName,
    role: saved.role,
    assignedSurveyIds: [...saved.assignedSurveyIds],
  };
}

export function authenticateResearcher(
  email: string,
  password: string,
): Omit<ResearcherRecord, "passwordHash"> | null {
  const normalizedEmail = normalizeEmail(email);
  const directory = getResearcherDirectory();
  const matched = directory.find((r) => r.email === normalizedEmail);
  if (!matched) {
    return null;
  }
  if (!verifyPasswordHash(password, matched.passwordHash)) {
    return null;
  }

  return {
    email: matched.email,
    displayName: matched.displayName,
    role: matched.role,
    assignedSurveyIds: matched.assignedSurveyIds,
  };
}
