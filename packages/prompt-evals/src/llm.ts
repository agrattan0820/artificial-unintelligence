import { completeJson, type ModelClient } from "./model.js";
import { isRecord, parseArchetype, parseNonEmptyString } from "./parse.js";
import type { Candidate, GoldenPrompt } from "./types.js";
import { ARCHETYPES } from "./types.js";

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
