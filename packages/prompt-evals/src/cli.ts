import { resolve } from "node:path";

import {
  defaultGoldenPath,
  defaultLabelsPath,
  defaultOutDir,
  readCalibrationLabels,
  readCandidates,
  readGoldenSet,
  writeJson,
  writeText,
} from "./io.js";
import {
  createHttpClient,
  createMockClient,
  resolveProvider,
  type ProviderName,
} from "./model.js";
import { generateOnly, runCalibration, runPipeline } from "./pipeline.js";
import { renderCalibrationMarkdown, renderReviewMarkdown } from "./review.js";
import type { PipelineConfig } from "./types.js";

interface CliArgs {
  readonly command: "run" | "generate" | "eval" | "calibrate" | "help";
  readonly mock: boolean;
  readonly candidateCount: number;
  readonly topK: number;
  readonly swissRounds: number;
  readonly seed: number;
  readonly outDir: string;
  readonly goldenPath: string;
  readonly labelsPath: string;
  readonly candidatesPath: string | undefined;
}

function readFlag(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index === -1) {
    return undefined;
  }
  return argv[index + 1];
}

function hasFlag(argv: readonly string[], name: string): boolean {
  return argv.includes(name);
}

function userPath(path: string): string {
  if (path.startsWith("/")) {
    return path;
  }
  return resolve(process.env.INIT_CWD ?? process.cwd(), path);
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Expected a positive integer, got ${value}`);
  }
  return parsed;
}

export function parseCliArgs(argv: readonly string[]): CliArgs {
  const tokens = argv.filter((token) => token !== "--");
  const commandToken = tokens[0];
  const command =
    commandToken === undefined || commandToken.startsWith("-")
      ? "run"
      : commandToken === "run" ||
          commandToken === "generate" ||
          commandToken === "eval" ||
          commandToken === "calibrate" ||
          commandToken === "help"
        ? commandToken
        : "help";
  const flags =
    commandToken !== undefined && !commandToken.startsWith("-")
      ? tokens.slice(1)
      : tokens;
  const candidatesFlag = readFlag(flags, "--candidates");

  return {
    command:
      hasFlag(flags, "--help") || hasFlag(flags, "-h") ? "help" : command,
    mock: hasFlag(flags, "--mock"),
    candidateCount: parsePositiveInt(readFlag(flags, "--n"), 12),
    topK: parsePositiveInt(readFlag(flags, "--k"), 5),
    swissRounds: parsePositiveInt(readFlag(flags, "--rounds"), 3),
    seed: parsePositiveInt(readFlag(flags, "--seed"), 7),
    outDir: userPath(readFlag(flags, "--out") ?? defaultOutDir()),
    goldenPath: userPath(readFlag(flags, "--golden") ?? defaultGoldenPath()),
    labelsPath: userPath(readFlag(flags, "--labels") ?? defaultLabelsPath()),
    candidatesPath:
      candidatesFlag === undefined ? undefined : userPath(candidatesFlag),
  };
}

function uniqueModels(models: readonly string[]): string[] {
  return [...new Set(models)];
}

function providerDefaults(provider: ProviderName): {
  generateModel: string;
  simulateModel: string;
  judgeModels: string[];
} {
  switch (provider) {
    case "openai":
      return {
        generateModel: "gpt-4.1-mini",
        simulateModel: "gpt-4.1-mini",
        judgeModels: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o"],
      };
    case "gateway":
      return {
        generateModel: "openai/gpt-4.1-mini",
        simulateModel: "openai/gpt-4.1-mini",
        judgeModels: [
          "openai/gpt-4.1-mini",
          "openai/gpt-4.1",
          "anthropic/claude-sonnet-4.6",
        ],
      };
    case "xai":
      return {
        generateModel: "grok-3-mini",
        simulateModel: "grok-3-mini",
        judgeModels: ["grok-3-mini", "grok-3", "grok-4"],
      };
    case "anthropic":
      return {
        generateModel: "claude-sonnet-4-6",
        simulateModel: "claude-sonnet-4-6",
        judgeModels: [
          "claude-sonnet-4-6",
          "claude-opus-4-6",
          "claude-haiku-4-5",
        ],
      };
  }
}

function defaultModels(
  mock: boolean,
  provider: ProviderName | undefined,
): {
  generateModel: string;
  simulateModel: string;
  judgeModels: string[];
} {
  if (mock) {
    return {
      generateModel: "mock-generate",
      simulateModel: "mock-simulate",
      judgeModels: ["mock-judge-a", "mock-judge-b", "mock-judge-c"],
    };
  }
  if (provider === undefined) {
    throw new Error("Live runs require a resolved model provider");
  }
  const defaults = providerDefaults(provider);
  const judges = process.env.PROMPT_EVALS_JUDGE_MODELS?.split(",")
    .map((model) => model.trim())
    .filter((model) => model !== "");
  return {
    generateModel:
      process.env.PROMPT_EVALS_GENERATE_MODEL ?? defaults.generateModel,
    simulateModel:
      process.env.PROMPT_EVALS_SIMULATE_MODEL ?? defaults.simulateModel,
    judgeModels: uniqueModels(
      judges !== undefined && judges.length > 0 ? judges : defaults.judgeModels,
    ),
  };
}

function toConfig(
  args: CliArgs,
  provider: ProviderName | undefined,
): PipelineConfig {
  const models = defaultModels(args.mock, provider);
  const embeddingModel = process.env.PROMPT_EVALS_EMBEDDING_MODEL;
  return {
    mock: args.mock,
    candidateCount: args.candidateCount,
    topK: args.topK,
    swissRounds: args.swissRounds,
    playerAnswerCount: 4,
    seed: args.seed,
    generateModel: models.generateModel,
    simulateModel: models.simulateModel,
    judgeModels: models.judgeModels,
    embeddingModel:
      embeddingModel === undefined || embeddingModel.trim() === ""
        ? args.mock
          ? "mock-embed"
          : undefined
        : embeddingModel.trim(),
    goldenPath: args.goldenPath,
    labelsPath: args.labelsPath,
    outDir: args.outDir,
  };
}

function helpText(): string {
  return `prompt-evals — offline prompt generation and 3-layer evals

Commands:
  run         Generate, gate, judge, and write a review queue (default)
  generate    Write candidate prompts only
  eval        Evaluate an existing candidates JSON file
  calibrate   Compare the panel against human keep/cut labels
  help        Show this message

Flags:
  --mock                 Deterministic offline mode, no API keys
  --n <count>            Candidate count (default 12)
  --k <count>            Review-queue size (default 5)
  --rounds <count>       Swiss rounds (default 3)
  --seed <n>             Pairing/order seed (default 7)
  --out <dir>            Output directory
  --golden <file>        Golden-set JSON
  --labels <file>        Calibration labels JSON
  --candidates <file>    Candidate JSON for eval
`;
}

async function main(argv: readonly string[]): Promise<void> {
  const args = parseCliArgs(argv);
  if (args.command === "help") {
    process.stdout.write(helpText());
    return;
  }

  const provider = args.mock ? undefined : resolveProvider();
  const config = toConfig(args, provider?.name);
  const client =
    provider === undefined ? createMockClient() : createHttpClient(provider);
  const golden = await readGoldenSet(config.goldenPath);

  if (args.command === "calibrate") {
    const labels = await readCalibrationLabels(config.labelsPath);
    const report = await runCalibration(client, config, golden, labels);
    await writeJson(resolve(config.outDir, "calibration-report.json"), report);
    await writeText(
      resolve(config.outDir, "calibration-report.md"),
      renderCalibrationMarkdown(report),
    );
    process.stdout.write(
      `Calibration agreement ${(report.agreementRate * 100).toFixed(1)}% (${String(report.agreed)}/${String(report.compared)})\n`,
    );
    return;
  }

  if (args.command === "generate") {
    const candidates = await generateOnly(client, config, golden);
    await writeJson(resolve(config.outDir, "candidates.json"), { candidates });
    process.stdout.write(
      `Wrote ${String(candidates.length)} candidates to ${config.outDir}\n`,
    );
    return;
  }

  const existing =
    args.command === "eval"
      ? await readCandidates(
          resolve(
            args.candidatesPath ?? resolve(config.outDir, "candidates.json"),
          ),
        )
      : undefined;

  const result = await runPipeline(client, config, golden, existing);
  await writeJson(resolve(config.outDir, "candidates.json"), {
    candidates: result.candidates,
  });
  await writeJson(resolve(config.outDir, "layer1.json"), {
    reports: result.gateReports,
  });
  await writeJson(resolve(config.outDir, "tournament.json"), {
    matches: result.matches,
    ratings: result.reviewQueue.ratings,
    bradleyTerry: result.bradleyTerry,
    panel: result.reviewQueue.panel,
  });

  await writeJson(
    resolve(config.outDir, "review-queue.json"),
    result.reviewQueue,
  );
  await writeText(
    resolve(config.outDir, "review-queue.md"),
    renderReviewMarkdown(result.reviewQueue),
  );
  process.stdout.write(
    `Review queue: ${String(result.reviewQueue.items.length)} prompts in ${config.outDir}\n`,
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
