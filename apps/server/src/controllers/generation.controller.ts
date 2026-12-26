import type { NextFunction, Request, Response } from "express";
import {
  createGeneration,
  getFaceOffGenerations,
  getGenerationCount,
  getReplicateAIImages,
  mapGenerationsByQuestion,
} from "../services/generation.service";
import {
  isRecord,
  parseImageInputs,
  parseNonEmptyString,
  parsePositiveInt,
} from "../parse";
import {
  getReplicateRetryAfterSeconds,
  isReplicateRateLimitError,
} from "../helpers/replicate";

export async function createGenerationsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const body: unknown = req.body;
    if (!isRecord(body)) {
      res.status(400).send({ error: "Invalid request body" });
      return;
    }

    const userId = parseNonEmptyString(body.userId, "userId");
    const gameId = parsePositiveInt(body.gameId, "gameId");
    const questionId = parsePositiveInt(body.questionId, "questionId");
    const images = parseImageInputs(body.images);

    const generationCount = await getGenerationCount({
      gameId,
      userId,
      questionId,
    });

    if (generationCount >= 8) {
      throw new Error("Exceeded generation count for question.");
    }

    const generations = await Promise.all(
      images.map((image) =>
        createGeneration({
          userId,
          gameId,
          questionId,
          text: image.text,
          imageUrl: image.imageUrl,
        }),
      ),
    );

    res.status(200).send(generations);
  } catch (error) {
    next(error);
  }
}

export async function replicateAIController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const body: unknown = req.body;
    if (!isRecord(body)) {
      res.status(400).send({ error: "Please enter a valid prompt" });
      return;
    }

    const prompt =
      typeof body.prompt === "string" ? body.prompt.trim() : undefined;

    if (!prompt) {
      res.status(400).send({ error: "Please enter a valid prompt" });
      return;
    }

    const replicateAIImages = await getReplicateAIImages({ prompt });

    res.status(200).send({ result: replicateAIImages });
  } catch (error) {
    if (isReplicateRateLimitError(error)) {
      const retryAfter = getReplicateRetryAfterSeconds(error);
      res.setHeader("Retry-After", String(retryAfter));
      res.status(429).send({
        error: "Image generation is rate limited. Please try again shortly.",
        retryAfter,
      });
      return;
    }

    next(error);
  }
}

export async function getFaceOffsController(
  req: Request<{ gameId: string; round: string }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const gameId = parsePositiveInt(req.params.gameId, "gameId");
    const round = parsePositiveInt(req.params.round, "round");

    const faceOffGenerations = await getFaceOffGenerations({
      gameId,
      round,
    });

    const faceOffs = mapGenerationsByQuestion({
      faceOffGenerations,
    });

    res.status(200).send(faceOffs);
  } catch (error) {
    next(error);
  }
}
