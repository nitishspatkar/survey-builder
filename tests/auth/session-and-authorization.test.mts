import test from "node:test";
import assert from "node:assert/strict";
import {
  createSessionToken,
  verifySessionToken,
  type SessionPayload,
} from "../../lib/auth/token";
import { canAccessSurvey } from "../../lib/auth/permissions";

function payload(role: SessionPayload["role"]): Omit<SessionPayload, "exp"> {
  return {
    email: role === "super_admin" ? "owner@example.org" : "collab@example.org",
    displayName: role === "super_admin" ? "Owner" : "Collab",
    role,
    assignedSurveyIds: role === "super_admin" ? [] : ["demo-survey"],
  };
}

test("session token roundtrip verifies valid payload", () => {
  const secret = "test-secret-value";
  const token = createSessionToken(
    payload("collaborator"),
    secret,
    1_700_000_000_000,
  );
  const parsed = verifySessionToken(
    token,
    secret,
    1_700_000_000_000,
  );

  assert.ok(parsed);
  assert.equal(parsed?.role, "collaborator");
  assert.deepEqual(parsed?.assignedSurveyIds, ["demo-survey"]);
});

test("session token verification rejects tampered token", () => {
  const secret = "test-secret-value";
  const token = createSessionToken(
    payload("super_admin"),
    secret,
    1_700_000_000_000,
  );
  const [rawPayload, rawSignature] = token.split(".");
  const tamperedPayload = Buffer.from(
    JSON.stringify({
      ...payload("super_admin"),
      exp: 1_900_000_000,
      email: "attacker@example.org",
    }),
    "utf8",
  ).toString("base64url");
  const tamperedToken = `${tamperedPayload}.${rawSignature}`;

  const parsed = verifySessionToken(
    tamperedToken,
    secret,
    1_700_000_000_000,
  );
  assert.equal(parsed, null);

  // sanity: original still valid
  assert.ok(
    verifySessionToken(token, secret, 1_700_000_000_000),
  );
  assert.ok(rawPayload);
});

test("session token verification rejects expired session", () => {
  const secret = "test-secret-value";
  const nowMs = 1_700_000_000_000;
  const token = createSessionToken(
    payload("collaborator"),
    secret,
    nowMs,
  );
  const nineHoursLaterMs = nowMs + 9 * 60 * 60 * 1000;

  const parsed = verifySessionToken(
    token,
    secret,
    nineHoursLaterMs,
  );
  assert.equal(parsed, null);
});

test("canAccessSurvey enforces collaborator scope and super_admin override", () => {
  const superAdmin = {
    ...payload("super_admin"),
    exp: 1_900_000_000,
  };
  const collaborator = {
    ...payload("collaborator"),
    exp: 1_900_000_000,
  };

  assert.equal(canAccessSurvey(superAdmin, "any-survey"), true);
  assert.equal(canAccessSurvey(collaborator, "demo-survey"), true);
  assert.equal(canAccessSurvey(collaborator, "other-survey"), false);
});

