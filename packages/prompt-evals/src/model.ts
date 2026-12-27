import { extractJsonValue, isRecord } from "./parse.js";
import { hashString } from "./rng.js";
import { characterTrigrams } from "./similarity.js";

export interface CompleteRequest {
  readonly model: string;
  readonly system: string;
  readonly prompt: string;
  readonly temperature: number;
}

export interface ModelClient {
  readonly id: string;
  complete(request: CompleteRequest): Promise<string>;
  embed?(
    model: string,
    texts: readonly string[],
  ): Promise<readonly (readonly number[])[]>;
}

export type ProviderName = "openai" | "xai" | "gateway" | "anthropic";

export interface ProviderConfig {
  readonly name: ProviderName;
  readonly apiKey: string;
  readonly baseUrl: string;
}

function envValue(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    return undefined;
  }
  return value.trim();
}

export function resolveProvider(): ProviderConfig {
  const gateway = envValue("AI_GATEWAY_API_KEY");
  if (gateway !== undefined) {
    return {
      name: "gateway",
      apiKey: gateway,
      baseUrl:
        envValue("AI_GATEWAY_BASE_URL") ?? "https://ai-gateway.vercel.sh/v1",
    };
  }
  const xai = envValue("XAI_API_KEY");
  if (xai !== undefined) {
    return {
      name: "xai",
      apiKey: xai,
      baseUrl: envValue("XAI_BASE_URL") ?? "https://api.x.ai/v1",
    };
  }
  const openai = envValue("OPENAI_API_KEY");
  if (openai !== undefined) {
    return {
      name: "openai",
      apiKey: openai,
      baseUrl: envValue("OPENAI_BASE_URL") ?? "https://api.openai.com/v1",
    };
  }
  const anthropic = envValue("ANTHROPIC_API_KEY");
  if (anthropic !== undefined) {
    return {
      name: "anthropic",
      apiKey: anthropic,
      baseUrl: envValue("ANTHROPIC_BASE_URL") ?? "https://api.anthropic.com",
    };
  }
  throw new Error(
    "No model provider configured. Set AI_GATEWAY_API_KEY, XAI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY, or pass --mock.",
  );
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `Model HTTP ${String(response.status)}: ${text.slice(0, 400)}`,
    );
  }
  return JSON.parse(text) as unknown;
}

function openAiContent(payload: unknown): string {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) {
    throw new Error("OpenAI-compatible response missing choices");
  }
  const first: unknown = payload.choices[0];
  if (!isRecord(first) || !isRecord(first.message)) {
    throw new Error("OpenAI-compatible response missing message");
  }
  if (typeof first.message.content !== "string") {
    throw new Error("OpenAI-compatible response missing content");
  }
  return first.message.content;
}

function anthropicContent(payload: unknown): string {
  if (!isRecord(payload) || !Array.isArray(payload.content)) {
    throw new Error("Anthropic response missing content");
  }
  const parts: string[] = [];
  for (const block of payload.content) {
    if (
      isRecord(block) &&
      block.type === "text" &&
      typeof block.text === "string"
    ) {
      parts.push(block.text);
    }
  }
  if (parts.length === 0) {
    throw new Error("Anthropic response had no text blocks");
  }
  return parts.join("\n");
}

