import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import {
  authenticateResearcher,
  listCollaborators,
  removeCollaborator,
  resetCollaboratorStoreForTests,
  upsertCollaborator,
} from "../../lib/auth/researcher-directory";
import { sessionCanAccessSurvey } from "../../lib/auth/access";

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
      assignedSurveyIds: ["demo-survey"],
    },
  ]);
  resetCollaboratorStoreForTests();
}

function clearAuthEnv() {
  delete process.env.SUPER_ADMIN_EMAIL;
  delete process.env.SUPER_ADMIN_DISPLAY_NAME;
  delete process.env.SUPER_ADMIN_PASSWORD_HASH;
  delete process.env.COLLABORATOR_ACCOUNTS_JSON;
  resetCollaboratorStoreForTests();
}

test("upsertCollaborator creates and updates assignments", () => {
  setAuthEnv();
  const created = upsertCollaborator({
    email: "new@example.org",
    displayName: "New Collab",
    password: "password123",
    assignedSurveyIds: ["demo-survey"],
  });
  assert.equal(created.email, "new@example.org");
  assert.deepEqual(created.assignedSurveyIds, ["demo-survey"]);

  const updated = upsertCollaborator({
    email: "new@example.org",
    displayName: "New Collab Updated",
    assignedSurveyIds: ["demo-survey", "survey-2"],
  });
  assert.equal(updated.displayName, "New Collab Updated");
  assert.deepEqual(updated.assignedSurveyIds, ["demo-survey", "survey-2"]);

  assert.ok(authenticateResearcher("new@example.org", "password123"));
  assert.ok(listCollaborators().some((item) => item.email === "new@example.org"));
  assert.equal(removeCollaborator("new@example.org"), true);
  clearAuthEnv();
});

test("sessionCanAccessSurvey uses live collaborator assignments", () => {
  setAuthEnv();
  const session = {
    email: "collab@example.org",
    displayName: "Collab User",
    role: "collaborator" as const,
    assignedSurveyIds: ["demo-survey"],
    exp: Date.now() + 60_000,
  };

  assert.equal(sessionCanAccessSurvey(session, "demo-survey"), true);
  assert.equal(sessionCanAccessSurvey(session, "survey-2"), false);

  upsertCollaborator({
    email: "collab@example.org",
    displayName: "Collab User",
    assignedSurveyIds: ["demo-survey", "survey-2"],
  });
  assert.equal(sessionCanAccessSurvey(session, "survey-2"), true);
  clearAuthEnv();
});
