import { evaluateBatch } from "./gates.js";
import { generateCandidates } from "./llm.js";
import type { ModelClient } from "./model.js";
import type {
  Candidate,
  GateReport,
  GoldenSet,
  PipelineConfig,
  ReviewItem,
  ReviewQueue,
} from "./types.js";

export interface PipelineResult {
  readonly candidates: readonly Candidate[];
  readonly gateReports: readonly GateReport[];
  readonly reviewQueue: ReviewQueue;
}

export async function runPipeline(
  client: ModelClient,
  config: PipelineConfig,
  golden: GoldenSet,
): Promise<PipelineResult> {
  const candidates = await generateCandidates(client, {
    model: config.generateModel,
    count: config.candidateCount,
    golden: golden.prompts,
  });
  const gateReports = evaluateBatch(candidates, golden.prompts);
  const items: ReviewItem[] = [];

  for (const candidate of candidates) {
    const gateReport = gateReports.find(
      (report) => report.candidateId === candidate.id,
    );
    if (!gateReport?.passed) {
      continue;
    }
    items.push({ candidate, gateReport });
  }

  return {
    candidates,
    gateReports,
    reviewQueue: {
      generatedAt: new Date().toISOString(),
      mock: config.mock,
      generatedCount: candidates.length,
      passedCount: items.length,
      items,
    },
  };
}
