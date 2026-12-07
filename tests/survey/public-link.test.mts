import test from "node:test";
import assert from "node:assert/strict";
import {
  getSurveyRecordByPublicRef,
  publicRefTaken,
  resetSurveyCatalogStoreForTests,
  upsertSurveyRecord,
} from "../../lib/survey/catalog-store";
import {
  allocatePublicSlug,
  allocateSurveyId,
  createSurveyRecord,
  duplicateSurveyRecord,
  slugifySurveyId,
} from "../../lib/survey/create-survey";
import {
  resolvePublicSlugUpdate,
  suggestPublicSlug,
  truncateSlugAtWord,
  validatePublicSlug,
} from "../../lib/survey/public-link";

const LONG_TITLE =
  "Building Software with AI without a Software Engineering Background";

test("suggestPublicSlug keeps short titles and never cuts mid-word", () => {
  assert.equal(suggestPublicSlug("Campus Wellbeing Pilot"), "campus-wellbeing-pilot");

  const suggested = suggestPublicSlug(LONG_TITLE);
  assert.ok(suggested.length <= 32, suggested);
  assert.equal(suggested, "building-software-ai-software");
  assert.ok(!suggested.endsWith("-"));
  // Every word in the suggestion is a whole word from the title.
  const titleWords = new Set(LONG_TITLE.toLowerCase().split(/\W+/));
  for (const word of suggested.split("-")) {
    assert.ok(titleWords.has(word), word);
  }
});

test("slugifySurveyId no longer ends mid-word for long titles", () => {
  const id = slugifySurveyId(LONG_TITLE);
  assert.ok(id.length <= 48);
  assert.ok(!id.endsWith("backgro"));
  assert.equal(id, "building-software-with-ai-without-a-software");
});

test("truncateSlugAtWord falls back to a hard cut for one very long word", () => {
  assert.equal(truncateSlugAtWord("abcdefghij", 4), "abcd");
  assert.equal(truncateSlugAtWord("one-two-three", 8), "one-two");
});

test("validatePublicSlug enforces shape, length and reserved names", () => {
  assert.equal(validatePublicSlug("ai-pilot"), null);
  assert.ok(validatePublicSlug("ab"));
  assert.ok(validatePublicSlug("Has Caps"));
  assert.ok(validatePublicSlug("double--hyphen"));
  assert.ok(validatePublicSlug("api"));
  assert.ok(validatePublicSlug("x".repeat(49)));
});

test("resolvePublicSlugUpdate keeps, sets, retires and clears slugs", () => {
  const none = () => false;

  // Unchanged when the client does not send a slug (older clients).
  assert.deepEqual(
    resolvePublicSlugUpdate({ id: "s", publicSlug: "short" }, undefined, none),
    { ok: true, publicSlug: "short", previousPublicSlugs: undefined },
  );

  // First slug on an old survey: id is not retired (it always works anyway).
  assert.deepEqual(resolvePublicSlugUpdate({ id: "long-id" }, "ai-pilot", none), {
    ok: true,
    publicSlug: "ai-pilot",
    previousPublicSlugs: undefined,
  });

  // Changing retires the old slug so shared links keep working.
  assert.deepEqual(
    resolvePublicSlugUpdate({ id: "s", publicSlug: "ai-pilot" }, "ai-study", none),
    { ok: true, publicSlug: "ai-study", previousPublicSlugs: ["ai-pilot"] },
  );

  // Going back to a former slug removes it from the retired list.
  assert.deepEqual(
    resolvePublicSlugUpdate(
      { id: "s", publicSlug: "ai-study", previousPublicSlugs: ["ai-pilot"] },
      "ai-pilot",
      none,
    ),
    { ok: true, publicSlug: "ai-pilot", previousPublicSlugs: ["ai-study"] },
  );

  // Clearing falls back to the id link but still retires the slug.
  assert.deepEqual(
    resolvePublicSlugUpdate({ id: "s", publicSlug: "ai-pilot" }, "", none),
    { ok: true, publicSlug: undefined, previousPublicSlugs: ["ai-pilot"] },
  );

  // Taken by another survey / invalid.
  const taken = resolvePublicSlugUpdate({ id: "s" }, "other-survey", (slug) => slug === "other-survey");
  assert.equal(taken.ok, false);
  assert.equal(resolvePublicSlugUpdate({ id: "s" }, "api", none).ok, false);
});

test("existing survey links keep working after a slug is added or changed", () => {
  resetSurveyCatalogStoreForTests();
  const survey = createSurveyRecord({ title: LONG_TITLE });
  // Simulate the already-shared pilot: link was just the id, no slug.
  upsertSurveyRecord({ ...survey, publicSlug: undefined, status: "pilot" });
  assert.equal(getSurveyRecordByPublicRef(survey.id)?.id, survey.id);

  // Researcher sets a short slug: the id link still resolves to the same survey.
  const update = resolvePublicSlugUpdate(survey, "ai-software-pilot", (slug) =>
    publicRefTaken(slug, survey.id),
  );
  assert.ok(update.ok);
  if (!update.ok) return;
  upsertSurveyRecord({
    ...survey,
    status: "pilot",
    publicSlug: update.publicSlug,
    previousPublicSlugs: update.previousPublicSlugs,
  });
  assert.equal(getSurveyRecordByPublicRef("ai-software-pilot")?.id, survey.id);
  assert.equal(getSurveyRecordByPublicRef(survey.id)?.id, survey.id);

  // Changing again keeps both the id and the previous slug resolving.
  const second = resolvePublicSlugUpdate(
    { ...survey, publicSlug: "ai-software-pilot" },
    "ai-pilot",
    (slug) => publicRefTaken(slug, survey.id),
  );
  assert.ok(second.ok);
  if (!second.ok) return;
  upsertSurveyRecord({
    ...survey,
    publicSlug: second.publicSlug,
    previousPublicSlugs: second.previousPublicSlugs,
  });
  for (const ref of ["ai-pilot", "ai-software-pilot", survey.id]) {
    assert.equal(getSurveyRecordByPublicRef(ref)?.id, survey.id, ref);
  }
  assert.equal(getSurveyRecordByPublicRef("nope"), null);
});

test("new surveys get a short unique slug and ids never collide with slugs", () => {
  resetSurveyCatalogStoreForTests();
  const first = createSurveyRecord({ title: LONG_TITLE });
  assert.equal(first.publicSlug, "building-software-ai-software");
  assert.ok((first.publicSlug ?? "").length <= 32);

  const second = createSurveyRecord({ title: LONG_TITLE });
  assert.equal(second.publicSlug, "building-software-ai-software-2");

  // A new survey id may not reuse another survey's public slug.
  upsertSurveyRecord({ ...first, publicSlug: "taken-link" });
  assert.equal(publicRefTaken("taken-link", second.id), true);
  assert.notEqual(allocateSurveyId("taken-link"), "taken-link");
  assert.equal(allocatePublicSlug("Taken Link"), "taken-link-2");
});

test("duplicating a survey does not copy its public links", () => {
  resetSurveyCatalogStoreForTests();
  const source = createSurveyRecord({ title: "Original Study" });
  const withHistory = upsertSurveyRecord({
    ...source,
    publicSlug: "original-study",
    previousPublicSlugs: ["old-name"],
  });
  const copy = duplicateSurveyRecord(withHistory);
  assert.notEqual(copy.publicSlug, withHistory.publicSlug);
  assert.equal(copy.previousPublicSlugs, undefined);
  assert.equal(getSurveyRecordByPublicRef("old-name")?.id, source.id);
});
