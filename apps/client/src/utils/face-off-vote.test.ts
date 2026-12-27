import { describe, expect, test } from "@jest/globals";
import type { Generation, Question, User, Vote } from "database";

import { hasSubmittedVoteForFaceOff } from "./face-off-vote";
import type { QuestionGenerations, UserVote } from "./queries";

const createdAt = new Date("2026-01-01T00:00:00.000Z");

function user(id: string): User {
  return {
    id,
    name: id,
    nickname: id,
    email: `${id}@example.test`,
    emailVerified: null,
    image: null,
    createdAt,
  };
}

function generation(id: number, creatorId: string): Generation {
  return {
    id,
    userId: creatorId,
    questionId: 10,
    gameId: 1,
    text: `generation-${String(id)}`,
    imageUrl: `https://example.test/${String(id)}.png`,
    selected: true,
    createdAt,
  };
}

function vote(userId: string, generationId: number): UserVote {
  const recordedVote: Vote = {
    id: generationId,
    userId,
    generationId,
    createdAt,
  };
  return { vote: recordedVote, user: user(userId) };
}

const question: Question = {
  id: 10,
  text: "Prompt",
  createdAt,
};

const faceOff: QuestionGenerations = {
  question,
  player1: user("player-1"),
  player1Generation: generation(1, "player-1"),
  player2: user("player-2"),
  player2Generation: generation(2, "player-2"),
};

describe("hasSubmittedVoteForFaceOff", () => {
  test("returns true when the current user already voted on this face-off", () => {
    expect(
      hasSubmittedVoteForFaceOff({
        userId: "voter-1",
        votedPlayers: [vote("voter-1", 1)],
        currQuestionGenerations: faceOff,
      }),
    ).toBe(true);
  });

  test("ignores votes from a previous face-off in the same round", () => {
    expect(
      hasSubmittedVoteForFaceOff({
        userId: "voter-1",
        votedPlayers: [vote("voter-1", 99)],
        currQuestionGenerations: faceOff,
      }),
    ).toBe(false);
  });
});
