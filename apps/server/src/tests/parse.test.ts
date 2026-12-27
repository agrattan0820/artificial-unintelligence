import { describe, expect, test } from "@jest/globals";

import {
  HttpError,
  parseClientEvent,
  parseConnectToRoom,
  parseGenerationSubmitted,
  parseImageInputs,
  parseNonEmptyString,
  parsePositiveInt,
  parseVoteSubmitted,
} from "../parse";

describe("parsePositiveInt", () => {
  test("accepts positive integers and numeric strings", () => {
    expect(parsePositiveInt(12, "id")).toBe(12);
    expect(parsePositiveInt("12", "id")).toBe(12);
  });

  test("rejects invalid ids", () => {
    expect(() => parsePositiveInt("12abc", "id")).toThrow(HttpError);
    expect(() => parsePositiveInt(0, "id")).toThrow(HttpError);
    expect(() => parsePositiveInt(-1, "id")).toThrow(HttpError);
    expect(() => parsePositiveInt(1.5, "id")).toThrow(HttpError);
  });
});

describe("parseNonEmptyString", () => {
  test("rejects blank strings", () => {
    expect(() => parseNonEmptyString("  ", "code")).toThrow(HttpError);
    expect(() => parseNonEmptyString(1, "code")).toThrow(HttpError);
  });
});

describe("socket payload parsers", () => {
  test("parses connectToRoom payloads", () => {
    expect(parseConnectToRoom({ code: "abcd", userId: "user-1" })).toEqual({
      code: "abcd",
      userId: "user-1",
    });
    expect(() => parseConnectToRoom({ code: "abcd" })).toThrow(HttpError);
  });

  test("parses clientEvent payloads", () => {
    expect(
      parseClientEvent({
        state: "START_GAME",
        gameId: 3,
        round: 1,
      }),
    ).toEqual({
      state: "START_GAME",
      gameId: 3,
      round: 1,
    });
  });

  test("parses generation and vote payloads", () => {
    expect(
      parseGenerationSubmitted({
        generationId: 9,
        gameId: 3,
        round: 2,
      }),
    ).toEqual({
      generationId: 9,
      gameId: 3,
      round: 2,
    });

    expect(
      parseVoteSubmitted({
        userId: "user-1",
        generationId: 9,
        gameId: 3,
        questionId: 4,
      }),
    ).toEqual({
      userId: "user-1",
      generationId: 9,
      gameId: 3,
      questionId: 4,
    });
  });
});

describe("parseImageInputs", () => {
  test("requires image text and urls", () => {
    expect(
      parseImageInputs([{ text: "a cat", imageUrl: "https://example.com" }]),
    ).toEqual([{ text: "a cat", imageUrl: "https://example.com" }]);
    expect(() => parseImageInputs([])).toThrow(HttpError);
    expect(() => parseImageInputs([{ text: "a cat" }])).toThrow(HttpError);
  });
});
