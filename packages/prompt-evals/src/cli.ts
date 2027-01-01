import { resolve } from "node:path";

import {
  defaultGoldenPath,
  defaultOutDir,
  readGoldenSet,
  writeText,
} from "./io.js";
import {
  createHttpClient,
  createMockClient,
  resolveOpenAiKey,
} from "./model.js";
import { runPipeline } from "./pipeline.js";
import { renderReviewMarkdown } from "./review.js";
import type { PipelineConfig } from "./types.js";

interface CliArgs {
  readonly mock: boolean;
}

function parseCliArgs(argv: readonly string[]): CliArgs {
  const tokens = argv.filter((token) => token !== "--");
  const commandToken = tokens[0];
  if (
    commandToken !== undefined &&
    !commandToken.startsWith("-") &&
    commandToken !== "run"
  ) {
    throw new Error(`Unknown command: ${commandToken}`);
  }
  const flags =
    commandToken !== undefined && !commandToken.startsWith("-")
      ? tokens.slice(1)
      : tokens;

  return {
    mock: flags.includes("--mock"),
  };
}

function toConfig(args: CliArgs): PipelineConfig {
  return {
    mock: args.mock,
    candidateCount: 12,
    generateModel: args.mock ? "mock-generate" : "gpt-4.1-mini",
  };
}

async function main(argv: readonly string[]): Promise<void> {
  const args = parseCliArgs(argv);
  const config = toConfig(args);
  const client = args.mock
    ? createMockClient()
    : createHttpClient(resolveOpenAiKey());
  const golden = await readGoldenSet(defaultGoldenPath());
  const result = await runPipeline(client, config, golden);
  const queuePath = resolve(defaultOutDir(), "review-queue.md");
  await writeText(queuePath, renderReviewMarkdown(result.reviewQueue));
  process.stdout.write(
    `Review queue: ${String(result.reviewQueue.items.length)} prompts in ${queuePath}\n`,
  );
}

const invokedDirectly = process.argv[1]?.includes("cli.");
if (invokedDirectly) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
