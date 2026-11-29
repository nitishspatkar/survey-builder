import type { SurveyRecord } from "@/lib/survey/catalog";

export type AppStorageProviderName = "memory" | "file";

export type PersistedCollaborator = {
  email: string;
  displayName: string;
  role: "collaborator";
  passwordHash: string;
  assignedSurveyIds: string[];
};

export type AppStateSnapshot = {
  version: 1;
  surveys: SurveyRecord[];
  collaborators: PersistedCollaborator[];
  updatedAt: string;
};

export type AppStateProvider = {
  readonly name: AppStorageProviderName;
  load(): AppStateSnapshot | null;
  save(snapshot: AppStateSnapshot): void;
};
