import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createFileAppStateProvider } from "../../lib/app-state/file-provider";
import {
  getSurveyFromAppState,
  getSuperAdminPasswordHashFromAppState,
  listCollaboratorsFromAppState,
  listSurveysFromAppState,
  resetAppStateForTests,
  setSuperAdminPasswordHashInAppState,
  upsertCollaboratorInAppState,
  upsertSurveyInAppState,
} from "../../lib/app-state/runtime";
import { DEMO_SURVEY } from "../../lib/survey/demo-survey";

test("file app-state provider keeps an empty survey list after restart", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "survey-builder-app-state-empty-"));
  const filePath = path.join(dir, "app-state.json");

  try {
    resetAppStateForTests(createFileAppStateProvider(filePath));
    assert.equal(listSurveysFromAppState().length, 0);

    // Touch state so the empty snapshot is written.
    upsertCollaboratorInAppState({
      email: "empty@example.org",
      displayName: "Empty Catalog",
      role: "collaborator",
      passwordHash:
        "scrypt$dGVzdA==$dGVzdGhhc2h0ZXN0aGFzaHRlc3RoYXNodGVzdGhhc2h0ZXN0aGFzaHRlc3RoYXNodGVzdGhhc2h0ZXN0aGFzaA==",
      assignedSurveyIds: [],
    });

    resetAppStateForTests(createFileAppStateProvider(filePath));
    assert.equal(listSurveysFromAppState().length, 0);
    assert.equal(getSurveyFromAppState("demo-survey"), null);
    assert.ok(
      listCollaboratorsFromAppState().some((item) => item.email === "empty@example.org"),
    );
  } finally {
    resetAppStateForTests();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("file app-state provider persists surveys and collaborators across resets", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "survey-builder-app-state-"));
  const filePath = path.join(dir, "app-state.json");

  try {
    resetAppStateForTests(createFileAppStateProvider(filePath));

    // Production no longer auto-seeds demo-survey; start from a survey we create.
    assert.equal(getSurveyFromAppState("demo-survey"), null);

    upsertSurveyInAppState({
      ...DEMO_SURVEY,
      title: "Persisted Pilot Survey",
    });
    upsertCollaboratorInAppState({
      email: "persist@example.org",
      displayName: "Persist User",
      role: "collaborator",
      passwordHash:
        "scrypt$dGVzdA==$dGVzdGhhc2h0ZXN0aGFzaHRlc3RoYXNodGVzdGhhc2h0ZXN0aGFzaHRlc3RoYXNodGVzdGhhc2h0ZXN0aGFzaA==",
      assignedSurveyIds: ["demo-survey"],
    });

    const raw = JSON.parse(readFileSync(filePath, "utf8")) as {
      surveys: Array<{ title: string }>;
      collaborators: Array<{ email: string }>;
    };
    assert.equal(raw.surveys[0]?.title, "Persisted Pilot Survey");
    assert.ok(raw.collaborators.some((item) => item.email === "persist@example.org"));

    // Simulate process restart: new runtime, same file provider.
    resetAppStateForTests(createFileAppStateProvider(filePath));
    assert.equal(getSurveyFromAppState("demo-survey")?.title, "Persisted Pilot Survey");
    assert.ok(
      listCollaboratorsFromAppState().some((item) => item.email === "persist@example.org"),
    );

    setSuperAdminPasswordHashInAppState(
      "scrypt$dGVzdA==$dGVzdGhhc2h0ZXN0aGFzaHRlc3RoYXNodGVzdGhhc2h0ZXN0aGFzaHRlc3RoYXNodGVzdGhhc2h0ZXN0aGFzaA==",
    );
    resetAppStateForTests(createFileAppStateProvider(filePath));
    assert.equal(
      getSuperAdminPasswordHashFromAppState(),
      "scrypt$dGVzdA==$dGVzdGhhc2h0ZXN0aGFzaHRlc3RoYXNodGVzdGhhc2h0ZXN0aGFzaHRlc3RoYXNodGVzdGhhc2h0ZXN0aGFzaA==",
    );
  } finally {
    resetAppStateForTests();
    rmSync(dir, { recursive: true, force: true });
  }
});
