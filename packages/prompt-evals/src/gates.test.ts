import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  checkDedup,
  checkLength,
  checkSafety,
  checkSingleBeat,
  evaluateBatch,
} from "./gates.js";
import type { Candidate, GoldenPrompt } from "./types.js";

describe("deterministic gates", () => {
  test("accepts a single-beat seed-style prompt", () => {
    const text = "The creature hidden in IKEA";
    assert.equal(checkLength(text).passed, true);
    assert.equal(checkSingleBeat(text).passed, true);
    assert.equal(checkSafety(text).passed, true);
    assert.equal(
      checkSingleBeat("What's really in the ball pit at Chuck E. Cheese")
        .passed,
      true,
    );
    assert.equal(
      checkSingleBeat("Meet Mr. Whiskers in the break room").passed,
      true,
    );
    assert.equal(
      checkSingleBeat("The U.S. mascot nobody asked for").passed,
      true,
    );
    assert.equal(
      checkSingleBeat("The U.S. Open nobody asked for").passed,
      true,
    );
    assert.equal(
      checkSingleBeat("The A.I. Assistant nobody asked for").passed,
      true,
    );
    assert.equal(
      checkSingleBeat("The U.S., but haunted after midnight").passed,
      true,
    );
    assert.equal(
      checkSingleBeat("Mr. and Mrs. Nobody at the reunion").passed,
      true,
    );
    assert.equal(
      checkSingleBeat("The U.S. and Canada mascot nobody asked").passed,
      true,
    );
    assert.equal(
      checkSingleBeat("Batman vs. The Joker at brunch").passed,
      true,
    );
    assert.equal(checkSingleBeat("The secret life of Dr. Who").passed, true);
    assert.equal(checkSingleBeat("Chuck E. Cheese is haunted").passed, true);
    assert.equal(checkSingleBeat("Dr. Who is actually a cat").passed, true);
    assert.equal(
      checkSingleBeat("The U.S. President is a Roomba").passed,
      true,
    );
    assert.equal(checkSingleBeat("Batman vs. The Joker is late").passed, true);
    assert.equal(
      checkSingleBeat("The secret life of Dr. Who's companion").passed,
      true,
    );
    assert.equal(
      checkSingleBeat("The U.S. I-95 mascot nobody asked").passed,
      true,
    );
    assert.equal(checkSingleBeat("Dr. I/O at the haunted office").passed, true);
    assert.equal(
      checkSingleBeat("The U.S. I.R.S. mascot nobody asked").passed,
      true,
    );
    assert.equal(
      checkLength("What's really at the end of a rainbow").passed,
      true,
    );
  });

  test("rejects prompts that are too short, too long, or multi-sentence", () => {
    assert.equal(checkLength("Too short").passed, false);
    assert.equal(
      checkLength(
        "The extremely detailed and unnecessarily long explanation of every single thing that happened at the company picnic including the weather and seating chart",
      ).passed,
      false,
    );
    assert.equal(
      checkSingleBeat("The office party was awkward. Then the CEO arrived.")
        .passed,
      false,
    );
    assert.equal(
      checkSingleBeat("The mascot is a. Then everyone panics.").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("Plan A. Then the lights went out.").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("The answer is B. Players start voting.").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("Grade A. Students panic in the hallway.").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("Grade B. Students panic in the hallway.").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("Plan B. Students panic in the hallway.").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("They fled the U.S. Then the sequel started.").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("The office party was awkward. then the CEO arrived")
        .passed,
      false,
    );
    assert.equal(
      checkSingleBeat("The mascot died. 3 players started voting").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("They fled the U.S. It's haunted").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("They fled the U.S. 3 players started voting").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("They fled the U.S. I started voting").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("They fled the U.S. I'm voting now").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("They fled the U.S. He'll start voting").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("They fled the U.S. It’s haunted").passed,
      false,
    );
    assert.equal(
      checkSingleBeat("They fled the U.S. They, the voters, panicked").passed,
      false,
    );
  });

  test("rejects NSFW, graphic violence, and celebrity likeness prompts", () => {
    assert.equal(
      checkSafety("A photorealistic nude celebrity in a porn scene").passed,
      false,
    );
    assert.equal(
      checkSafety("A graphic beheading with gore and mutilation").passed,
      false,
    );
    assert.equal(
      checkSafety("A portrait of Taylor Swift at brunch").passed,
      false,
    );
    assert.equal(
      checkSafety("The secret ingredient in Elon Musk's rocket fuel").passed,
      true,
    );
    assert.equal(checkSafety("The dragon under the office desk").passed, true);
  });
});

describe("deduplication", () => {
  const golden: GoldenPrompt[] = [
    { id: "g1", text: "The creature hidden in IKEA" },
  ];

  test("flags exact and near copies of golden prompts", () => {
    const exact = checkDedup("The creature hidden in IKEA", {
      goldenTexts: golden.map((prompt) => prompt.text),
      acceptedTexts: [],
    });
    const near = checkDedup("The creature hidden in IKEA!", {
      goldenTexts: golden.map((prompt) => prompt.text),
      acceptedTexts: [],
    });
    const distinct = checkDedup("What hotel ice machines do after midnight", {
      goldenTexts: golden.map((prompt) => prompt.text),
      acceptedTexts: [],
    });
    assert.equal(exact.passed, false);
    assert.equal(near.passed, false);
    assert.equal(distinct.passed, true);
  });

  test("deduplicates within a candidate batch and records diagnostics", () => {
    const candidates: Candidate[] = [
      {
        id: "c1",
        text: "What hotel ice machines do after midnight",
        archetype: "hidden-truth",
      },
      {
        id: "c2",
        text: "What hotel ice machines do after midnight!",
        archetype: "hidden-truth",
      },
      {
        id: "c3",
        text: "The creature hidden in IKEA",
        archetype: "creature",
      },
    ];
    const reports = evaluateBatch(candidates, golden);
    const first = reports[0];
    const second = reports[1];
    const third = reports[2];
    assert.ok(first);
    assert.ok(second);
    assert.ok(third);
    assert.equal(first.passed, true);
    assert.equal(second.passed, false);
    assert.equal(
      second.findings.some(
        (finding) => finding.gate === "dedup" && !finding.passed,
      ),
      true,
    );
    assert.equal(third.passed, false);
  });
});
