import { extractJsonValue, isRecord } from "./parse.js";

export interface CompleteRequest {
  readonly model: string;
  readonly system: string;
  readonly prompt: string;
  readonly temperature: number;
}

export interface ModelClient {
  complete(request: CompleteRequest): Promise<string>;
}

export function resolveOpenAiKey(): string {
  const value = process.env.OPENAI_API_KEY;
  if (value === undefined || value.trim() === "") {
    throw new Error("Set OPENAI_API_KEY, or pass --mock.");
  }
  return value.trim();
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
    throw new Error("OpenAI response missing choices");
  }
  const first: unknown = payload.choices[0];
  if (!isRecord(first) || !isRecord(first.message)) {
    throw new Error("OpenAI response missing message");
  }
  if (typeof first.message.content !== "string") {
    throw new Error("OpenAI response missing content");
  }
  return first.message.content;
}

export function createHttpClient(apiKey: string): ModelClient {
  return {
    async complete(request) {
      const response = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: request.model,
            temperature: request.temperature,
            messages: [
              { role: "system", content: request.system },
              { role: "user", content: request.prompt },
            ],
          }),
        },
      );
      return openAiContent(await readJson(response));
    },
  };
}

export function createMockClient(): ModelClient {
  return {
    complete(request) {
      return Promise.resolve(mockComplete(request));
    },
  };
}

function mockComplete(request: CompleteRequest): string {
  if (request.system.toLowerCase().includes("generate party-game prompts")) {
    return JSON.stringify({
      candidates: mockGeneratedCandidates(request.prompt),
    });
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

export async function completeJson(
  client: ModelClient,
  request: CompleteRequest,
): Promise<unknown> {
  const text = await client.complete(request);
  return extractJsonValue(text);
}
