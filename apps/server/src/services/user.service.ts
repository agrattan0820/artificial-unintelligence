import { and, eq, gt } from "drizzle-orm";
import { db, sessions, users } from "database";
import { requireFirst } from "../utils";

export async function updateUserNickname({
  userId,
  nickname,
}: {
  userId: string;
  nickname: string;
}) {
  const updatedUser = await db
    .update(users)
    .set({ nickname })
    .where(eq(users.id, userId))
    .returning();

  return requireFirst(updatedUser, "Failed to update user nickname");
}

export async function checkUserSession({
  sessionToken,
}: {
  sessionToken: string;
}) {
  const checkDBForSession = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.sessionToken, sessionToken),
        gt(sessions.expires, new Date()),
      ),
    );

  return checkDBForSession[0];
}

export async function deleteUser({ userId }: { userId: string }) {
  const deletedUser = await db
    .delete(users)
    .where(eq(users.id, userId))
    .returning();

  return requireFirst(deletedUser, "Failed to delete user");
}
