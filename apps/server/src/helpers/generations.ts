import type { Generation } from "database";
import type { GameRoundGeneration } from "../types";

export function filterFaceOffGenerationsByQuestionId({
  questionId,
  faceOffGenerations,
}: {
  questionId: number;
  faceOffGenerations: Array<Generation | GameRoundGeneration>;
}) {
  return faceOffGenerations.flatMap((curr) => {
    if ("generation" in curr) {
      return curr.question.id === questionId ? [curr.generation] : [];
    }
    return curr.questionId === questionId ? [curr] : [];
  });
}

// Replicate SDK v1.x returns FileOutput objects (ReadableStream with url() method)
// See: https://github.com/replicate/replicate-javascript#file-outputs
interface FileOutput extends ReadableStream {
  url(): URL;
  blob(): Promise<Blob>;
}

function isFileOutput(value: unknown): value is FileOutput {
  return (
    typeof value === "object" &&
    value !== null &&
    "url" in value &&
    typeof value.url === "function"
  );
}

export function isReplicateImageOutput(
  res: unknown,
): res is [FileOutput, FileOutput] {
  return (
    Array.isArray(res) &&
    res.length === 2 &&
    isFileOutput(res[0]) &&
    isFileOutput(res[1])
  );
}
