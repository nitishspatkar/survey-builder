import test from "node:test";
import assert from "node:assert/strict";
import {
  closedSurveyThankYouMessage,
  evaluateParticipantAccess,
  isClosedSurveyNotice,
} from "../../lib/survey/participant-access";
import { normalizeSurveySettings } from "../../lib/survey/settings";
import { safeNextPath } from "../../lib/auth/next-path";

const settings = normalizeSurveySettings({
  openDate: "2026-12-01",
  closeDate: "2026-12-20",
});

test("pilot public link is closed without an invite", () => {
  const access = evaluateParticipantAccess({
    status: "pilot",
    settings,
    liveResponseCount: 0,
  });
  assert.equal(access.accepting, false);
  assert.equal(access.reason, "invite_required");
});

test("pilot invite and staff test can start during pilot", () => {
  const invited = evaluateParticipantAccess({
    status: "pilot",
    settings,
    liveResponseCount: 0,
    inviteToken: "abc",
    invite: {
      id: "inv1",
      surveyId: "s1",
      email: "tester@example.org",
      token: "abc",
      createdAt: "2026-12-01T00:00:00.000Z",
    },
  });
  assert.equal(invited.accepting, true);
  assert.equal(invited.run, "invite");

  const staff = evaluateParticipantAccess({
    status: "pilot",
    settings,
    liveResponseCount: 0,
    staffRequested: true,
    staffAuthorized: true,
  });
  assert.equal(staff.accepting, true);
  assert.equal(staff.run, "staff");
});

test("completed invite cannot start again", () => {
  const access = evaluateParticipantAccess({
    status: "pilot",
    settings,
    liveResponseCount: 0,
    inviteToken: "abc",
    invite: {
      id: "inv1",
      surveyId: "s1",
      email: "tester@example.org",
      token: "abc",
      createdAt: "2026-12-01T00:00:00.000Z",
      completedAt: "2026-12-02T00:00:00.000Z",
    },
  });
  assert.equal(access.reason, "invite_completed");
});

test("closed and after-close links thank visitors and explain that collection ended", () => {
  const closed = evaluateParticipantAccess({
    status: "closed",
    settings,
    liveResponseCount: 0,
  });
  assert.equal(closed.reason, "closed");
  assert.equal(isClosedSurveyNotice(closed.reason), true);
  assert.equal(
    closedSurveyThankYouMessage(closed.reason, closed.message),
    "Thank you for your interest. This survey has been closed.",
  );

  const afterClose = evaluateParticipantAccess({
    status: "open",
    settings,
    liveResponseCount: 0,
    today: "2026-12-25",
  });
  assert.equal(afterClose.reason, "after_close");
  assert.equal(
    closedSurveyThankYouMessage(afterClose.reason, afterClose.message),
    "Thank you for your interest. This survey closed on 20 December 2026.",
  );
  assert.equal(closedSurveyThankYouMessage("draft", "still a draft"), null);
});

test("live public link respects dates and already-submitted browsers", () => {
  assert.equal(
    evaluateParticipantAccess({
      status: "open",
      settings,
      liveResponseCount: 0,
      today: "2026-11-20",
    }).reason,
    "before_open",
  );
  assert.equal(
    evaluateParticipantAccess({
      status: "open",
      settings,
      liveResponseCount: 0,
      today: "2026-12-05",
      alreadySubmitted: true,
    }).reason,
    "already_submitted",
  );
});

test("safeNextPath allows survey and researcher returns only", () => {
  assert.equal(safeNextPath("/s/ai-pilot?staff=1"), "/s/ai-pilot?staff=1");
  assert.equal(safeNextPath("/researcher/dashboard"), "/researcher/dashboard");
  assert.equal(safeNextPath("https://evil.example"), null);
  assert.equal(safeNextPath("//evil.example"), null);
});
