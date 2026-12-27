import type { NextFunction, Request, Response } from "express";

import { createRoom, joinRoom } from "../services/room.service";
import { deleteUser, updateUserNickname } from "../services/user.service";
import { isRecord, parseNonEmptyString } from "../parse";

export async function existingHostController(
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
    const nickname = parseNonEmptyString(body.nickname, "nickname");

    const newRoom = await createRoom({ hostId: userId });

    await updateUserNickname({
      userId,
      nickname,
    });

    await joinRoom({
      userId: userId,
      code: newRoom.code,
    });

    res.status(200).json({ room: newRoom });
  } catch (error) {
    next(error);
  }
}

export async function deleteUserController(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = parseNonEmptyString(req.params.id, "id");

    const deletedUser = await deleteUser({ userId: id });

    res.status(200).json({ user: deletedUser });
  } catch (error) {
    next(error);
  }
}
