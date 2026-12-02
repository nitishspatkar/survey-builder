import test from "node:test";
import assert from "node:assert/strict";
import { computeDurationMs, formatDurationMinutes } from "../../lib/survey/timing";

test("computeDurationMs returns elapsed milliseconds", () => {
  assert.equal(
    computeDurationMs("2026-01-01T00:00:00.000Z", "2026-01-01T00:12:30.000Z"),
    12.5 * 60 * 1000,
  );
});

test("computeDurationMs rejects invalid or inverted ranges", () => {
  assert.equal(computeDurationMs(undefined, "2026-01-01T00:00:00.000Z"), undefined);
  assert.equal(
    computeDurationMs("2026-01-01T01:00:00.000Z", "2026-01-01T00:00:00.000Z"),
    undefined,
  );
});

test("formatDurationMinutes renders readable labels", () => {
  assert.equal(formatDurationMinutes(undefined), "—");
  assert.equal(formatDurationMinutes(45_000), "45s");
  assert.equal(formatDurationMinutes(120_000), "2 min");
  assert.equal(formatDurationMinutes(150_000), "2 min 30s");
  assert.equal(formatDurationMinutes(3_600_000), "1h");
});
