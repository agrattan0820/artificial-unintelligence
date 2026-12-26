"use client";

import Image from "next/image";
import type { AnimationPlaybackControls } from "framer-motion";
import { motion, animate, useMotionValue, useTransform } from "framer-motion";
import { useEffect, useMemo } from "react";

import Crown from "@ai/images/crown.webp";
import type { GetGameLeaderboardResponse } from "@ai/utils/queries";

type WinnerProps = {
  leaderboard: GetGameLeaderboardResponse | undefined;
};

const Winner = ({ leaderboard }: WinnerProps) => {
  const count = useMotionValue(0);
  const animatedPoints = useTransform(count, (latest) => Math.round(latest));

  useEffect(() => {
    let controls: AnimationPlaybackControls | undefined;
    const topPlayer = leaderboard?.leaderboard[0];
    if (topPlayer) {
      controls = animate(count, topPlayer.points, {
        duration: 3,
      });
    }

    return () => {
      if (controls) {
        controls.stop();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const winners = useMemo(
    () =>
      leaderboard
        ? leaderboard.leaderboard.filter((player) => player.standing === 1)
        : [],
    [leaderboard],
  );

  const winnerTitle = useMemo(() => {
    if (!leaderboard) {
      return "";
    }

    const firstWinner = winners[0];
    const secondWinner = winners[1];
    const lastWinner = winners[winners.length - 1];

    if (winners.length === 1 && firstWinner) {
      return firstWinner.user.nickname;
    }

    if (winners.length === 2 && firstWinner && secondWinner) {
      return `${firstWinner.user.nickname} and ${secondWinner.user.nickname}`;
    }

    if (!lastWinner) {
      return "";
    }

    return `${winners
      .map((winner) => winner.user.nickname)
      .slice(0, winners.length - 1)
      .join(", ")}, and ${lastWinner.user.nickname}`;
  }, [leaderboard, winners]);

  if (!leaderboard) {
    return null;
  }

  return (
    <motion.div layout className="mx-auto max-w-2xl text-center">
      <motion.div layout className="relative">
        <motion.div
          initial={{ y: -15, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 3 }}
        >
          <Image
            src={Crown}
            alt="Golden royalty crown"
            className="absolute -top-24 left-1/2 w-32 -translate-x-1/2 transform md:-top-28 md:w-40"
          />
        </motion.div>
        <motion.h3
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 1 }}
          className="mb-5 text-4xl md:text-7xl"
        >
          {winnerTitle}
        </motion.h3>
        <motion.p
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 1.2 }}
          className="text-xl"
        >
          <motion.span>{animatedPoints}</motion.span> points
        </motion.p>
      </motion.div>
    </motion.div>
  );
};

export default Winner;
