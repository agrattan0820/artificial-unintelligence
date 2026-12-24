import type { User } from "database";
import { shuffleArray } from "./random";

export function prepareQuestionsForGame({
  gameId,
  questions,
  players,
}: {
  gameId: number;
  questions: { count: number; questionId: number }[];
  players: User[];
}) {
  const amountOfRounds = 3;
  let roundCount = 0;
  let shuffledPlayers = [...players];

  const firstQuestion = questions[0];
  if (!firstQuestion) {
    throw new Error("No questions available to assign");
  }

  const lowestCount = firstQuestion.count;
  const lowCountArr: { count: number; questionId: number }[] = [];

  for (let i = 0; i < questions.length; i++) {
    const question = questions[i];
    if (!question || question.count !== lowestCount) {
      break;
    }
    lowCountArr.push(question);
  }

  // if there are enough questions with a low count, we want to shuffle through all of them to make it so that the first questions for players are always varied
  const questionsForGame =
    lowCountArr.length >= players.length * amountOfRounds
      ? shuffleArray(lowCountArr).splice(0, players.length * amountOfRounds)
      : shuffleArray(questions.slice(0, players.length * amountOfRounds));

  const questionsToGameData = questionsForGame.map((question, i) => {
    if (i % players.length === 0) {
      roundCount++;
      shuffledPlayers = shuffleArray(shuffledPlayers);
    }
    const playerIndex = i % players.length;
    const player1 = shuffledPlayers[playerIndex];
    const player2 =
      playerIndex === players.length - 1
        ? shuffledPlayers[0]
        : shuffledPlayers[playerIndex + 1];

    if (!player1 || !player2) {
      throw new Error("Unable to assign players to questions");
    }

    return {
      questionId: question.questionId,
      gameId,
      round: roundCount,
      player1: player1.id,
      player2: player2.id,
    };
  });

  return questionsToGameData;
}
