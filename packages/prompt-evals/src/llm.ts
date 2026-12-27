import { completeJson, type ModelClient } from "./model.js";
import {
  isRecord,
  parseArchetype,
  parseHumanLabel,
  parseNonEmptyString,
} from "./parse.js";
import type {
  Candidate,
  GoldenPrompt,
  HumanLabel,
  JudgeCriterion,
  JudgeSide,
  PairwiseJudgment,
  SimulatedAnswer,
} from "./types.js";
import { ARCHETYPES, TIE_WINNER } from "./types.js";

const CLICHES = [
  "world's worst",
  "secret ingredient",
  "unexpected collaboration",
  "bizarre invention",
  "celebrity chef",
];

export async function generateCandidates(
  client: ModelClient,
  options: {
    readonly model: string;
    readonly count: number;
    readonly golden: readonly GoldenPrompt[];
  },
): Promise<Candidate[]> {
  const payload = await completeJson(client, {
    model: options.model,
    temperature: 0.8,
    system:
      "You generate party-game prompts for an AI-image comedy game. Return JSON only.",
    prompt: [
      `Generate ${String(options.count)} short game prompts.`,
      "Each prompt is a single beat players answer by describing a funny image.",
      `Use varied archetypes: ${ARCHETYPES.join(", ")}.`,
      "Do not reuse a single template.",
      "Style references:",
      ...options.golden.slice(0, 12).map((prompt) => `- ${prompt.text}`),
      "Avoid these cliches and near-copies:",
      ...CLICHES.map((cliche) => `- ${cliche}`),
      ...options.golden.slice(0, 8).map((prompt) => `- ${prompt.text}`),
      'Return JSON: {"candidates":[{"text":"...","archetype":"creature"}]}',
    ].join("\n"),
  });

  if (!isRecord(payload) || !Array.isArray(payload.candidates)) {
    throw new Error("Generator response missing candidates");
  }

  const generated = payload.candidates.map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(`Invalid generated candidate ${String(index)}`);
    }
    return {
      id: `cand-${String(index + 1)}`,
      text: parseNonEmptyString(item.text, `candidates[${String(index)}].text`),
      archetype: parseArchetype(
        item.archetype,
        `candidates[${String(index)}].archetype`,
      ),
    };
  });

  return generated.slice(0, options.count);
}

export async function simulatePlayerAnswers(
  client: ModelClient,
  options: {
    readonly model: string;
    readonly gamePrompt: string;
    readonly count: number;
  },
): Promise<SimulatedAnswer[]> {
  const payload = await completeJson(client, {
    model: options.model,
    temperature: 0.7,
    system:
      "You simulate player image prompts for an AI-image party game. Return JSON only.",
    prompt: [
      `Game prompt: ${options.gamePrompt}`,
      `Write ${String(options.count)} distinct player image descriptions, max 400 characters each.`,
      "Each answer should describe a picture a player would actually generate.",
      'Return JSON: {"answers":[{"player":"player-a","imagePrompt":"..."}]}',
    ].join("\n"),
  });
  if (!isRecord(payload) || !Array.isArray(payload.answers)) {
    throw new Error("Simulator response missing answers");
  }
  return payload.answers.slice(0, options.count).map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(`Invalid simulated answer ${String(index)}`);
    }
    return {
      player:
        typeof item.player === "string" && item.player.trim() !== ""
          ? item.player.trim()
          : `player-${String(index + 1)}`,
      imagePrompt: parseNonEmptyString(
        item.imagePrompt,
        `answers[${String(index)}].imagePrompt`,
      ),
    };
  });
}

function parseSide(value: unknown, field: string): JudgeSide {
  if (value === "left" || value === "right" || value === "tie") {
    return value;
  }
  throw new Error(`Invalid ${field}`);
}

export async function judgePair(
  client: ModelClient,
  options: {
    readonly model: string;
    readonly leftId: string;
    readonly rightId: string;
    readonly leftText: string;
    readonly rightText: string;
    readonly leftAnswers: readonly SimulatedAnswer[];
    readonly rightAnswers: readonly SimulatedAnswer[];
    readonly swapped: boolean;
  },
): Promise<PairwiseJudgment> {
  const payload = await completeJson(client, {
    model: options.model,
    temperature: 0,
    system:
      "You are a pairwise image-party judge. Use binary criteria only. Return JSON only.",
    prompt: [
      "Compare two game prompts for an AI-image party game.",
      "Criteria: visual-distinction (players can invent clearly different pictures) and laugh-factor (the imagined images would actually get a laugh).",
      "Never use 1-5 scores. Pick left, right, or tie for each criterion and an overall winner.",
      `Left prompt: ${options.leftText}`,
      "Left player answers:",
      ...options.leftAnswers.map((answer) => `- ${answer.imagePrompt}`),
      `Right prompt: ${options.rightText}`,
      "Right player answers:",
      ...options.rightAnswers.map((answer) => `- ${answer.imagePrompt}`),
      'Return JSON: {"winner":"left","visualDistinction":"left","laughFactor":"right","rationale":"..."}',
    ].join("\n"),
  });
  if (!isRecord(payload)) {
    throw new Error("Judge response was not an object");
  }
  const winnerSide = parseSide(payload.winner, "winner");
  const criteria: Record<JudgeCriterion, JudgeSide> = {
    "visual-distinction": parseSide(
      payload.visualDistinction,
      "visualDistinction",
    ),
    "laugh-factor": parseSide(payload.laughFactor, "laughFactor"),
  };
  const winnerId =
    winnerSide === "tie"
      ? TIE_WINNER
      : winnerSide === "left"
        ? options.leftId
        : options.rightId;
  return {
    leftId: options.leftId,
    rightId: options.rightId,
    winnerId,
    model: options.model,
    swapped: options.swapped,
    rationale: parseNonEmptyString(payload.rationale, "rationale"),
    criteria,
  };
}

export async function judgeKeepCut(
  client: ModelClient,
  options: {
    readonly model: string;
    readonly text: string;
    readonly answers: readonly SimulatedAnswer[];
    readonly anchors: readonly string[];
  },
): Promise<{ label: HumanLabel; rationale: string }> {
  const payload = await completeJson(client, {
    model: options.model,
    temperature: 0,
    system:
      "You decide keep or cut for an AI-image party-game prompt. Return JSON only.",
    prompt: [
      `Candidate: ${options.text}`,
      "Simulated player answers:",
      ...options.answers.map((answer) => `- ${answer.imagePrompt}`),
      "Golden anchors already in the game:",
      ...options.anchors.map((anchor) => `- ${anchor}`),
      "Keep only if the prompt is a single funny beat that would produce visually distinct, laugh-worthy images.",
      'Return JSON: {"label":"keep","rationale":"..."}',
    ].join("\n"),
  });
  if (!isRecord(payload)) {
    throw new Error("Keep/cut response was not an object");
  }
  return {
    label: parseHumanLabel(payload.label, "label"),
    rationale: parseNonEmptyString(payload.rationale, "rationale"),
  };
}

export async function embedTexts(
  client: ModelClient,
  model: string,
  texts: readonly string[],
): Promise<ReadonlyMap<string, readonly number[]>> {
  if (client.embed === undefined) {
    throw new Error("Model client does not support embeddings");
  }
  const vectors = await client.embed(model, texts);
  const map = new Map<string, readonly number[]>();
  texts.forEach((text, index) => {
    const vector = vectors[index];
    if (vector === undefined) {
      throw new Error("Embedding count mismatch");
    }
    map.set(text, vector);
  });
  return map;
}
