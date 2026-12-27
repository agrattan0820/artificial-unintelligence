import { describe, expect, test } from "vitest";
import { getRandomInt, shuffleArray } from "../helpers/random";
import { getJoinedRoomCodes, getSocketHandshakeAuth } from "../utils";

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
