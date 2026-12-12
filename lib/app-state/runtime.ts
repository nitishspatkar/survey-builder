import { parseCollaboratorEntriesFromEnv } from "@/lib/auth/collaborator-env";
import { getSurveySeedsFromEnv } from "@/lib/survey/demo-survey";
import type { SurveyRecord } from "@/lib/survey/catalog";
import { createFileAppStateProvider } from "./file-provider";
import { createMemoryAppStateProvider } from "./memory-provider";
import type {
  AppStateProvider,
  AppStateSnapshot,
  AppStorageProviderName,
  PersistedCollaborator,
} from "./types";

type RuntimeState = {
  surveys: Map<string, SurveyRecord>;
  collaborators: Map<string, PersistedCollaborator>;
  superAdminPasswordHash: string;
  loaded: boolean;
};

const RUNTIME_KEY = "__surveyBuilderAppStateRuntime__";
const PROVIDER_KEY = "__surveyBuilderAppStateProvider__";

function getRuntime(): RuntimeState {
  const globalState = globalThis as typeof globalThis & {
    [RUNTIME_KEY]?: RuntimeState;
  };
  if (!globalState[RUNTIME_KEY]) {
    globalState[RUNTIME_KEY] = {
      surveys: new Map(),
      collaborators: new Map(),
      superAdminPasswordHash: "",
      loaded: false,
    };
  }
  return globalState[RUNTIME_KEY];
}

export function getConfiguredAppStorageProviderName(): AppStorageProviderName {
  const configured = (process.env.APP_STORAGE_PROVIDER ?? "memory")
    .trim()
    .toLowerCase();
  return configured === "file" ? "file" : "memory";
}

function getProvider(): AppStateProvider {
  const globalState = globalThis as typeof globalThis & {
    [PROVIDER_KEY]?: AppStateProvider;
  };
  if (!globalState[PROVIDER_KEY]) {
    globalState[PROVIDER_KEY] =
      getConfiguredAppStorageProviderName() === "file"
        ? createFileAppStateProvider()
        : createMemoryAppStateProvider();
  }
  return globalState[PROVIDER_KEY];
}

function seedRuntime(runtime: RuntimeState): void {
  runtime.surveys.clear();
  runtime.collaborators.clear();
  runtime.superAdminPasswordHash = "";

  // Do not auto-insert demo-survey. Only optional SURVEYS_JSON env bootstrap.
  // Surveys created in the UI persist via the file provider / data volume.
  for (const survey of getSurveySeedsFromEnv()) {
    runtime.surveys.set(survey.id, structuredClone(survey));
  }

  try {
    for (const collaborator of parseCollaboratorEntriesFromEnv()) {
      runtime.collaborators.set(collaborator.email, {
        email: collaborator.email,
        displayName: collaborator.displayName,
        role: "collaborator",
        passwordHash: collaborator.passwordHash,
        assignedSurveyIds: [...collaborator.assignedSurveyIds],
      });
    }
  } catch {
    // Env validation is handled by directory status checks.
  }
}

function hydrateFromSnapshot(
  runtime: RuntimeState,
  snapshot: AppStateSnapshot,
): void {
  runtime.surveys.clear();
  runtime.collaborators.clear();
  runtime.superAdminPasswordHash =
    typeof snapshot.superAdminPasswordHash === "string"
      ? snapshot.superAdminPasswordHash.trim()
      : "";
  for (const survey of snapshot.surveys) {
    if (survey?.id) {
      runtime.surveys.set(survey.id, structuredClone(survey));
    }
  }
  for (const collaborator of snapshot.collaborators) {
    if (collaborator?.email) {
      runtime.collaborators.set(collaborator.email, {
        email: collaborator.email,
        displayName: collaborator.displayName,
        role: "collaborator",
        passwordHash: collaborator.passwordHash,
        assignedSurveyIds: [...(collaborator.assignedSurveyIds ?? [])],
        inviteToken: collaborator.inviteToken,
        inviteExpiresAt: collaborator.inviteExpiresAt,
      });
    }
  }
}