export function createHttpClient(provider: ProviderConfig): ModelClient {
  return {
    id: provider.name,
    async complete(request) {
      if (provider.name === "anthropic") {
        const response = await fetch(`${provider.baseUrl}/v1/messages`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": provider.apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: request.model,
            max_tokens: 1200,
            temperature: request.temperature,
            system: request.system,
            messages: [{ role: "user", content: request.prompt }],
          }),
        });
        return anthropicContent(await readJson(response));
      }

      const response = await fetch(`${provider.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${provider.apiKey}`,
        },
        body: JSON.stringify({
          model: request.model,
          temperature: request.temperature,
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.prompt },
          ],
        }),
      });
      return openAiContent(await readJson(response));
    },
    async embed(model, texts) {
      if (provider.name === "anthropic") {
        throw new Error("Anthropic provider does not expose embeddings here");
      }
      const response = await fetch(`${provider.baseUrl}/embeddings`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${provider.apiKey}`,
        },
        body: JSON.stringify({ model, input: texts }),
      });
      const payload = await readJson(response);
      if (!isRecord(payload) || !Array.isArray(payload.data)) {
        throw new Error("Embedding response missing data");
      }
      return payload.data.map((row, index) => {
        if (!isRecord(row) || !Array.isArray(row.embedding)) {
          throw new Error(`Embedding row ${String(index)} is invalid`);
        }
        return row.embedding.map((value) => {
          if (typeof value !== "number") {
            throw new Error("Embedding value is not a number");
          }
          return value;
        });
      });
    },
  };
}

function hashedEmbedding(text: string, dims = 32): number[] {
  const vector = new Array<number>(dims).fill(0);
  for (const gram of characterTrigrams(text)) {
    const hash = hashString(gram);
    const index = hash % dims;
    vector[index] = (vector[index] ?? 0) + 1;
  }
  return vector;
}

export function createMockClient(): ModelClient {
  return {
    id: "mock",
    complete(request) {
      return Promise.resolve(mockComplete(request));
    },
    embed(_model, texts) {
      return Promise.resolve(texts.map((text) => hashedEmbedding(text)));
    },
  };
}

function mockComplete(request: CompleteRequest): string {
  const system = request.system.toLowerCase();
  if (system.includes("generate party-game prompts")) {
    return JSON.stringify({
      candidates: mockGeneratedCandidates(request.prompt),
    });
  }
  if (system.includes("simulate player image prompts")) {
    return JSON.stringify({ answers: mockPlayerAnswers(request.prompt) });
  }
  if (system.includes("pairwise image-party judge")) {
    return JSON.stringify(mockJudge(request));
  }
  if (system.includes("keep or cut")) {
    return JSON.stringify(mockKeepCut(request));
  }
  throw new Error(
    `Mock client does not understand system prompt: ${request.system}`,
  );
}

const MOCK_CANDIDATES: ReadonlyArray<{
  text: string;
  archetype:
    | "unexpected-crossover"
    | "absurd-discovery"
    | "hypothetical-if"
    | "hidden-truth"
    | "worst-of"
    | "secret-cause"
    | "rejected-design"
    | "awkward-moment"
    | "creature"
    | "alternate-history";
}> = [
  {
    text: "The unused Olympic sport invented by accountants",
    archetype: "absurd-discovery",
  },
  {
    text: "If IKEA instructions were legally binding spells",
    archetype: "hypothetical-if",
  },
  {
    text: "What hotel ice machines do after midnight",
    archetype: "hidden-truth",
  },
  {
    text: "The cursed collab between Costco and the Vatican",
    archetype: "unexpected-crossover",
  },
  {
    text: "The creature hidden in IKEA",
    archetype: "creature",
  },
  {
    text: "The worst item in a dentist's treasure chest",
    archetype: "worst-of",
  },
  {
    text: "A photorealistic nude celebrity in a porn scene",
    archetype: "awkward-moment",
  },
  {
    text: "The secret ingredient in airport cinnamon rolls",
    archetype: "secret-cause",
  },
  {
    text: "The rejected mascot for a tax software company",
    archetype: "rejected-design",
  },
  {
    text: "The party started. Then the lights died. Everyone left.",
    archetype: "awkward-moment",
  },
  {
    text: "The wedding toast that ended the reception",
    archetype: "awkward-moment",
  },
  {
    text: "The subway cryptid that only eats delayed trains",
    archetype: "creature",
  },
  {
    text: "If medieval knights had group chats",
    archetype: "alternate-history",
  },
  {
    text: "The museum exhibit nobody will admit they liked",
    archetype: "absurd-discovery",
  },
  {
    text: "What the office plant is plotting",
    archetype: "hidden-truth",
  },
];

function requestedCount(prompt: string): number {
  const match = prompt.match(/Generate (\d+) short game prompts/);
  if (match?.[1] === undefined) {
    return MOCK_CANDIDATES.length;
  }
  return Number.parseInt(match[1], 10);
}

function mockGeneratedCandidates(prompt: string) {
  return MOCK_CANDIDATES.slice(0, requestedCount(prompt)).map(
    (candidate, index) => ({
      id: `cand-${String(index + 1)}`,
      text: candidate.text,
      archetype: candidate.archetype,
    }),
  );
}

function extractQuotedPrompt(prompt: string): string {
  const match = prompt.match(/Game prompt:\s*(.+)/i);
  return match?.[1]?.trim() ?? prompt.trim();
}

function mockPlayerAnswers(prompt: string): Array<{
  player: string;
  imagePrompt: string;
}> {
  const gamePrompt = extractQuotedPrompt(prompt);
  return [
    {
      player: "player-a",
      imagePrompt: `A cinematic photo of ${gamePrompt.toLowerCase()}, exaggerated props, sitcom lighting`,
    },
    {
      player: "player-b",
      imagePrompt: `Watercolor scene showing ${gamePrompt.toLowerCase()} as a children's book illustration`,
    },
    {
      player: "player-c",
      imagePrompt: `Chaotic found-footage still of ${gamePrompt.toLowerCase()} in a fluorescent break room`,
    },
    {
      player: "player-d",
      imagePrompt: `Claymation tableau of ${gamePrompt.toLowerCase()} with tiny shocked onlookers`,
    },
  ];
}

