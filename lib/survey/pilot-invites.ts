import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export type PilotInviteRecord = {
  id: string;
  surveyId: string;
  email: string;
  token: string;
  createdAt: string;
  /** Cleared when the invite is revoked. */
  revokedAt?: string;
  /** First time the invitee opened / started via this link. */
  openedAt?: string;
  /** Last attempt id started with this invite. */
  lastAttemptId?: string;
  /** Set when this invite has submitted one completed response. */
  completedAt?: string;
  responseId?: string;
};

export type PilotInvitePublic = {
  id: string;
  email: string;
  createdAt: string;
  revoked: boolean;
  opened: boolean;
  invitePath: string;
};

type InviteStore = Map<string, PilotInviteRecord[]>;

const STORE_KEY = "__surveyBuilderPilotInvitesStore__";
const LOADED_KEY = "__surveyBuilderPilotInvitesLoaded__";
const TIMER_KEY = "__surveyBuilderPilotInvitesTimer__";

type GlobalState = typeof globalThis & {
  [STORE_KEY]?: InviteStore;
  [LOADED_KEY]?: boolean;
  [TIMER_KEY]?: ReturnType<typeof setTimeout> | null;
};

function persistenceEnabled(): boolean {
  return process.env.SURVEY_PILOT_INVITES_PERSIST !== "0";
}

function resolveInvitesFilePath(): string {
  return (
    process.env.SURVEY_PILOT_INVITES_FILE?.trim() ||
    path.join(process.cwd(), "data", "survey-pilot-invites.json")
  );
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isInviteRecord(value: unknown): value is PilotInviteRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<PilotInviteRecord>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.surveyId === "string" &&
    typeof candidate.email === "string" &&
    typeof candidate.token === "string" &&
    typeof candidate.createdAt === "string"
  );
}

function loadFromDisk(store: InviteStore): void {
  try {
    const raw = readFileSync(/*turbopackIgnore: true*/ resolveInvitesFilePath(), "utf8");
    const parsed: unknown = JSON.parse(raw);
    const invites =
      parsed && typeof parsed === "object" && Array.isArray((parsed as { invites?: unknown }).invites)
        ? ((parsed as { invites: unknown[] }).invites as unknown[])
        : [];
    for (const item of invites) {
      if (!isInviteRecord(item)) {
        continue;
      }
      const list = store.get(item.surveyId) ?? [];
      list.push({ ...item, email: normalizeEmail(item.email) });
      store.set(item.surveyId, list);
    }
  } catch {
    // Missing/corrupt file: start empty.
  }
}

function getStore(): InviteStore {
  const globalState = globalThis as GlobalState;
  if (!globalState[STORE_KEY]) {
    globalState[STORE_KEY] = new Map();
  }
  if (!globalState[LOADED_KEY]) {
    globalState[LOADED_KEY] = true;
    if (persistenceEnabled()) {
      loadFromDisk(globalState[STORE_KEY]);
    }
  }
  return globalState[STORE_KEY];
}

