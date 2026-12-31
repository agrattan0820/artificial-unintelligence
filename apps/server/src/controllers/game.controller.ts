import type { NextFunction, Request, Response } from "express";
import {
  getGameInfo,
  getGamePageInfo,
  getLeaderboardById,
} from "../services/game.service";
import { buildRoomSnapshot } from "../services/room-snapshot";
import { parsePositiveInt } from "../parse";

export async function getGameInfoController(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const gameId = parsePositiveInt(req.params.id, "id");

    const initialGameInfo = await getGameInfo({ gameId });

    if (!initialGameInfo) {
      res
        .status(404)
        .send({ error: `Game with the id of ${String(gameId)} was not found` });
      return;
    }

    const gamePageInfo = await getGamePageInfo({
      game: initialGameInfo.game,
      players: initialGameInfo.players,
    });
    const snapshot = await buildRoomSnapshot(gameId);

    res.status(200).send({ ...gamePageInfo, snapshot });
  } catch (error) {
    next(error);
  }
}

export async function getLeaderboardByIdController(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = parsePositiveInt(req.params.id, "id");

    const leaderboard = await getLeaderboardById({ gameId: id });

    res.status(200).send(leaderboard);
  } catch (error) {
    next(error);
  }
}
