# prompt-evals

Offline prototype: generate candidate game prompts, apply Layer 1 gates, and write a markdown review queue for a human to keep or cut.

```bash
# No API keys
pnpm --filter prompt-evals cli --mock

# Live generation
pnpm --filter prompt-evals cli run
```

`--mock` runs the same generate → Layer 1 → review-queue path with a deterministic stub. Live runs use `OPENAI_API_KEY`. The queue is written to `packages/prompt-evals/out/review-queue.md`.
