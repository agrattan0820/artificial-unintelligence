import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { setUser } from "@ai/utils/report-error-server";

import { joinRoom } from "@ai/utils/queries";
import { authOptions } from "@ai/pages/api/auth/[...nextauth]";

export async function GET(req: Request): Promise<never> {
  const session = await getServerSession(authOptions(req));

  const cookieStore = await cookies();

  const sessionToken =
    cookieStore.get("__Secure-next-auth.session-token") ??
    cookieStore.get("next-auth.session-token");

  if (!session || !sessionToken) {
    redirect("/");
  }

  setUser({
    id: session.user.id,
    email: session.user.email ?? "",
    username: session.user.nickname,
  });

  const searchParams = new URL(req.url).searchParams;

  const nickname = searchParams.get("nickname");
  const roomCode = searchParams.get("code");

  if (!roomCode || !nickname) {
    redirect("/");
  }

  await joinRoom({
    userId: session.user.id,
    nickname,
    code: roomCode,
    sessionToken: sessionToken.value,
  });

  redirect(`/room/${roomCode}`);
}
