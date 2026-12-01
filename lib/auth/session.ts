import "server-only";

import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME } from "./constants";
import {
  createSessionToken,
  verifySessionToken,
  type SessionPayload,
} from "./token";
export type { SessionPayload } from "./token";

function getSessionSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET?.trim() ?? "";
  if (!secret) {
    throw new Error("Missing AUTH_SESSION_SECRET");
  }
  return secret;
}

export async function createResearcherSession(
  payload: Omit<SessionPayload, "exp">,
): Promise<void> {
  // Session minting is request-time (uses Date.now); defer past prerender.
  await connection();
  const token = createSessionToken(payload, getSessionSecret(), Date.now());
  const cookieStore = await cookies();

  // Secure cookies are only sent over HTTPS. Plain HTTP deploys (IP before TLS)
  // must set AUTH_COOKIE_SECURE=false. Turn on when HTTPS is enabled.
  const useSecureCookie =
    (process.env.AUTH_COOKIE_SECURE ?? "false").trim().toLowerCase() === "true";

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: useSecureCookie,
    path: "/",
    maxAge: 60 * 60 * 8,
  });
}

export async function clearResearcherSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getResearcherSession(): Promise<SessionPayload | null> {
  // Cookie + expiry checks are request-time; defer past prerender.
  await connection();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  return verifySessionToken(token, getSessionSecret(), Date.now());
}

export async function requireResearcherSession(): Promise<SessionPayload> {
  const session = await getResearcherSession();
  if (!session) {
    redirect("/researcher/login");
  }
  return session;
}

