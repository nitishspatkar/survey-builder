import { createHmac, timingSafeEqual } from "node:crypto";
import type { ResearcherRole } from "./researcher-directory";

const SESSION_TTL_SECONDS = 60 * 60 * 8;

export type SessionPayload = {
  email: string;
  role: ResearcherRole;
  displayName: string;
  assignedSurveyIds: string[];
  exp: number;
};

function encodeBase64Url(value: Buffer | string): string {
  return Buffer.from(value).toString("base64url");
}

function decodeBase64Url(value: string): Buffer | null {
  try {
    return Buffer.from(value, "base64url");
  } catch {
    return null;
  }
}

function safeParsePayload(raw: string): SessionPayload | null {
  try {
    const parsed = JSON.parse(raw) as SessionPayload;
    if (
      typeof parsed !== "object" ||
      typeof parsed.email !== "string" ||
      typeof parsed.role !== "string" ||
      typeof parsed.displayName !== "string" ||
      !Array.isArray(parsed.assignedSurveyIds) ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.role !== "super_admin" && parsed.role !== "collaborator") {
      return null;
    }
    if (!parsed.assignedSurveyIds.every((id) => typeof id === "string")) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function signPayload(encodedPayload: string, secret: string): string {
  const mac = createHmac("sha256", secret).update(encodedPayload).digest();
  return encodeBase64Url(mac);
}

export function createSessionToken(
  payload: Omit<SessionPayload, "exp">,
  secret: string,
  nowMs: number = Date.now(),
): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS,
  };
  const encodedPayload = encodeBase64Url(JSON.stringify(fullPayload));
  const signature = signPayload(encodedPayload, secret);
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): SessionPayload | null {
  const [encodedPayload, providedSignature] = token.split(".");
  if (!encodedPayload || !providedSignature) {
    return null;
  }

  const expectedSignature = signPayload(encodedPayload, secret);
  const provided = decodeBase64Url(providedSignature);
  const expected = decodeBase64Url(expectedSignature);
  if (!provided || !expected || provided.length !== expected.length) {
    return null;
  }
  if (!timingSafeEqual(provided, expected)) {
    return null;
  }

  const decoded = decodeBase64Url(encodedPayload);
  if (!decoded) {
    return null;
  }

  const payload = safeParsePayload(decoded.toString("utf8"));
  if (!payload) {
    return null;
  }
  if (payload.exp <= Math.floor(nowMs / 1000)) {
    return null;
  }
  return payload;
}

