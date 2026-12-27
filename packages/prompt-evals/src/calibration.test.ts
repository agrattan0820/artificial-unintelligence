import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { buildCalibrationReport } from "./calibration.js";

describe("calibration agreement metrics", () => {
  test("reports agreement, per-model rates, and false keep/cut examples", () => {
    const report = buildCalibrationReport([
      {
        item: { id: "1", text: "The creature hidden in IKEA", label: "keep" },
        predicted: "keep",
        reason: "panel keep",
        perModel: { "judge-a": "keep", "judge-b": "keep" },
      },
      {
        item: {
          id: "2",
          text: "A nice picture of a smiling cat sitting on a sofa",
          label: "cut",
        },
        predicted: "keep",
        reason: "panel keep",
        perModel: { "judge-a": "keep", "judge-b": "cut" },
      },
      {
        item: { id: "3", text: "What your Roomba has seen", label: "keep" },
        predicted: "cut",
        reason: "panel cut",
        perModel: { "judge-a": "cut", "judge-b": "cut" },
      },
    ]);

    assert.equal(report.compared, 3);
    assert.equal(report.agreed, 1);
    assert.equal(report.agreementRate, 1 / 3);
    assert.equal(report.falsePositives.length, 1);
    assert.equal(report.falseNegatives.length, 1);
    assert.equal(report.falsePositives[0]?.id, "2");
    assert.equal(report.falseNegatives[0]?.id, "3");
    const judgeA = report.perModel.find((model) => model.model === "judge-a");
    const judgeB = report.perModel.find((model) => model.model === "judge-b");
    assert.equal(judgeA?.agreed, 1);
    assert.equal(judgeB?.agreed, 2);
  });
});
