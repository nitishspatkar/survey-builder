import test from "node:test";
import assert from "node:assert/strict";
import {
  BRANDING_DEFAULT_ACCENT,
  darkenAccent,
  normalizeSurveyBranding,
} from "../../lib/survey/branding";
import { normalizeSurveySettings } from "../../lib/survey/settings";

test("normalizeSurveyBranding fills defaults and clamps logos", () => {
  const branding = normalizeSurveyBranding({
    accentColor: "not-a-color",
    conductedBy: "  UniBE & FHNW  ",
    logos: [
      {
        fileId: "11111111-1111-4111-8111-111111111111",
        originalName: "unibe.png",
        mimeType: "image/png",
      },
      {
        fileId: "bad",
        originalName: "x",
        mimeType: "image/png",
      } as never,
    ],
  });

  assert.equal(branding.accentColor, BRANDING_DEFAULT_ACCENT);
  assert.equal(branding.conductedBy, "UniBE & FHNW");
  assert.equal(branding.logos.length, 1);
  assert.equal(branding.logos[0]?.originalName, "unibe.png");
});

test("normalizeSurveySettings includes branding", () => {
  const settings = normalizeSurveySettings({
    branding: {
      accentColor: "#123456",
      conductedBy: "Joint study",
      logos: [],
    },
  });
  assert.equal(settings.branding.accentColor, "#123456");
  assert.equal(settings.branding.conductedBy, "Joint study");
});

test("darkenAccent produces a darker hex", () => {
  assert.equal(darkenAccent("#ffffff", 0.2), "#cccccc");
});
