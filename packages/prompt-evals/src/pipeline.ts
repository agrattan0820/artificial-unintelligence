import {
  buildCalibrationReport,
  type CalibrationPrediction,
} from "./calibration.js";
import { evaluateBatch, evaluateCandidate } from "./gates.js";
import {
  embedTexts,
  generateCandidates,
  judgeKeepCut,
  judgePair,
  simulatePlayerAnswers,
} from "./llm.js";
import type { ModelClient } from "./model.js";
import {
  applyBye,
  applyMatch,
  bradleyTerryScores,
  initialRatings,
  majorityWinner,
  pairKey,
  pairSwiss,
  panelStats,
  rankRatings,
  resolvePositionSwap,
  shouldSwapOrder,
  unpairedId,
} from "./tournament.js";
import type {
  CalibrationLabelFile,
  CalibrationReport,
  Candidate,
  GateReport,
  GoldenPrompt,
  GoldenSet,
  PairwiseJudgment,
  PipelineConfig,
  RankedCandidate,
  ResolvedMatch,
  ReviewQueue,
  SimulatedAnswer,
} from "./types.js";

export interface PipelineResult {
  readonly candidates: readonly Candidate[];
  readonly gateReports: readonly GateReport[];
  readonly reviewQueue: ReviewQueue;
  readonly matches: readonly ResolvedMatch[];
  readonly bradleyTerry: Readonly<Record<string, number>>;
}

function ratingsMap(
  ratings: ReturnType<typeof initialRatings>,
): Map<string, number> {
  const elo = new Map<string, number>();
  for (const [id, rating] of ratings) {
    elo.set(id, rating.elo);
  }
  return elo;
}

async function maybeEmbeddings(
  client: ModelClient,
  config: PipelineConfig,
  texts: readonly string[],
): Promise<ReadonlyMap<string, readonly number[]> | undefined> {
  if (config.embeddingModel === undefined || client.embed === undefined) {
    return undefined;
  }
  return embedTexts(client, config.embeddingModel, texts);
}

async function simulateAll(
  client: ModelClient,
  config: PipelineConfig,
  prompts: readonly { id: string; text: string }[],
): Promise<Map<string, SimulatedAnswer[]>> {
  const answers = new Map<string, SimulatedAnswer[]>();
  for (const prompt of prompts) {
    answers.set(
      prompt.id,
      await simulatePlayerAnswers(client, {
        model: config.simulateModel,
        gamePrompt: prompt.text,
        count: config.playerAnswerCount,
      }),
    );
  }
  return answers;
}

function flipSide(side: PairwiseJudgment["criteria"]["laugh-factor"]) {
  if (side === "left") {
    return "right";
  }
  if (side === "right") {
    return "left";
  }
  return "tie";
}

function canonicalizeJudgment(
  judgment: PairwiseJudgment,
  leftId: string,
  rightId: string,
): PairwiseJudgment {
  const reversed = judgment.leftId === rightId && judgment.rightId === leftId;
  return {
    ...judgment,
    leftId,
    rightId,
    criteria: reversed
      ? {
          "visual-distinction": flipSide(
            judgment.criteria["visual-distinction"],
          ),
          "laugh-factor": flipSide(judgment.criteria["laugh-factor"]),
        }
      : judgment.criteria,
  };
}

