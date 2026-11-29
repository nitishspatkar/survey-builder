import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import {
  authenticateResearcher,
  getResearcherDirectoryStatus,
  resetCollaboratorStoreForTests,
} from "../../lib/auth/researcher-directory";

function makeScryptHash(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function setAuthEnv() {
  process.env.SUPER_ADMIN_EMAIL = "owner@example.org";
  process.env.SUPER_ADMIN_DISPLAY_NAME = "Owner";
  process.env.SUPER_ADMIN_PASSWORD_HASH = makeScryptHash("owner-password");
  process.env.COLLABORATOR_ACCOUNTS_JSON = JSON.stringify([
    {
      email: "collab@example.org",
      displayName: "Collab User",
      passwordHash: makeScryptHash("collab-password"),
      assignedSurveyIds: ["demo-survey", "survey-2"],
    },
  ]);
}

function clearAuthEnv() {
  delete process.env.SUPER_ADMIN_EMAIL;
  delete process.env.SUPER_ADMIN_DISPLAY_NAME;
  delete process.env.SUPER_ADMIN_PASSWORD_HASH;
  delete process.env.COLLABORATOR_ACCOUNTS_JSON;
  resetCollaboratorStoreForTests();
}

test("researcher directory status is ready with valid env config", () => {
  setAuthEnv();
  resetCollaboratorStoreForTests();
  const status = getResearcherDirectoryStatus();
  assert.equal(status.ready, true);
  assert.deepEqual(status.issues, []);
  clearAuthEnv();
});

test("authenticateResearcher authenticates super_admin and collaborator", () => {
  setAuthEnv();
  resetCollaboratorStoreForTests();

  const superAdmin = authenticateResearcher("owner@example.org", "owner-password");
  assert.ok(superAdmin);
  assert.equal(superAdmin?.role, "super_admin");
  assert.deepEqual(superAdmin?.assignedSurveyIds, []);

  const collaborator = authenticateResearcher(
    "collab@example.org",
    "collab-password",
  );
  assert.ok(collaborator);
  assert.equal(collaborator?.role, "collaborator");
  assert.deepEqual(collaborator?.assignedSurveyIds, ["demo-survey", "survey-2"]);

  clearAuthEnv();
});

test("authenticateResearcher rejects invalid credentials", () => {
  setAuthEnv();
  resetCollaboratorStoreForTests();

  const wrongPassword = authenticateResearcher(
    "collab@example.org",
    "bad-password",
  );
  assert.equal(wrongPassword, null);

  const unknownUser = authenticateResearcher("unknown@example.org", "owner-password");
  assert.equal(unknownUser, null);

  clearAuthEnv();
});