function writeSnapshot(runtime: RuntimeState): void {
  const snapshot: AppStateSnapshot = {
    version: 1,
    surveys: [...runtime.surveys.values()].map((survey) => structuredClone(survey)),
    collaborators: [...runtime.collaborators.values()].map((collaborator) => ({
      ...collaborator,
      assignedSurveyIds: [...collaborator.assignedSurveyIds],
    })),
    ...(runtime.superAdminPasswordHash
      ? { superAdminPasswordHash: runtime.superAdminPasswordHash }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  getProvider().save(snapshot);
}

function ensureLoaded(): RuntimeState {
  const runtime = getRuntime();
  if (runtime.loaded) {
    return runtime;
  }

  const loaded = getProvider().load();
  // Honor any valid snapshot, including an empty survey list — never re-seed
  // over durable state (e.g. after the researcher deletes every survey).
  if (loaded) {
    hydrateFromSnapshot(runtime, loaded);
    runtime.loaded = true;
    return runtime;
  }

  seedRuntime(runtime);
  runtime.loaded = true;
  // Persist initial seed for file provider so restarts keep baseline state.
  if (getProvider().name === "file") {
    writeSnapshot(runtime);
  }
  return runtime;
}

export function persistAppState(): void {
  writeSnapshot(ensureLoaded());
}

export function listSurveysFromAppState(): SurveyRecord[] {
  return [...ensureLoaded().surveys.values()].map((survey) => structuredClone(survey));
}

export function getSurveyFromAppState(surveyId: string): SurveyRecord | null {
  const survey = ensureLoaded().surveys.get(surveyId);
  return survey ? structuredClone(survey) : null;
}

export function surveyExistsInAppState(surveyId: string): boolean {
  return ensureLoaded().surveys.has(surveyId);
}

export function upsertSurveyInAppState(survey: SurveyRecord): SurveyRecord {
  const runtime = ensureLoaded();
  const next = structuredClone(survey);
  runtime.surveys.set(next.id, next);
  persistAppState();
  return structuredClone(next);
}

export function removeSurveyFromAppState(surveyId: string): boolean {
  const runtime = ensureLoaded();
  const removed = runtime.surveys.delete(surveyId);
  if (removed) {
    persistAppState();
  }
  return removed;
}

export function listCollaboratorsFromAppState(): PersistedCollaborator[] {
  return [...ensureLoaded().collaborators.values()]
    .map((collaborator) => ({
      ...collaborator,
      assignedSurveyIds: [...collaborator.assignedSurveyIds],
    }))
    .sort((a, b) => a.email.localeCompare(b.email));
}

export function getCollaboratorFromAppState(
  email: string,
): PersistedCollaborator | null {
  const collaborator = ensureLoaded().collaborators.get(email.trim().toLowerCase());
  if (!collaborator) {
    return null;
  }
  return {
    ...collaborator,
    assignedSurveyIds: [...collaborator.assignedSurveyIds],
  };
}

export function upsertCollaboratorInAppState(
  collaborator: PersistedCollaborator,
): PersistedCollaborator {
  const runtime = ensureLoaded();
  const next = {
    ...collaborator,
    email: collaborator.email.trim().toLowerCase(),
    role: "collaborator" as const,
    assignedSurveyIds: [...collaborator.assignedSurveyIds],
  };
  runtime.collaborators.set(next.email, next);
  persistAppState();
  return {
    ...next,
    assignedSurveyIds: [...next.assignedSurveyIds],
  };
}

export function getSuperAdminPasswordHashFromAppState(): string {
  return ensureLoaded().superAdminPasswordHash;
}

export function setSuperAdminPasswordHashInAppState(passwordHash: string): void {
  const runtime = ensureLoaded();
  runtime.superAdminPasswordHash = passwordHash.trim();
  persistAppState();
}

export function removeCollaboratorFromAppState(email: string): boolean {
  const runtime = ensureLoaded();
  const removed = runtime.collaborators.delete(email.trim().toLowerCase());
  if (removed) {
    persistAppState();
  }
  return removed;
}

export function resetAppStateForTests(provider?: AppStateProvider): void {
  const globalState = globalThis as typeof globalThis & {
    [RUNTIME_KEY]?: RuntimeState;
    [PROVIDER_KEY]?: AppStateProvider;
  };
  delete globalState[RUNTIME_KEY];
  if (provider) {
    globalState[PROVIDER_KEY] = provider;
  } else {
    delete globalState[PROVIDER_KEY];
  }
}

export function getActiveAppStorageProviderName(): AppStorageProviderName {
  return getProvider().name;
}
