import type { NextApiRequest, NextApiResponse } from "next";
import type { NextAuthOptions } from "next-auth";
import NextAuth from "next-auth";
import type { GoogleProfile } from "next-auth/providers/google";
import GoogleProvider from "next-auth/providers/google";
import { db } from "database";
import { myDrizzleAdapter } from "@ai/components/my-drizzle-adapter";
import { captureMessage, captureException } from "@sentry/nextjs";
import { getAuthCookies, readCallbackUrlCookie } from "@ai/utils/auth-cookies";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getNicknameFromCallbackCookie(req?: NextApiRequest | Request): string {
  if (!req || !("cookies" in req)) {
    return "";
  }

  const cookies: unknown = req.cookies;
  if (!isRecord(cookies)) {
    return "";
  }

  const callbackUrlCookie = readCallbackUrlCookie(cookies);
  if (!callbackUrlCookie) {
    return "";
  }

  return new URL(callbackUrlCookie).searchParams.get("nickname") ?? "";
}

export const authOptions = (
  req?: NextApiRequest | Request,
): NextAuthOptions => {
  return {
    adapter: myDrizzleAdapter(db),
    providers: [
      GoogleProvider({
        clientId: process.env.GOOGLE_CLIENT_ID ?? "",
        clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
        profile(profile: GoogleProfile) {
          const cookieNickname = getNicknameFromCallbackCookie(req);

          if (!cookieNickname) {
            captureMessage(
              "No nickname was found when returning profile from Google callback.",
            );
          }

          return {
            id: profile.sub,
            name: profile.name,
            nickname: cookieNickname,
            emailVerified: new Date(),
            email: profile.email,
            image: profile.picture,
            createdAt: new Date(),
          };
        },
      }),
    ],
    pages: {
      signIn: "/sign-in",
      // signOut: "/auth/signout",
      error: "/auth/error",
      // verifyRequest: "/auth/verify-request", // (used for check email message)
      // newUser: "/auth/new-user", // New users will be directed here on first sign in (leave the property out if not of interest)
    },
    callbacks: {
      session({ session, user }) {
        session.user = user;
        return session;
      },
    },
    logger: {
      error(code, metadata) {
        captureException(metadata, { tags: { code } });
      },
    },
    cookies: getAuthCookies(),
  };
};

export default async function auth(req: NextApiRequest, res: NextApiResponse) {
  await NextAuth(req, res, authOptions(req));
}
