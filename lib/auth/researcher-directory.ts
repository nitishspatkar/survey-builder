import { randomBytes } from "node:crypto";
import {
  getCollaboratorFromAppState,
  getSuperAdminPasswordHashFromAppState,
  listCollaboratorsFromAppState,
  removeCollaboratorFromAppState,
  resetAppStateForTests,
  setSuperAdminPasswordHashInAppState,
  upsertCollaboratorInAppState,
} from "@/lib/app-state/runtime";
import { getCollaboratorEnvStatus } from "./collaborator-env";
import {
  createPasswordHash,
  isValidPasswordHashFormat,
  verifyPasswordHash,
} from "./password-hash";
import {
  getSuperAdminBootstrapConfig,
  getSuperAdminBootstrapStatus,
} from "./super-admin";
import { isSurveyContactEmail } from "@/lib/survey/settings";

export type ResearcherRole = "super_admin" | "collaborator";

export type ResearcherRecord = {
  email: string;
  displayName: string;
  role: ResearcherRole;
  passwordHash: string;
  assignedSurveyIds: string[];
};

export type CollaboratorPublicRecord = Omit<ResearcherRecord, "passwordHash"> & {
  invitePending?: boolean;
  inviteExpiresAt?: string;
};

const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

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
  const storedHash = getSuperAdminPasswordHashFromAppState();
  return {
    email: superAdmin.email,
    displayName: superAdmin.displayName,
    role: "super_admin",
    passwordHash:
      storedHash && isValidPasswordHashFormat(storedHash)
        ? storedHash
        : superAdmin.passwordHash,
    assignedSurveyIds: [],
  };
}

export const RESEARCHER_PASSWORD_MIN_LENGTH = 8;

export function changeResearcherPassword(input: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): { ok: true } | { ok: false; message: string } {
  const email = normalizeEmail(input.email);
  const currentPassword = input.currentPassword;
  const newPassword = input.newPassword;
  if (!currentPassword || !newPassword) {
    return { ok: false, message: "Enter the current password and a new password." };
  }
  if (newPassword.length < RESEARCHER_PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      message: `Use at least ${RESEARCHER_PASSWORD_MIN_LENGTH} characters for the new password.`,
    };
  }
  if (newPassword === currentPassword) {
    return { ok: false, message: "Choose a new password that is different from the current one." };
  }

  const researcher = findResearcherByEmail(email);
  if (!researcher || !researcher.passwordHash) {
    return { ok: false, message: "The current password is not correct." };
  }
  if (!verifyPasswordHash(currentPassword, researcher.passwordHash)) {
    return { ok: false, message: "The current password is not correct." };
  }

  const passwordHash = createPasswordHash(newPassword);
  if (researcher.role === "super_admin") {
    setSuperAdminPasswordHashInAppState(passwordHash);
    return { ok: true };
  }

  const collaborator = getCollaboratorFromAppState(email);
  if (!collaborator) {
    return { ok: false, message: "The current password is not correct." };
  }
  upsertCollaboratorInAppState({
    ...collaborator,
    passwordHash,
  });
  return { ok: true };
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

function toPublicCollaborator(
  collaborator: ReturnType<typeof listCollaboratorsFromAppState>[number],
): CollaboratorPublicRecord {
  const invitePending = Boolean(
    collaborator.inviteToken &&
      (!collaborator.passwordHash || !isValidPasswordHashFormat(collaborator.passwordHash)),
  );
  return {
    email: collaborator.email,
    displayName: collaborator.displayName,
    role: collaborator.role,
    assignedSurveyIds: [...collaborator.assignedSurveyIds],
    invitePending: invitePending || undefined,
    inviteExpiresAt: collaborator.inviteExpiresAt,
  };
}

export function listCollaborators(): CollaboratorPublicRecord[] {
  return listCollaboratorsFromAppState().map(toPublicCollaborator);
}

export function listCollaboratorsForSurvey(surveyId: string): CollaboratorPublicRecord[] {
  return listCollaboratorsFromAppState()
    .filter((collaborator) => collaborator.assignedSurveyIds.includes(surveyId))
    .map(toPublicCollaborator);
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
  if (!isSurveyContactEmail(email)) {
    throw new Error("Enter a valid email address.");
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
    inviteToken: existing?.inviteToken,
    inviteExpiresAt: existing?.inviteExpiresAt,
  });

  return toPublicCollaborator(saved);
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
  return toPublicCollaborator(saved);
}

