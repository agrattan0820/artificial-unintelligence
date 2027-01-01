import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { setUser } from "@ai/utils/report-error-server";

import { existingHost } from "@ai/utils/queries";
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

  if (!nickname) {
    redirect("/");
  }

  const roomForExistingUser = await existingHost({
    userId: session.user.id,
    nickname,
    sessionToken: sessionToken.value,
  });

  redirect(`/room/${roomForExistingUser.room.code}`);
}
