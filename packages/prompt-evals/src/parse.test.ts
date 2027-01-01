import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { extractJsonValue } from "./parse.js";

describe("JSON extraction", () => {
  test("parses a JSON object even when trailing commentary follows", () => {
    const value = extractJsonValue(
      '{"candidates":[{"text":"The creature hidden in IKEA","archetype":"creature"}]}\nThanks.',
    );
    assert.deepEqual(value, {
      candidates: [
        { text: "The creature hidden in IKEA", archetype: "creature" },
      ],
    });
  });

  test("parses fenced JSON and ignores braces inside strings", () => {
    const value = extractJsonValue(
      '```json\n{"text":"a {nested} brace","ok":true}\n```\nextra',
    );
    assert.deepEqual(value, { text: "a {nested} brace", ok: true });
  });
});
