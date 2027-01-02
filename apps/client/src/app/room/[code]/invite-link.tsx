"use client";

import { useEffect } from "react";
import toast from "react-hot-toast";
import { FiCheckSquare, FiCopy } from "react-icons/fi";
import posthog from "posthog-js";

import useLinkShare from "@ai/utils/hooks/use-link-share";
import { cn } from "@ai/utils/cn";

const InviteLink = ({
  code,
  roomIsFull,
}: {
  code: string;
  roomIsFull: boolean;
}) => {
  const { link, copying, setCopying, onClick } = useLinkShare({
    title: "Join My Artificial Unintelligence Room",
    slug: `/invite/${code}`,
    callback: () => toast("Invite Link Copied to Clipboard"),
  });

  useEffect(() => {
    if (copying) {
      const timer = setTimeout(() => {
        setCopying(false);
      }, 2000);
      return () => {
        clearTimeout(timer);
      };
    }

    return undefined;
  }, [copying, setCopying]);

  return (
    <button
      className={cn(
        "mx-auto hidden w-full items-center justify-center gap-2 rounded-xl border-2 border-indigo-600 p-8 text-xl underline-offset-2 sm:flex sm:w-auto",
        !roomIsFull && "hover:underline",
      )}
      onClick={() => {
        posthog.capture("invite_link_shared", { source: "lobby_link" });
        onClick();
      }}
      disabled={roomIsFull}
    >
      <span id="inviteLink">
        {!roomIsFull
          ? link.split(
              process.env.NODE_ENV === "production"
                ? "https://www."
                : "http://",
            )[1]
          : "Room is full!"}
      </span>
      {!roomIsFull && <span>{copying ? <FiCheckSquare /> : <FiCopy />}</span>}
    </button>
  );
};

export default InviteLink;
