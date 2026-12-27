import * as crypto from "crypto";
import type { NewRoom, NewUserRoom } from "database";
import { db, rooms, usersToRooms, users } from "database";
import { and, eq } from "drizzle-orm";
import { requireFirst } from "../utils";
import { pickJoinedRoomMembership } from "../helpers/rooms-join";

export { findNextHost } from "../helpers/rooms";

export async function createRoom({ hostId }: { hostId: string }) {
  let roomCode = crypto.randomBytes(4).toString("hex");

  for (;;) {
    const doesRoomCodeExist = await db
      .select()
      .from(rooms)
      .where(eq(rooms.code, roomCode));

    if (doesRoomCodeExist.length === 0) {
      break;
    }

    roomCode = crypto.randomBytes(4).toString("hex");
  }

  const newRoom: NewRoom = {
    hostId,
    code: roomCode,
  };
  const createRoom = await db.insert(rooms).values(newRoom).returning();

  return requireFirst(createRoom, "Failed to create room");
}

export async function joinRoom({
  userId,
  code,
}: {
  userId: string;
  code: string;
}) {
  const newUserRoomRelationship: NewUserRoom = {
    userId,
    roomCode: code,
  };

  const addUserToRoom = await db
    .insert(usersToRooms)
    .values(newUserRoomRelationship)
    .onConflictDoNothing({
      target: [usersToRooms.userId, usersToRooms.roomCode],
    })
    .returning();

  if (addUserToRoom[0]) {
    return addUserToRoom[0];
  }

  const existingUserRoom = await db
    .select()
    .from(usersToRooms)
    .where(
      and(eq(usersToRooms.userId, userId), eq(usersToRooms.roomCode, code)),
    );

  return pickJoinedRoomMembership(addUserToRoom, existingUserRoom);
}

export async function leaveRoom({
  userId,
  code,
}: {
  userId: string;
  code: string;
}) {
  const removeUserFromRoom = await db
    .delete(usersToRooms)
    .where(
      and(eq(usersToRooms.userId, userId), eq(usersToRooms.roomCode, code)),
    )
    .returning();

  return removeUserFromRoom[0];
}

export async function getRoom({ code }: { code: string }) {
  const room = await db.select().from(rooms).where(eq(rooms.code, code));

  const currentRoom = room[0];
  if (!currentRoom) {
    return null;
  }

  const players = await db
    .select({
      id: users.id,
      nickname: users.nickname,
      name: users.name,
      email: users.email,
      emailVerified: users.emailVerified,
      image: users.image,
      createdAt: users.createdAt,
    })
    .from(usersToRooms)
    .innerJoin(users, eq(usersToRooms.userId, users.id))
    .where(eq(usersToRooms.roomCode, code));

  return {
    ...currentRoom,
    players,
  };
}

export async function checkRoomForUserAndAdd({
  userId,
  roomCode,
}: {
  userId: string;
  roomCode: string;
}) {
  let roomInfo = await getRoom({ code: roomCode });
  const playerInRoom = roomInfo
    ? roomInfo.players.some((player) => player.id === userId)
    : false;
  if (roomInfo && !playerInRoom) {
    await joinRoom({ userId, code: roomCode });
    roomInfo = await getRoom({ code: roomCode });
  }
  return roomInfo;
}

export async function updateRoomHost({
  newHostId,
  roomCode,
}: {
  newHostId: string;
  roomCode: string;
}) {
  const updatedRoomInfo = await db
    .update(rooms)
    .set({ hostId: newHostId })
    .where(eq(rooms.code, roomCode))
    .returning();

  return requireFirst(updatedRoomInfo, "Failed to update room host");
}
