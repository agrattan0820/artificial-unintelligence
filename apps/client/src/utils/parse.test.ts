import { describe, expect, test } from "@jest/globals";

import {
  getCurrentFaceOffQuestionId,
  parseServerEvent,
  shouldApplyServerEvent,
} from "./parse";

describe("parseServerEvent", () => {
  test("parses generation NEXT events", () => {
    expect(parseServerEvent({ type: "NEXT" })).toEqual({ type: "NEXT" });
  });

  test("parses face-off NEXT events with a question id", () => {
    expect(parseServerEvent({ type: "NEXT", questionId: 12 })).toEqual({
      type: "NEXT",
      questionId: 12,
    });
  });
});

describe("shouldApplyServerEvent", () => {
  test("applies unscoped NEXT events", () => {
    expect(
      shouldApplyServerEvent({
        event: { type: "NEXT" },
        inFaceOff: false,
        currentQuestionId: 12,
      }),
    ).toBe(true);
  });

  test("applies a face-off NEXT only for the current question", () => {
    expect(
      shouldApplyServerEvent({
        event: { type: "NEXT", questionId: 12 },
        inFaceOff: true,
        currentQuestionId: 12,
      }),
    ).toBe(true);
    expect(
      shouldApplyServerEvent({
        event: { type: "NEXT", questionId: 11 },
        inFaceOff: true,
        currentQuestionId: 12,
      }),
    ).toBe(false);
    expect(
      shouldApplyServerEvent({
        event: { type: "NEXT", questionId: 12 },
        inFaceOff: false,
        currentQuestionId: 12,
      }),
    ).toBe(false);
  });
});

describe("getCurrentFaceOffQuestionId", () => {
  test("falls back to question-id order while face-offs are loading", () => {
    expect(
      getCurrentFaceOffQuestionId({
        faceOffQuestionId: undefined,
        questions: [
          { id: 20, round: 1 },
          { id: 3, round: 1 },
          { id: 11, round: 1 },
        ],
        round: 1,
        questionIdx: 0,
      }),
    ).toBe(3);
  });
});
