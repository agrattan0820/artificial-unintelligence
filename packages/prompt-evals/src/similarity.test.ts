import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  cosineSimilarity,
  isDuplicateScore,
  lexicalSimilarity,
  normalizedEditSimilarity,
  trigramJaccard,
} from "./similarity.js";

describe("lexical similarity fallback", () => {
  test("scores identical prompts as duplicates and unrelated prompts as distinct", () => {
    assert.equal(
      lexicalSimilarity(
        "The creature hidden in IKEA",
        "The creature hidden in IKEA",
      ),
      1,
    );
    assert.equal(
      isDuplicateScore(
        lexicalSimilarity(
          "The creature hidden in IKEA",
          "The creature hidden in IKEA",
        ),
        "lexical",
      ),
      true,
    );
    assert.equal(
      isDuplicateScore(
        lexicalSimilarity(
          "The creature hidden in IKEA",
          "If dogs had invented the internet",
        ),
        "lexical",
      ),
      false,
    );
  });

  test("trigram Jaccard and normalized edit similarity stay in range", () => {
    const jaccard = trigramJaccard(
      "What your Roomba has seen",
      "What your Roomba has seen today",
    );
    const edit = normalizedEditSimilarity(
      "What your Roomba has seen",
      "What your Roomba has seen today",
    );
    assert.equal(jaccard > 0.5 && jaccard < 1, true);
    assert.equal(edit > 0.5 && edit < 1, true);
  });

  test("embedding cosine can mark near-duplicates when vectors are supplied", () => {
    assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
    assert.equal(isDuplicateScore(0.95, "embedding"), true);
    assert.equal(isDuplicateScore(0.5, "embedding"), false);
  });
});