export function flushPilotInvitesToDisk(): void {
  if (!persistenceEnabled()) {
    return;
  }
  const globalState = globalThis as GlobalState;
  if (globalState[TIMER_KEY]) {
    clearTimeout(globalState[TIMER_KEY]);
    globalState[TIMER_KEY] = null;
  }
  const filePath = resolveInvitesFilePath();
  const invites = [...getStore().values()].flat();
  try {
    mkdirSync(/*turbopackIgnore: true*/ path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.tmp`;
    writeFileSync(
      /*turbopackIgnore: true*/ tempPath,
      JSON.stringify({ version: 1, invites }),
      "utf8",
    );
    renameSync(/*turbopackIgnore: true*/ tempPath, filePath);
  } catch {
    // Invite tracking must never break publish flows.
  }
}

function persistSoon(): void {
  if (!persistenceEnabled()) {
    return;
  }
  const globalState = globalThis as GlobalState;
  if (globalState[TIMER_KEY]) {
    return;
  }
  const timer = setTimeout(() => {
    globalState[TIMER_KEY] = null;
    flushPilotInvitesToDisk();
  }, 400);
  timer.unref?.();
  globalState[TIMER_KEY] = timer;
}

export function resetPilotInvitesForTests(): void {
  const globalState = globalThis as GlobalState;
  if (globalState[TIMER_KEY]) {
    clearTimeout(globalState[TIMER_KEY]);
    globalState[TIMER_KEY] = null;
  }
  globalState[STORE_KEY] = new Map();
  globalState[LOADED_KEY] = true;
}

function invitePathFor(surveyId: string, token: string, publicSlug?: string): string {
  const segment = publicSlug?.trim() || surveyId;
  return `/s/${encodeURIComponent(segment)}?invite=${encodeURIComponent(token)}`;
}

function toPublic(
  invite: PilotInviteRecord,
  publicSlug?: string,
): PilotInvitePublic {
  return {
    id: invite.id,
    email: invite.email,
    createdAt: invite.createdAt,
    revoked: Boolean(invite.revokedAt),
    opened: Boolean(invite.openedAt),
    invitePath: invitePathFor(invite.surveyId, invite.token, publicSlug),
  };
}

export function listPilotInviteResponseLinks(
  surveyId: string,
): Array<{ responseId: string; email: string }> {
  return (getStore().get(surveyId) ?? [])
    .filter((invite) => Boolean(invite.responseId))
    .map((invite) => ({ responseId: invite.responseId!, email: invite.email }));
}

export function listPilotInvites(
  surveyId: string,
  options?: { includeRevoked?: boolean; publicSlug?: string },
): PilotInvitePublic[] {
  const includeRevoked = Boolean(options?.includeRevoked);
  return (getStore().get(surveyId) ?? [])
    .filter((invite) => includeRevoked || !invite.revokedAt)
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((invite) => toPublic(invite, options?.publicSlug));
}

export function createPilotInvite(input: {
  surveyId: string;
  email: string;
  publicSlug?: string;
  now?: Date;
}): { invite: PilotInvitePublic; created: boolean } {
  const email = normalizeEmail(input.email);
  if (!email || !email.includes("@")) {
    throw new Error("Enter a valid email address.");
  }

  const store = getStore();
  const existing = (store.get(input.surveyId) ?? []).find(
    (invite) => invite.email === email && !invite.revokedAt,
  );
  if (existing) {
    return {
      invite: toPublic(existing, input.publicSlug),
      created: false,
    };
  }

  const stamp = (input.now ?? new Date()).toISOString();
  const record: PilotInviteRecord = {
    id: randomBytes(12).toString("hex"),
    surveyId: input.surveyId,
    email,
    token: randomBytes(24).toString("base64url"),
    createdAt: stamp,
  };
  store.set(input.surveyId, [...(store.get(input.surveyId) ?? []), record]);
  persistSoon();
  return {
    invite: toPublic(record, input.publicSlug),
    created: true,
  };
}

export function revokePilotInvite(surveyId: string, inviteId: string): PilotInvitePublic | null {
  const list = getStore().get(surveyId) ?? [];
  const invite = list.find((item) => item.id === inviteId);
  if (!invite) {
    return null;
  }
  if (!invite.revokedAt) {
    invite.revokedAt = new Date().toISOString();
    persistSoon();
  }
  return toPublic(invite);
}

export function revokePilotInviteByEmail(
  surveyId: string,
  email: string,
): PilotInvitePublic | null {
  const normalized = normalizeEmail(email);
  const invite = (getStore().get(surveyId) ?? []).find(
    (item) => item.email === normalized && !item.revokedAt,
  );
  if (!invite) {
    return null;
  }
  return revokePilotInvite(surveyId, invite.id);
}

export function getActivePilotInviteByToken(
  surveyId: string,
  token: string,
): PilotInviteRecord | null {
  const trimmed = token.trim();
  if (!trimmed) {
    return null;
  }
  const invite = (getStore().get(surveyId) ?? []).find(
    (item) => item.token === trimmed && !item.revokedAt,
  );
  return invite ? { ...invite } : null;
}

/** Resolve an invite token across surveys (for /s/[ref]?invite=…). */
export function findActivePilotInviteByToken(token: string): PilotInviteRecord | null {
  const trimmed = token.trim();
  if (!trimmed) {
    return null;
  }
  for (const list of getStore().values()) {
    const match = list.find((item) => item.token === trimmed && !item.revokedAt);
    if (match) {
      return { ...match };
    }
  }
  return null;
}

export function markPilotInviteCompleted(input: {
  surveyId: string;
  inviteId: string;
  responseId: string;
  now?: Date;
}): PilotInviteRecord | null {
  const invite = (getStore().get(input.surveyId) ?? []).find(
    (item) => item.id === input.inviteId,
  );
  if (!invite || invite.revokedAt) {
    return null;
  }
  if (!invite.completedAt) {
    invite.completedAt = (input.now ?? new Date()).toISOString();
    invite.responseId = input.responseId;
    persistSoon();
  }
  return { ...invite };
}

export function markPilotInviteOpened(input: {
  surveyId: string;
  inviteId: string;
  attemptId?: string;
  now?: Date;
}): PilotInviteRecord | null {
  const invite = (getStore().get(input.surveyId) ?? []).find(
    (item) => item.id === input.inviteId,
  );
  if (!invite || invite.revokedAt) {
    return null;
  }
  const stamp = (input.now ?? new Date()).toISOString();
  if (!invite.openedAt) {
    invite.openedAt = stamp;
  }
  if (input.attemptId) {
    invite.lastAttemptId = input.attemptId;
  }
  persistSoon();
  return { ...invite };
}

export function deletePilotInvitesForSurvey(surveyId: string): void {
  const store = getStore();
  if (store.delete(surveyId)) {
    persistSoon();
  }
}
