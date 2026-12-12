import type { SurveyRecord } from "@/lib/survey/catalog";

export type AppStorageProviderName = "memory" | "file";

export type PersistedCollaborator = {
  email: string;
  displayName: string;
  role: "collaborator";
  /** Empty until the collaborator sets a password via their invite link. */
  passwordHash: string;
  assignedSurveyIds: string[];
  /** One-time set-password token (cleared after password is set). */
  inviteToken?: string;
  inviteExpiresAt?: string;
};

export type AppStateSnapshot = {
  version: 1;
  surveys: SurveyRecord[];
  collaborators: PersistedCollaborator[];
  /** Optional UI-set super-admin password hash. Empty means use the server bootstrap password. */
  superAdminPasswordHash?: string;
  updatedAt: string;
};

export type AppStateProvider = {
  readonly name: AppStorageProviderName;
  load(): AppStateSnapshot | null;
  save(snapshot: AppStateSnapshot): void;
};
