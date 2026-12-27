import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  applyBye,
  applyMatch,
  bradleyTerryScores,
  DEFAULT_ELO,
  initialRatings,
  pairKey,
  pairSwiss,
  rankRatings,
  resolvePositionSwap,
  shouldSwapOrder,
  unpairedId,
  updateElo,
} from "./tournament.js";
import type { PairwiseJudgment, ResolvedMatch } from "./types.js";

function judgment(
  leftId: string,
  rightId: string,
  winnerId: string,
): PairwiseJudgment {
  return {
    leftId,
    rightId,
    winnerId,
    model: "mock",
    swapped: false,
    rationale: "test",
    criteria: {
      "visual-distinction": winnerId === leftId ? "left" : "right",
      "laugh-factor": winnerId === leftId ? "left" : "right",
    },
  };
}

describe("Swiss pairing and Elo", () => {
  test("pairs similar ratings and avoids rematches", () => {
    const elo = new Map([
      ["a", 1600],
      ["b", 1590],
      ["c", 1400],
      ["d", 1390],
    ]);
    const first = pairSwiss(["a", "b", "c", "d"], elo, new Set());
    assert.equal(first.length, 2);
    const played = new Set(first.map(([left, right]) => pairKey(left, right)));
    const second = pairSwiss(["a", "b", "c", "d"], elo, played);
    for (const [left, right] of second) {
      assert.equal(played.has(pairKey(left, right)), false);
    }
  });

  test("updates Elo so the winner rises and Bradley-Terry ranks that winner first", () => {
    assert.equal(updateElo(DEFAULT_ELO, DEFAULT_ELO, 1) > DEFAULT_ELO, true);
    const ratings = initialRatings(["a", "b"]);
    applyMatch(ratings, "a", "b", "a");
    const ranked = rankRatings(ratings.values());
    assert.equal(ranked[0]?.id, "a");
    const matches: ResolvedMatch[] = [
      {
        leftId: "a",
        rightId: "b",
        winnerId: "a",
        positionBias: false,
        judgments: [],
      },
    ];
    const bt = bradleyTerryScores(["a", "b"], matches);
    assert.equal((bt.get("a") ?? 0) > (bt.get("b") ?? 0), true);
  });

  test("awards a Swiss bye when the entrant count is odd", () => {
    const elo = new Map([
      ["a", 1600],
      ["b", 1500],
      ["c", 1400],
    ]);
    const pairs = pairSwiss(["a", "b", "c"], elo, new Set());
    assert.equal(pairs.length, 1);
    const bye = unpairedId(["a", "b", "c"], pairs);
    assert.equal(bye, "c");
    const ratings = initialRatings(["a", "b", "c"]);
    applyBye(ratings, "c");
    assert.equal((ratings.get("c")?.games ?? 0) === 1, true);
    assert.equal((ratings.get("c")?.elo ?? 0) > DEFAULT_ELO, true);
  });
});

describe("position-bias handling", () => {
  test("treats consistent winners as real wins and left-side picks as ties", () => {
    const agree = resolvePositionSwap(
      judgment("a", "b", "a"),
      judgment("b", "a", "a"),
    );
    assert.deepEqual(agree, { winnerId: "a", positionBias: false });

    const biased = resolvePositionSwap(
      judgment("a", "b", "a"),
      judgment("b", "a", "b"),
    );
    assert.deepEqual(biased, { winnerId: "tie", positionBias: true });
  });

  test("order randomization is deterministic for a seed and can swap", () => {
    const first = shouldSwapOrder("cand-1", "cand-2", 1, 7);
    const again = shouldSwapOrder("cand-1", "cand-2", 1, 7);
    assert.equal(first, again);
    const seen = new Set<boolean>();
    for (let round = 1; round <= 12; round += 1) {
      seen.add(shouldSwapOrder("cand-1", "cand-2", round, 7));
    }
    assert.equal(seen.size, 2);
  });
});
