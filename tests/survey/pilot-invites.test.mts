import test from "node:test";
import assert from "node:assert/strict";
import { computeAbandonmentStats } from "../../lib/survey/attempt-stats";
import {
  listSurveyAttempts,
  resetAttemptsForTests,
  startSurveyAttempt,
} from "../../lib/survey/attempts";
import {
  createPilotInvite,
  getActivePilotInviteByToken,
  listPilotInvites,
  markPilotInviteOpened,
  resetPilotInvitesForTests,
  revokePilotInviteByEmail,
} from "../../lib/survey/pilot-invites";

process.env.SURVEY_ATTEMPTS_PERSIST = "0";
process.env.SURVEY_PILOT_INVITES_PERSIST = "0";

test("createPilotInvite returns a copyable path and reuses the same invite", () => {
  resetPilotInvitesForTests();
  const first = createPilotInvite({
    surveyId: "s1",
    email: "Tester@Example.org",
    publicSlug: "ai-pilot",
  });
  assert.equal(first.created, true);
  assert.equal(first.invite.email, "tester@example.org");
  assert.match(first.invite.invitePath, /^\/s\/ai-pilot\?invite=/);

  const second = createPilotInvite({
    surveyId: "s1",
    email: "tester@example.org",
    publicSlug: "ai-pilot",
  });
  assert.equal(second.created, false);
  assert.equal(second.invite.id, first.invite.id);
  assert.equal(second.invite.invitePath, first.invite.invitePath);
  assert.equal(listPilotInvites("s1").length, 1);
});

test("revoke removes the invite from the active list", () => {
  resetPilotInvitesForTests();
  const created = createPilotInvite({ surveyId: "s1", email: "a@example.org" });
  const token = new URL(created.invite.invitePath, "https://example.test").searchParams.get(
    "invite",
  );
  assert.ok(token);
  assert.ok(getActivePilotInviteByToken("s1", token));

  const revoked = revokePilotInviteByEmail("s1", "a@example.org");
  assert.ok(revoked);
  assert.equal(revoked.revoked, true);
  assert.equal(listPilotInvites("s1").length, 0);
  assert.equal(getActivePilotInviteByToken("s1", token), null);
});

test("invited-only pilot stats ignore open-link self-tests", () => {
  resetAttemptsForTests();
  resetPilotInvitesForTests();
  const invite = createPilotInvite({ surveyId: "s1", email: "pilot@example.org" });
  const token = new URL(invite.invite.invitePath, "https://example.test").searchParams.get(
    "invite",
  );
  assert.ok(token);
  const record = getActivePilotInviteByToken("s1", token);
  assert.ok(record);

  startSurveyAttempt({
    surveyId: "s1",
    mode: "section",
    pilot: true,
    pilotInviteId: record.id,
    pilotInviteEmail: record.email,
  });
  markPilotInviteOpened({ surveyId: "s1", inviteId: record.id });

  // Admin self-test via the open public link — should not count.
  startSurveyAttempt({
    surveyId: "s1",
    mode: "section",
    pilot: true,
  });

  const attempts = listSurveyAttempts("s1");
  const invited = computeAbandonmentStats(attempts, { pilot: true, invitedOnly: true });
  assert.equal(invited.started, 1);

  const allPilot = computeAbandonmentStats(attempts, { pilot: true, invitedOnly: false });
  assert.equal(allPilot.started, 2);
});