async function judgeMatch(
  client: ModelClient,
  config: PipelineConfig,
  left: { id: string; text: string },
  right: { id: string; text: string },
  answers: ReadonlyMap<string, SimulatedAnswer[]>,
  round: number,
): Promise<ResolvedMatch> {
  const swapFirst = shouldSwapOrder(left.id, right.id, round, config.seed);
  const firstLeft = swapFirst ? right : left;
  const firstRight = swapFirst ? left : right;
  const judgments: PairwiseJudgment[] = [];
  let positionBias = false;

  for (const model of config.judgeModels) {
    const forward = await judgePair(client, {
      model,
      leftId: firstLeft.id,
      rightId: firstRight.id,
      leftText: firstLeft.text,
      rightText: firstRight.text,
      leftAnswers: answers.get(firstLeft.id) ?? [],
      rightAnswers: answers.get(firstRight.id) ?? [],
      swapped: swapFirst,
    });
    const reverse = await judgePair(client, {
      model,
      leftId: firstRight.id,
      rightId: firstLeft.id,
      leftText: firstRight.text,
      rightText: firstLeft.text,
      leftAnswers: answers.get(firstRight.id) ?? [],
      rightAnswers: answers.get(firstLeft.id) ?? [],
      swapped: !swapFirst,
    });
    const resolved = resolvePositionSwap(forward, reverse);
    if (resolved.positionBias) {
      positionBias = true;
    }
    judgments.push(
      canonicalizeJudgment(
        {
          ...forward,
          winnerId: resolved.winnerId,
          rationale: `${forward.rationale} | swapped: ${reverse.rationale}`,
        },
        left.id,
        right.id,
      ),
    );
  }

  return {
    leftId: left.id,
    rightId: right.id,
    winnerId: majorityWinner(judgments),
    positionBias,
    judgments,
  };
}

export async function runTournament(
  client: ModelClient,
  config: PipelineConfig,
  entrants: readonly { id: string; text: string }[],
  answers: ReadonlyMap<string, SimulatedAnswer[]>,
): Promise<{
  ratings: ReturnType<typeof initialRatings>;
  matches: ResolvedMatch[];
}> {
  const ids = entrants.map((entrant) => entrant.id);
  const byId = new Map(entrants.map((entrant) => [entrant.id, entrant]));
  const ratings = initialRatings(ids);
  const played = new Set<string>();
  const matches: ResolvedMatch[] = [];
  const rounds =
    config.swissRounds > 0
      ? config.swissRounds
      : Math.max(3, Math.ceil(Math.log2(Math.max(ids.length, 2))));

  for (let round = 1; round <= rounds; round += 1) {
    const pairs = pairSwiss(ids, ratingsMap(ratings), played);
    for (const [leftId, rightId] of pairs) {
      const left = byId.get(leftId);
      const right = byId.get(rightId);
      if (left === undefined || right === undefined) {
        throw new Error("Swiss pair referenced a missing entrant");
      }
      const match = await judgeMatch(
        client,
        config,
        left,
        right,
        answers,
        round,
      );
      matches.push(match);
      played.add(pairKey(leftId, rightId));
      applyMatch(ratings, leftId, rightId, match.winnerId);
    }
    const byeId = unpairedId(ids, pairs);
    if (byeId !== undefined) {
      applyBye(ratings, byeId);
    }
  }

  return { ratings, matches };
}

function pickAnchors(
  golden: readonly GoldenPrompt[],
  count: number,
): GoldenPrompt[] {
  return golden.slice(0, Math.min(count, golden.length));
}

export async function generateOnly(
  client: ModelClient,
  config: PipelineConfig,
  golden: GoldenSet,
): Promise<Candidate[]> {
  return generateCandidates(client, {
    model: config.generateModel,
    count: config.candidateCount,
    golden: golden.prompts,
  });
}

