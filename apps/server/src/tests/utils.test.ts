import { describe, expect, test } from "vitest";
import { getRandomInt, shuffleArray } from "../helpers/random";
import {
  parsePersistedGamePhase,
  requireHandshakeUserId,
  shouldPersistClientGameState,
} from "../utils";

describe("randomInt", () => {
  test("expects random integer to be greater than or equal to 0 and less than 100", () => {
    const randomInt = getRandomInt(0, 100);
    expect(randomInt).toBeGreaterThanOrEqual(0);
    expect(randomInt).toBeLessThan(100);
  });
  test("expects random integer to be 50 if the min is 50 and the max is 51", () => {
    const randomInt = getRandomInt(50, 51);
    expect(randomInt).toBe(50);
  });
});

describe("shuffleArray", () => {
  test("expects the outputted array to have the same length as the original array", () => {
    const arrOfNums = Array.from({ length: 100 }, (_, i) => i + 1);
    const arrCopy = [...arrOfNums];
    const shuffledArray = shuffleArray(arrCopy);

    expect(shuffledArray.length).toBe(arrOfNums.length);
  });
  test("expects the outputted array's contents to not match the original array's", () => {
    const arrOfNums = Array.from({ length: 100 }, (_, i) => i + 1);
    const arrCopy = [...arrOfNums];
    const shuffledArray = shuffleArray(arrCopy);

    expect(shuffledArray).not.toEqual(arrOfNums);
  });
});

describe("requireHandshakeUserId", () => {
  test("rejects a spoofed payload user id", () => {
    expect(() =>
      requireHandshakeUserId(
        { handshake: { auth: { userId: "session-user" } } },
        "other-user",
      ),
    ).toThrow("Unauthorized");
  });
});

describe("parsePersistedGamePhase", () => {
  test("reads face-off phase and question index from a persisted snapshot", () => {
    expect(
      parsePersistedGamePhase(
        JSON.stringify({
          status: "active",
          value: "faceOff",
          context: { round: 1, playerCount: 5, questionIdx: 0 },
        }),
      ),
    ).toEqual({ value: "faceOff", round: 1, questionIdx: 0 });
  });

  test("returns null for an unreadable snapshot", () => {
    expect(parsePersistedGamePhase("FACE_OFF")).toBeNull();
    expect(
      parsePersistedGamePhase(JSON.stringify({ value: "faceOff" })),
    ).toBeNull();
  });
});

describe("shouldPersistClientGameState", () => {
  const faceOff = (questionIdx: number, round = 1) =>
    JSON.stringify({
      status: "active",
      value: "faceOff",
      context: { round, playerCount: 5, questionIdx },
    });

  test("persists a later face-off snapshot when the cached phase is already faceOff", () => {
    expect(
      shouldPersistClientGameState({
        cachedState: faceOff(0),
        clientState: faceOff(1),
      }),
    ).toBe(true);
  });

  test("does not rewind to an earlier face-off question", () => {
    expect(
      shouldPersistClientGameState({
        cachedState: faceOff(1),
        clientState: faceOff(0),
      }),
    ).toBe(false);
  });
});
