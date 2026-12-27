import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";

import { parseCliArgs } from "./cli.js";
import {
  defaultGoldenPath,
  defaultLabelsPath,
  readCalibrationLabels,
  readGoldenSet,
  writeJson,
  writeText,
} from "./io.js";
import { createMockClient } from "./model.js";
import { runCalibration, runPipeline } from "./pipeline.js";
import { renderCalibrationMarkdown, renderReviewMarkdown } from "./review.js";
import type { PipelineConfig } from "./types.js";

function mockConfig(outDir: string): PipelineConfig {
  return {
    mock: true,
    candidateCount: 12,
    topK: 5,
    swissRounds: 3,
    playerAnswerCount: 4,
    seed: 7,
    generateModel: "mock-generate",
    simulateModel: "mock-simulate",
    judgeModels: ["mock-judge-a", "mock-judge-b", "mock-judge-c"],
    embeddingModel: "mock-embed",
    goldenPath: defaultGoldenPath(),
    labelsPath: defaultLabelsPath(),
    outDir,
  };
}

describe("mock pipeline", () => {
  test("runs generate, gates, tournament, and writes a review queue", async () => {
    const golden = await readGoldenSet(defaultGoldenPath());
    assert.equal(golden.prompts.length > 10, true);
    assert.equal(
      golden.prompts.some(
        (prompt) => prompt.text === "The creature hidden in IKEA",
      ),
      true,
    );

    const outDir = await mkdtemp(join(tmpdir(), "prompt-evals-"));
    const result = await runPipeline(
      createMockClient(),
      mockConfig(outDir),
      golden,
    );

    assert.equal(result.candidates.length, 12);
    assert.equal(
      result.gateReports.some((report) => !report.passed),
      true,
    );
    assert.equal(result.reviewQueue.items.length, 5);
    assert.equal(result.reviewQueue.items[0]?.simulatedAnswers.length, 4);
    assert.equal(result.matches.length > 0, true);
    assert.equal(
      result.reviewQueue.items.every((item) => item.gateReport.passed),
      true,
    );

    await writeJson(join(outDir, "review-queue.json"), result.reviewQueue);
    await writeText(
      join(outDir, "review-queue.md"),
      renderReviewMarkdown(result.reviewQueue),
    );
    const markdown = await readFile(join(outDir, "review-queue.md"), "utf8");
    const json = JSON.parse(
      await readFile(join(outDir, "review-queue.json"), "utf8"),
    ) as { items: unknown[] };
    assert.equal(markdown.includes("# Prompt review queue"), true);
    assert.equal(markdown.includes("Simulated player answers"), true);
    assert.equal(json.items.length, 5);
  });

  test("calibrates the mock panel against human keep/cut labels", async () => {
    const golden = await readGoldenSet(defaultGoldenPath());
    const labels = await readCalibrationLabels(defaultLabelsPath());
    const report = await runCalibration(
      createMockClient(),
      mockConfig(defaultGoldenPath()),
      golden,
      labels,
    );
    assert.equal(report.compared, labels.items.length);
    assert.equal(report.agreementRate >= 0.8, true);
    assert.equal(report.perModel.length, 3);
    const markdown = renderCalibrationMarkdown(report);
    assert.equal(markdown.includes("Judge panel calibration"), true);
  });

  test("parses CLI flags for mock runs", () => {
    const args = parseCliArgs(["run", "--mock", "--n", "8", "--k", "3"]);
    assert.equal(args.command, "run");
    assert.equal(args.mock, true);
    assert.equal(args.candidateCount, 8);
    assert.equal(args.topK, 3);
  });
});
