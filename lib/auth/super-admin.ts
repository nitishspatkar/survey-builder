import {
  createPasswordHash,
  isValidPasswordHashFormat,
  verifyPasswordHash,
} from "./password-hash";

type BootstrapIssueCode =
  | "MISSING_SUPER_ADMIN_EMAIL"
  | "MISSING_SUPER_ADMIN_PASSWORD"
  | "INVALID_SUPER_ADMIN_PASSWORD_HASH_FORMAT";

export type SuperAdminBootstrapStatus = {
  ready: boolean;
  issues: BootstrapIssueCode[];
};

export type SuperAdminBootstrapConfig = {
  email: string;
  displayName: string;
  passwordHash: string;
};

const PLAINTEXT_HASH_CACHE_KEY = "__surveyBuilderSuperAdminPasswordHash__";

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function readPlaintextPassword(): string {
  return (process.env.SUPER_ADMIN_PASSWORD ?? "").trim();
}

function readConfiguredPasswordHash(): string {
  return (process.env.SUPER_ADMIN_PASSWORD_HASH ?? "").trim();
}

function resolvePasswordHash(): string {
  const configuredHash = readConfiguredPasswordHash();
  if (configuredHash && isValidPasswordHashFormat(configuredHash)) {
    return configuredHash;
  }

  const plaintext = readPlaintextPassword();
  if (!plaintext) {
    return configuredHash;
  }

  const globalState = globalThis as typeof globalThis & {
    [PLAINTEXT_HASH_CACHE_KEY]?: { source: string; hash: string };
  };
  const cached = globalState[PLAINTEXT_HASH_CACHE_KEY];
  if (cached && cached.source === plaintext) {
    return cached.hash;
  }

  const hash = createPasswordHash(plaintext);
  globalState[PLAINTEXT_HASH_CACHE_KEY] = { source: plaintext, hash };
  return hash;
}

function readEnv(): SuperAdminBootstrapConfig {
  return {
    email: normalizeEmail(process.env.SUPER_ADMIN_EMAIL ?? ""),
    displayName: (process.env.SUPER_ADMIN_DISPLAY_NAME ?? "Super Administrator").trim(),
    passwordHash: resolvePasswordHash(),
  };
}

export function getSuperAdminBootstrapStatus(): SuperAdminBootstrapStatus {
  const email = normalizeEmail(process.env.SUPER_ADMIN_EMAIL ?? "");
  const configuredHash = readConfiguredPasswordHash();
  const plaintext = readPlaintextPassword();
  const issues: BootstrapIssueCode[] = [];

  if (!email) {
    issues.push("MISSING_SUPER_ADMIN_EMAIL");
  }

  if (!configuredHash && !plaintext) {
    issues.push("MISSING_SUPER_ADMIN_PASSWORD");
  } else if (configuredHash && !isValidPasswordHashFormat(configuredHash) && !plaintext) {
    issues.push("INVALID_SUPER_ADMIN_PASSWORD_HASH_FORMAT");
  }

  return {
    ready: issues.length === 0,
    issues,
  };
}

export function getSuperAdminBootstrapConfig(): SuperAdminBootstrapConfig {
  const status = getSuperAdminBootstrapStatus();
  if (!status.ready) {
    throw new Error(
      `Super-admin bootstrap is not configured: ${status.issues.join(", ")}`,
    );
  }

  return readEnv();
}

export function verifySuperAdminPassword(candidatePassword: string): boolean {
  const config = getSuperAdminBootstrapConfig();
  return verifyPasswordHash(candidatePassword, config.passwordHash);
}
