import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { extractJsonValue } from "./parse.js";

describe("JSON extraction", () => {
  test("parses a JSON object even when trailing commentary follows", () => {
    const value = extractJsonValue(
      '{"winner":"left","rationale":"funnier"}\nThanks, that is my vote.',
    );
    assert.deepEqual(value, { winner: "left", rationale: "funnier" });
  });

  test("parses fenced JSON and ignores braces inside strings", () => {
    const value = extractJsonValue(
      '```json\n{"text":"a {nested} brace","ok":true}\n```\nextra',
    );
    assert.deepEqual(value, { text: "a {nested} brace", ok: true });
  });
});