export async function runPipeline(
  client: ModelClient,
  config: PipelineConfig,
  golden: GoldenSet,
  existingCandidates?: readonly Candidate[],
): Promise<PipelineResult> {
  const candidates =
    existingCandidates === undefined
      ? await generateOnly(client, config, golden)
      : [...existingCandidates];

  const embeddingTexts = [
    ...golden.prompts.map((prompt) => prompt.text),
    ...candidates.map((candidate) => candidate.text),
  ];
  const embeddings = await maybeEmbeddings(client, config, embeddingTexts);
  const gateReports = evaluateBatch(candidates, golden.prompts, embeddings);
  const passed = candidates.filter((candidate) =>
    gateReports.some(
      (report) => report.candidateId === candidate.id && report.passed,
    ),
  );

  const anchors = pickAnchors(golden.prompts, 4).map((prompt) => ({
    id: `anchor-${prompt.id}`,
    text: prompt.text,
  }));
  const entrants = [
    ...passed.map((candidate) => ({ id: candidate.id, text: candidate.text })),
    ...anchors,
  ];
  const answers = await simulateAll(client, config, entrants);
  const { ratings, matches } = await runTournament(
    client,
    config,
    entrants,
    answers,
  );
  const ranked = rankRatings(ratings.values());
  const bt = bradleyTerryScores(
    entrants.map((entrant) => entrant.id),
    matches,
  );
  const bradleyTerry: Record<string, number> = {};
  for (const [id, score] of bt) {
    bradleyTerry[id] = score;
  }

  const items: RankedCandidate[] = [];
  for (const rating of ranked) {
    const candidate = passed.find((item) => item.id === rating.id);
    if (candidate === undefined) {
      continue;
    }
    const gateReport = gateReports.find(
      (report) => report.candidateId === candidate.id,
    );
    if (gateReport === undefined) {
      continue;
    }
    const rationales = matches
      .filter(
        (match) =>
          match.leftId === candidate.id || match.rightId === candidate.id,
      )
      .flatMap((match) =>
        match.judgments.map((judgment) => judgment.rationale),
      );
    items.push({
      candidate,
      elo: rating.elo,
      rank: items.length + 1,
      simulatedAnswers: answers.get(candidate.id) ?? [],
      gateReport,
      rationales,
    });
    if (items.length >= config.topK) {
      break;
    }
  }

  const reviewQueue: ReviewQueue = {
    generatedAt: new Date().toISOString(),
    mock: config.mock,
    topK: config.topK,
    panel: panelStats(matches),
    ratings: ranked,
    items,
  };

  return { candidates, gateReports, reviewQueue, matches, bradleyTerry };
}

export async function runCalibration(
  client: ModelClient,
  config: PipelineConfig,
  golden: GoldenSet,
  labels: CalibrationLabelFile,
): Promise<CalibrationReport> {
  const predictions: CalibrationPrediction[] = [];
  const anchors = pickAnchors(golden.prompts, 4).map((prompt) => prompt.text);

  for (const item of labels.items) {
    const candidate: Candidate = {
      id: item.id,
      text: item.text,
      archetype: "absurd-discovery",
    };
    const gateReport = evaluateCandidate(candidate, {
      goldenTexts: [],
      acceptedTexts: [],
    });
    const qualityGates = gateReport.findings.filter(
      (finding) => finding.gate !== "dedup",
    );
    if (!qualityGates.every((finding) => finding.passed)) {
      const failed = qualityGates
        .filter((finding) => !finding.passed)
        .map((finding) => finding.detail)
        .join("; ");
      const perModel: Record<string, "keep" | "cut"> = {};
      for (const model of config.judgeModels) {
        perModel[model] = "cut";
      }
      predictions.push({
        item,
        predicted: "cut",
        reason: `Failed deterministic gates: ${failed}`,
        perModel,
      });
      continue;
    }

    const answers = await simulatePlayerAnswers(client, {
      model: config.simulateModel,
      gamePrompt: item.text,
      count: config.playerAnswerCount,
    });
    const perModel: Record<string, "keep" | "cut"> = {};
    const votes: Array<"keep" | "cut"> = [];
    const rationales: string[] = [];
    for (const model of config.judgeModels) {
      const verdict = await judgeKeepCut(client, {
        model,
        text: item.text,
        answers,
        anchors,
      });
      votes.push(verdict.label);
      perModel[model] = verdict.label;
      rationales.push(`${model}: ${verdict.rationale}`);
    }
    const keepVotes = votes.filter((label) => label === "keep").length;
    const predicted = keepVotes > votes.length / 2 ? "keep" : "cut";
    predictions.push({
      item,
      predicted,
      reason: rationales.join(" | "),
      perModel,
    });
  }

  return buildCalibrationReport(predictions);
}