export type SurveyInviteResult = {
  collaborator: CollaboratorPublicRecord;
  /** Present when the collaborator still needs to set a password. */
  invitePath: string | null;
  alreadyActive: boolean;
};

/** Invite (or re-invite) a collaborator to one survey. They get full access to it. */
export function inviteCollaboratorToSurvey(input: {
  email: string;
  displayName?: string;
  surveyId: string;
}): SurveyInviteResult {
  const email = normalizeEmail(input.email);
  if (!email || !isSurveyContactEmail(email)) {
    throw new Error("Enter a valid email address.");
  }
  const existing = getCollaboratorFromAppState(email);
  const displayName =
    input.displayName?.trim() ||
    existing?.displayName ||
    email.split("@")[0] ||
    "Collaborator";
  const assignedSurveyIds = [
    ...new Set([...(existing?.assignedSurveyIds ?? []), input.surveyId]),
  ];
  const hasPassword = Boolean(
    existing?.passwordHash && isValidPasswordHashFormat(existing.passwordHash),
  );

  if (hasPassword && existing) {
    const saved = upsertCollaboratorInAppState({
      ...existing,
      displayName,
      assignedSurveyIds,
    });
    return {
      collaborator: toPublicCollaborator(saved),
      invitePath: null,
      alreadyActive: true,
    };
  }

  const inviteToken = randomBytes(24).toString("base64url");
  const inviteExpiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  const saved = upsertCollaboratorInAppState({
    email,
    displayName,
    role: "collaborator",
    passwordHash: existing?.passwordHash ?? "",
    assignedSurveyIds,
    inviteToken,
    inviteExpiresAt,
  });
  return {
    collaborator: toPublicCollaborator(saved),
    invitePath: `/researcher/invite/${inviteToken}`,
    alreadyActive: false,
  };
}

export function unassignSurveyFromCollaborator(
  email: string,
  surveyId: string,
): CollaboratorPublicRecord | null {
  const existing = getCollaboratorFromAppState(normalizeEmail(email));
  if (!existing) {
    return null;
  }
  const assignedSurveyIds = existing.assignedSurveyIds.filter((id) => id !== surveyId);
  const saved = upsertCollaboratorInAppState({
    ...existing,
    assignedSurveyIds,
  });
  return toPublicCollaborator(saved);
}

export function getInviteByToken(token: string): {
  email: string;
  displayName: string;
  surveyIds: string[];
  expired: boolean;
} | null {
  const trimmed = token.trim();
  if (!trimmed) {
    return null;
  }
  const match = listCollaboratorsFromAppState().find(
    (collaborator) => collaborator.inviteToken === trimmed,
  );
  if (!match) {
    return null;
  }
  const expires = match.inviteExpiresAt ? Date.parse(match.inviteExpiresAt) : NaN;
  const expired = !Number.isFinite(expires) || expires < Date.now();
  return {
    email: match.email,
    displayName: match.displayName,
    surveyIds: [...match.assignedSurveyIds],
    expired,
  };
}

export function acceptCollaboratorInvite(input: {
  token: string;
  password: string;
  displayName?: string;
}): CollaboratorPublicRecord {
  const invite = getInviteByToken(input.token);
  if (!invite) {
    throw new Error("This invite link is invalid or has already been used.");
  }
  if (invite.expired) {
    throw new Error("This invite link has expired. Ask the survey owner for a new one.");
  }
  const existing = getCollaboratorFromAppState(invite.email);
  if (!existing) {
    throw new Error("This invite link is invalid or has already been used.");
  }
  const passwordHash = createPasswordHash(input.password);
  const saved = upsertCollaboratorInAppState({
    ...existing,
    displayName: input.displayName?.trim() || existing.displayName,
    passwordHash,
    inviteToken: undefined,
    inviteExpiresAt: undefined,
  });
  return toPublicCollaborator(saved);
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
  if (!matched.passwordHash || !isValidPasswordHashFormat(matched.passwordHash)) {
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
