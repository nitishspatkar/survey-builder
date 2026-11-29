import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_KEY_LENGTH = 64;

function decodeBase64(value: string): Buffer | null {
  try {
    return Buffer.from(value, "base64");
  } catch {
    return null;
  }
}

export function isValidPasswordHashFormat(value: string): boolean {
  return parseScryptHash(value) !== null;
}

function parseScryptHash(value: string): { salt: Buffer; hash: Buffer } | null {
  const [algorithm, saltB64, hashB64] = value.split("$");
  if (algorithm !== "scrypt" || !saltB64 || !hashB64) {
    return null;
  }

  const salt = decodeBase64(saltB64);
  const hash = decodeBase64(hashB64);
  if (!salt || !hash || hash.length !== SCRYPT_KEY_LENGTH) {
    return null;
  }

  return { salt, hash };
}

export function verifyPasswordHash(
  candidatePassword: string,
  passwordHash: string,
): boolean {
  const parsed = parseScryptHash(passwordHash);
  if (!parsed) {
    return false;
  }

  const derived = scryptSync(candidatePassword, parsed.salt, SCRYPT_KEY_LENGTH);
  return timingSafeEqual(derived, parsed.hash);
}

export function createPasswordHash(password: string): string {
  if (!password || password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT_KEY_LENGTH);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

