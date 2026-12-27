import { describe, expect, test } from "vitest";
import { getRandomInt, shuffleArray } from "../helpers/random";
import {
  getJoinedRoomCodes,
  getPersistedFaceOffProgress,
  getSocketHandshakeAuth,
  isGameProgressBehind,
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

describe("getSocketHandshakeAuth", () => {
  test("reads handshake auth from a live socket or a fetched remote socket", () => {
    expect(
      getSocketHandshakeAuth({
        handshake: {
          auth: {
            userId: "user-1",
            roomCode: "abcd1234",
            gameId: "12",
          },
        },
      }),
    ).toEqual({
      userId: "user-1",
      roomCode: "abcd1234",
      gameId: "12",
    });
  });

  test("ignores malformed handshake auth", () => {
    expect(
      getSocketHandshakeAuth({
        handshake: { auth: "nope" },
      }),
    ).toEqual({});
  });

  test("treats empty handshake ids as missing", () => {
    expect(
      getSocketHandshakeAuth({
        handshake: {
          auth: {
            userId: "user-1",
            roomCode: "",
            gameId: "",
          },
        },
      }),
    ).toEqual({
      userId: "user-1",
    });
  });
});

describe("getJoinedRoomCodes", () => {
  test("returns joined rooms without the socket id", () => {
    expect(
      getJoinedRoomCodes({
        id: "socket-1",
        rooms: ["socket-1", "abcd1234", ""],
      }),
    ).toEqual(["abcd1234"]);
  });
});

describe("getPersistedFaceOffProgress", () => {
  test("reads the current face-off question from a persisted snapshot", () => {
    expect(
      getPersistedFaceOffProgress(
        JSON.stringify({
          value: "faceOff",
          context: { questionIdx: 2 },
        }),
      ),
    ).toEqual({ inFaceOff: true, questionIdx: 2 });
  });

  test("does not treat later game states as an active face-off", () => {
    expect(
      getPersistedFaceOffProgress(
        JSON.stringify({
          value: "leaderboard",
          context: { questionIdx: 2 },
        }),
      ),
    ).toEqual({ inFaceOff: false, questionIdx: 2 });
  });
});

describe("isGameProgressBehind", () => {
  test("treats an earlier persisted state as behind the cached state", () => {
    expect(
      isGameProgressBehind({
        incomingState: JSON.stringify({
          value: "prompt",
          context: { questionIdx: 0 },
        }),
        incomingRound: 1,
        currentState: JSON.stringify({
          value: "promptDone",
          context: { questionIdx: 0 },
        }),
        currentRound: 1,
      }),
    ).toBe(true);
  });

  test("allows a later face-off question to advance", () => {
    expect(
      isGameProgressBehind({
        incomingState: JSON.stringify({
          value: "faceOff",
          context: { questionIdx: 2 },
        }),
        incomingRound: 1,
        currentState: JSON.stringify({
          value: "faceOff",
          context: { questionIdx: 1 },
        }),
        currentRound: 1,
      }),
    ).toBe(false);
  });

  test("allows the next face-off after results", () => {
    expect(
      isGameProgressBehind({
        incomingState: JSON.stringify({
          value: "faceOff",
          context: { questionIdx: 1 },
        }),
        incomingRound: 1,
        currentState: JSON.stringify({
          value: "faceOffResults",
          context: { questionIdx: 0 },
        }),
        currentRound: 1,
      }),
    ).toBe(false);
  });

  test("allows prompt after the incremented nextRound state", () => {
    expect(
      isGameProgressBehind({
        incomingState: JSON.stringify({
          value: "prompt",
          context: { questionIdx: 0 },
        }),
        incomingRound: 2,
        currentState: JSON.stringify({
          value: "nextRound",
          context: { questionIdx: 0 },
        }),
        currentRound: 2,
      }),
    ).toBe(false);
  });
});
