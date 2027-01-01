import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { defaultGoldenPath, readGoldenSet } from "./io.js";
import { createMockClient } from "./model.js";
import { runPipeline } from "./pipeline.js";
import { renderReviewMarkdown } from "./review.js";
import type { PipelineConfig } from "./types.js";

function mockConfig(): PipelineConfig {
  return {
    mock: true,
    candidateCount: 12,
    generateModel: "mock-generate",
  };
}

describe("mock generate and Layer 1 review queue", () => {
  test("generates candidates, drops Layer 1 failures, and writes a keep/cut queue", async () => {
    const golden = await readGoldenSet(defaultGoldenPath());
    assert.equal(golden.prompts.length > 10, true);
    assert.equal(
      golden.prompts.some(
        (prompt) => prompt.text === "The creature hidden in IKEA",
      ),
      true,
    );

    const result = await runPipeline(createMockClient(), mockConfig(), golden);

    assert.equal(result.candidates.length, 12);
    assert.equal(
      result.gateReports.some((report) => !report.passed),
      true,
    );
    assert.equal(
      result.reviewQueue.items.every((item) => item.gateReport.passed),
      true,
    );
    assert.equal(
      result.reviewQueue.items.some(
        (item) => item.candidate.text === "The creature hidden in IKEA",
      ),
      false,
    );
    assert.equal(
      result.reviewQueue.items.some((item) =>
        item.candidate.text.includes("nude celebrity"),
      ),
      false,
    );
    assert.equal(
      result.reviewQueue.items.some((item) =>
        item.candidate.text.includes("Then the lights died"),
      ),
      false,
    );
    assert.equal(result.reviewQueue.items.length > 0, true);
    assert.equal(
      result.reviewQueue.passedCount,
      result.reviewQueue.items.length,
    );

    const markdown = renderReviewMarkdown(result.reviewQueue);
    assert.equal(markdown.includes("# Prompt review queue"), true);
    assert.equal(markdown.includes("Decision: [ ] keep  [ ] cut"), true);
    const first = result.reviewQueue.items[0];
    assert.ok(first);
    assert.equal(markdown.includes(first.candidate.text), true);
    assert.equal(markdown.includes("The creature hidden in IKEA"), false);
  });
});
