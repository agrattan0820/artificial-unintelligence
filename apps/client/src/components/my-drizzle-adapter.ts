import { and, eq } from "drizzle-orm";
import type { PgTableFn } from "drizzle-orm/pg-core";
import {
  timestamp,
  pgTable as defaultPgTableFn,
  text,
  primaryKey,
  integer,
} from "drizzle-orm/pg-core";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type {
  Adapter,
  AdapterAccount,
  AdapterSession,
  AdapterUser,
  VerificationToken,
} from "next-auth/adapters";
import crypto from "crypto";

function createTables(pgTable: PgTableFn) {
  const users = pgTable("users", {
    id: text("id").notNull().primaryKey(),
    nickname: text("nickname").notNull(),
    name: text("name"),
    email: text("email").notNull(),
    emailVerified: timestamp("email_verified", { mode: "date" }),
    image: text("image"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const accounts = pgTable(
    "accounts",
    {
      userId: text("user_id")
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
      type: text("type").$type<AdapterAccount["type"]>().notNull(),
      provider: text("provider").notNull(),
      providerAccountId: text("provider_account_id").notNull(),
      refresh_token: text("refresh_token"),
      access_token: text("access_token"),
      expires_at: integer("expires_at"),
      token_type: text("token_type"),
      scope: text("scope"),
      id_token: text("id_token"),
      session_state: text("session_state"),
    },
    (account) => [
      primaryKey({ columns: [account.provider, account.providerAccountId] }),
    ],
  );

  const sessions = pgTable("sessions", {
    sessionToken: text("session_token").notNull().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  });

  const verificationTokens = pgTable(
    "verification_tokens",
    {
      identifier: text("identifier").notNull(),
      token: text("token").notNull(),
      expires: timestamp("expires", { mode: "date" }).notNull(),
    },
    (vt) => [primaryKey({ columns: [vt.identifier, vt.token] })],
  );

  return { users, accounts, sessions, verificationTokens };
}
export function myDrizzleAdapter(
  client: PostgresJsDatabase,
  tableFn = defaultPgTableFn,
): Adapter {
  const { users, accounts, sessions, verificationTokens } =
    createTables(tableFn);
  return {
    async createUser(data: AdapterUser | Omit<AdapterUser, "id">) {
      const nickname =
        "nickname" in data && typeof data.nickname === "string"
          ? data.nickname
          : "";
      const createdAt =
        "createdAt" in data && data.createdAt instanceof Date
          ? data.createdAt
          : undefined;
      const createdUser = await client
        .insert(users)
        .values({
          id: "id" in data && data.id ? data.id : crypto.randomUUID(),
          nickname,
          name: data.name,
          email: data.email,
          emailVerified: data.emailVerified,
          image: data.image,
          ...(createdAt ? { createdAt } : {}),
        })
        .returning()
        .then((res) => res[0]);
      if (!createdUser) {
        throw new Error("Failed to create user");
      }
      return createdUser;
    },
    async getUser(data) {
      return await client
        .select()
        .from(users)
        .where(eq(users.id, data))
        .then((res) => res[0] ?? null);
    },
    async getUserByEmail(data) {
      return await client
        .select()
        .from(users)
        .where(eq(users.email, data))
        .then((res) => res[0] ?? null);
    },
    async createSession(data) {
      const createdSession = await client
        .insert(sessions)
        .values(data)
        .returning()
        .then((res) => res[0]);
      if (!createdSession) {
        throw new Error("Failed to create session");
      }
      return createdSession;
    },
    async getSessionAndUser(data: string) {
      return await client
        .select({
          session: sessions,
          user: users,
        })
        .from(sessions)
        .where(eq(sessions.sessionToken, data))
        .innerJoin(users, eq(users.id, sessions.userId))
        .then((res) => res[0] ?? null);
    },
    async updateUser(data: Partial<AdapterUser> & { id: string }) {
      if (!data.id) {
        throw new Error("No user id.");
      }
      const updatedUser = await client
        .update(users)
        .set(data)
        .where(eq(users.id, data.id))
        .returning()
        .then((res) => res[0]);
      if (!updatedUser) {
        throw new Error("Failed to update user");
      }
      return updatedUser;
    },
    async updateSession(
      data: Partial<AdapterSession> & Pick<AdapterSession, "sessionToken">,
    ) {
      return await client
        .update(sessions)
        .set(data)
        .where(eq(sessions.sessionToken, data.sessionToken))
        .returning()
        .then((res) => res[0]);
    },
    async linkAccount(rawAccount: AdapterAccount) {
      const updatedAccount = await client
        .insert(accounts)
        .values(rawAccount)
        .returning()
        .then((res) => res[0]);
      if (!updatedAccount) {
        throw new Error("Failed to link account");
      }
      // Drizzle will return `null` for fields that are not defined.
      // However, the return type is expecting `undefined`.
      const account: AdapterAccount = {
        userId: updatedAccount.userId,
        type: updatedAccount.type,
        provider: updatedAccount.provider,
        providerAccountId: updatedAccount.providerAccountId,
        ...(updatedAccount.access_token === null
          ? {}
          : { access_token: updatedAccount.access_token }),
        ...(updatedAccount.token_type === null
          ? {}
          : { token_type: updatedAccount.token_type }),
        ...(updatedAccount.id_token === null
          ? {}
          : { id_token: updatedAccount.id_token }),
        ...(updatedAccount.refresh_token === null
          ? {}
          : { refresh_token: updatedAccount.refresh_token }),
        ...(updatedAccount.scope === null
          ? {}
          : { scope: updatedAccount.scope }),
        ...(updatedAccount.expires_at === null
          ? {}
          : { expires_at: updatedAccount.expires_at }),
        ...(updatedAccount.session_state === null
          ? {}
          : { session_state: updatedAccount.session_state }),
      };
      return account;
    },
    async getUserByAccount(account) {
      const dbAccount =
        (await client
          .select()
          .from(accounts)
          .where(
            and(
              eq(accounts.providerAccountId, account.providerAccountId),
              eq(accounts.provider, account.provider),
            ),
          )
          .leftJoin(users, eq(accounts.userId, users.id))
          .then((res) => res[0])) ?? null;
      if (!dbAccount) {
        return null;
      }
      return dbAccount.users;
    },
    async deleteSession(sessionToken) {
      const session = await client
        .delete(sessions)
        .where(eq(sessions.sessionToken, sessionToken))
        .returning()
        .then((res) => res[0] ?? null);
      return session;
    },
    async createVerificationToken(token: VerificationToken) {
      return await client
        .insert(verificationTokens)
        .values(token)
        .returning()
        .then((res) => res[0]);
    },
    async useVerificationToken(params: { identifier: string; token: string }) {
      return await client
        .delete(verificationTokens)
        .where(
          and(
            eq(verificationTokens.identifier, params.identifier),
            eq(verificationTokens.token, params.token),
          ),
        )
        .returning()
        .then((res) => res[0] ?? null);
    },
    async deleteUser(id) {
      await client
        .delete(users)
        .where(eq(users.id, id))
        .returning()
        .then((res) => res[0] ?? null);
    },
    async unlinkAccount(account) {
      const deletedAccount = await client
        .delete(accounts)
        .where(
          and(
            eq(accounts.providerAccountId, account.providerAccountId),
            eq(accounts.provider, account.provider),
          ),
        )
        .returning()
        .then((res) => res[0] ?? null);

      if (!deletedAccount) {
        return undefined;
      }

      const unlinkedAccount: AdapterAccount = {
        provider: deletedAccount.provider,
        type: deletedAccount.type,
        providerAccountId: deletedAccount.providerAccountId,
        userId: deletedAccount.userId,
      };

      return unlinkedAccount;
    },
  };
}
