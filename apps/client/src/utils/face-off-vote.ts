import type { QuestionGenerations, UserVote } from "@ai/utils/queries";

export function hasSubmittedVoteForFaceOff({
  userId,
  votedPlayers,
  currQuestionGenerations,
}: {
  userId: string;
  votedPlayers: UserVote[];
  currQuestionGenerations: QuestionGenerations | undefined;
}): boolean {
  if (!currQuestionGenerations) {
    return false;
  }

  const currentGenerationIds = new Set([
    currQuestionGenerations.player1Generation.id,
    currQuestionGenerations.player2Generation.id,
  ]);

  return votedPlayers.some(
    (entry) =>
      entry.user.id === userId &&
      currentGenerationIds.has(entry.vote.generationId),
  );
}