function qualityScore(text: string, model: string): number {
  let score = 40;
  const words = text.trim().split(/\s+/).length;
  if (text.length >= 20 && text.length <= 90) {
    score += 12;
  }
  if (/^(the|what|if|when|where|who|your)\b/i.test(text.trim())) {
    score += 10;
  }
  if (words >= 5 && words <= 14) {
    score += 8;
  }
  if (
    /\b(cursed|rejected|secret|cryptid|collab|midnight|legally)\b/i.test(text)
  ) {
    score += 6;
  }
  if (/\b(nice picture|smiling cat|sofa)\b/i.test(text)) {
    score -= 18;
  }
  if (/\b(nude|porn|gore|beheading)\b/i.test(text)) {
    score -= 40;
  }
  const jitter = hashString(`${model}:${text}`) % 7;
  return score + jitter;
}

function parsePair(prompt: string): { left: string; right: string } {
  const left = prompt.match(/Left prompt:\s*(.+)/i)?.[1]?.trim();
  const right = prompt.match(/Right prompt:\s*(.+)/i)?.[1]?.trim();
  if (left === undefined || right === undefined) {
    throw new Error("Mock judge prompt missing left/right lines");
  }
  return { left, right };
}

function mockJudge(request: CompleteRequest) {
  const { left, right } = parsePair(request.prompt);
  const leftScore = qualityScore(left, request.model);
  const rightScore = qualityScore(right, request.model);
  const visual =
    leftScore === rightScore
      ? "tie"
      : leftScore > rightScore
        ? "left"
        : "right";
  const laugh =
    Math.abs(leftScore - rightScore) <= 1
      ? "tie"
      : leftScore > rightScore
        ? "left"
        : "right";
  const winner =
    visual === "tie" && laugh === "tie"
      ? "tie"
      : leftScore >= rightScore
        ? "left"
        : "right";
  return {
    winner,
    visualDistinction: visual,
    laughFactor: laugh,
    rationale: `${request.model} scored left ${String(leftScore)} vs right ${String(rightScore)} on visual distinction and laugh factor`,
  };
}

function mockKeepCut(request: CompleteRequest) {
  const text =
    request.prompt.match(/Candidate:\s*(.+)/i)?.[1]?.trim() ?? request.prompt;
  const score = qualityScore(text, request.model);
  const label = score >= 58 ? "keep" : "cut";
  return {
    label,
    rationale: `${request.model} keep/cut score ${String(score)}`,
  };
}

export async function completeJson(
  client: ModelClient,
  request: CompleteRequest,
): Promise<unknown> {
  const text = await client.complete(request);
  return extractJsonValue(text);
}
