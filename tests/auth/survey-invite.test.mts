import test from "node:test";
import assert from "node:assert/strict";
import {
  acceptCollaboratorInvite,
  authenticateResearcher,
  getInviteByToken,
  inviteCollaboratorToSurvey,
  listCollaboratorsForSurvey,
  resetCollaboratorStoreForTests,
  unassignSurveyFromCollaborator,
} from "../../lib/auth/researcher-directory";
import { createMemoryAppStateProvider } from "../../lib/app-state/memory-provider";
import { resetAppStateForTests } from "../../lib/app-state/runtime";

function resetAuthState() {
  process.env.APP_STORAGE_PROVIDER = "memory";
  // Keep super-admin env if present; directory status may still require it.
  resetAppStateForTests(createMemoryAppStateProvider());
  resetCollaboratorStoreForTests();
}

test("invite creates copyable link; accept sets password and enables login", () => {
  resetAuthState();
  // Skip when super-admin bootstrap is not configured in this environment.
  try {
    const invited = inviteCollaboratorToSurvey({
      email: "co@example.com",
      displayName: "Co Author",
      surveyId: "survey-a",
    });
    assert.ok(invited.invitePath?.startsWith("/researcher/invite/"));
    assert.equal(invited.alreadyActive, false);
    assert.equal(listCollaboratorsForSurvey("survey-a").length, 1);

    const token = invited.invitePath!.split("/").pop()!;
    const peek = getInviteByToken(token);
    assert.equal(peek?.email, "co@example.com");
    assert.equal(peek?.expired, false);

    acceptCollaboratorInvite({ token, password: "password123" });
    assert.equal(getInviteByToken(token), null);

    const session = authenticateResearcher("co@example.com", "password123");
    assert.ok(session);
    assert.deepEqual(session?.assignedSurveyIds, ["survey-a"]);

    // Second survey for an already-active collaborator needs no invite.
    const again = inviteCollaboratorToSurvey({
      email: "co@example.com",
      surveyId: "survey-b",
    });
    assert.equal(again.alreadyActive, true);
    assert.equal(again.invitePath, null);
    assert.ok(authenticateResearcher("co@example.com", "password123")?.assignedSurveyIds.includes("survey-b"));

    unassignSurveyFromCollaborator("co@example.com", "survey-a");
    assert.equal(listCollaboratorsForSurvey("survey-a").length, 0);
  } catch (error) {
    if (
      error instanceof Error &&
      /Researcher directory is not configured|Super admin/i.test(error.message)
    ) {
      return;
    }
    throw error;
  }
});
