# prompt-evals

Offline prototype for generating Artificial Unintelligence game prompts and ranking them with a 3-layer eval pipeline. It does not change client, server, or database runtime behavior.

Game prompts live in `questions.text` (`packages/database/schema.ts`). The golden set in `data/golden-set.json` is copied from `packages/database/seed.ts`.

## Commands

From the repo root, after `pnpm install`:

```bash
# Full pipeline, no API keys
pnpm --filter prompt-evals cli --mock

# Individual stages
pnpm --filter prompt-evals cli generate --mock --n 12
pnpm --filter prompt-evals cli eval --mock --candidates packages/prompt-evals/out/candidates.json
pnpm --filter prompt-evals cli calibrate --mock

# Live models (pick one provider)
pnpm --filter prompt-evals cli run --n 12 --k 5
```

Outputs land in `packages/prompt-evals/out/` unless you pass `--out <dir>`:

- `candidates.json`
- `layer1.json` — per-candidate pass/fail diagnostics
- `tournament.json` — Swiss matches, Elo, Bradley-Terry, panel stats
- `review-queue.json` and `review-queue.md` — top K for human keep/cut
- `calibration-report.json` and `calibration-report.md`

Useful flags: `--n`, `--k`, `--rounds`, `--seed`, `--golden`, `--labels`, `--candidates`.

## Environment variables

`--mock` needs none of these.

Provider selection, first match wins:

| Variable             | Provider                                           |
| -------------------- | -------------------------------------------------- |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway (`AI_GATEWAY_BASE_URL` optional) |
| `XAI_API_KEY`        | xAI (`XAI_BASE_URL` optional)                      |
| `OPENAI_API_KEY`     | OpenAI-compatible (`OPENAI_BASE_URL` optional)     |
| `ANTHROPIC_API_KEY`  | Anthropic Messages API                             |

Live defaults depend on the selected provider:

| Provider  | Generate / simulate   | Default judge panel                                                    |
| --------- | --------------------- | ---------------------------------------------------------------------- |
| OpenAI    | `gpt-4.1-mini`        | `gpt-4.1-mini`, `gpt-4.1`, `gpt-4o`                                    |
| Gateway   | `openai/gpt-4.1-mini` | `openai/gpt-4.1-mini`, `openai/gpt-4.1`, `anthropic/claude-sonnet-4.6` |
| xAI       | `grok-3-mini`         | `grok-3-mini`, `grok-3`, `grok-4`                                      |
| Anthropic | `claude-sonnet-4-6`   | `claude-sonnet-4-6`, `claude-opus-4-6`, `claude-haiku-4-5`             |

Anthropic requests omit `temperature`, because current Claude models reject non-default sampling parameters.

Optional model overrides:

- `PROMPT_EVALS_GENERATE_MODEL`
- `PROMPT_EVALS_SIMULATE_MODEL`
- `PROMPT_EVALS_JUDGE_MODELS` — comma-separated panel of 2–3 unique models
- `PROMPT_EVALS_EMBEDDING_MODEL` — if set, Layer 1 dedup uses embeddings and still falls back to trigram Jaccard + normalized edit similarity

Calls use `fetch` only. No provider SDKs.

## Golden-set format

```json
{
  "source": "packages/database/seed.ts",
  "replaceInstructions": "...",
  "prompts": [
    {
      "id": "seed-creature-ikea",
      "text": "The creature hidden in IKEA",
      "archetype": "creature"
    }
  ]
}
```

Accepted replacements:

- a production export of `{ "prompts": [ { "id": 1, "text": "..." } ] }`
- `{ "questions": [ { "text": "..." } ] }`
- a JSON array of strings

SQL:

```sql
SELECT id, text FROM questions ORDER BY id;
```

Each prompt should stay a single beat, roughly 3–20 words, in the same voice as the seed list.

## Pipeline

1. **Generator** writes N candidates across structural archetypes, using golden prompts as style references and cliché negatives.
2. **Layer 1** runs before any judge: length/single-beat bounds, dedup against the golden set and the batch, and a Replicate-oriented safety gate. Every candidate gets structured diagnostics.
3. **Layer 2** simulates 3–4 player image prompts, then runs a Swiss pairwise tournament against other candidates and golden anchors. A 2–3 model panel judges visual distinction and laugh factor with binary left/right/tie votes. Each pair is judged in both orders. Rankings use Elo, with Bradley-Terry as a cross-check.
4. **Layer 3** writes the top K to the review queue. `calibrate` scores the same panel against `data/calibration-labels.json` (`keep` / `cut`) and reports agreement, per-model agreement, false positives, and false negatives.

## Calibration workflow

1. Run `pnpm --filter prompt-evals cli --mock` and read `out/review-queue.md`.
2. Mark prompts keep or cut. Put those labels in `data/calibration-labels.json`.
3. Run `pnpm --filter prompt-evals cli calibrate --mock` (or live).
4. Inspect agreement rate and the false-positive / false-negative lists. Tighten gates or judge instructions, then repeat.

## Tests

```bash
pnpm --filter prompt-evals test
```
