import {
  ARCHETYPES,
  type Archetype,
  type GoldenPrompt,
  type GoldenSet,
} from "./types.js";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseJson(text: string): unknown {
  return JSON.parse(text) as unknown;
}

function sliceBalancedJson(payload: string, start: number): string {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;

  for (let index = start; index < payload.length; index += 1) {
    const char = payload[index];
    if (char === undefined) {
      break;
    }
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{" || char === "[") {
      stack.push(char);
      continue;
    }
    if (char === "}" || char === "]") {
      const open = stack.pop();
      const expected = char === "}" ? "{" : "[";
      if (open !== expected) {
        throw new Error("Model response contained mismatched JSON delimiters");
      }
      if (stack.length === 0) {
        return payload.slice(start, index + 1);
      }
    }
  }

  throw new Error("Model response contained unterminated JSON");
}

export function extractJsonValue(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const payload = fenced?.[1]?.trim() ?? trimmed;
  const start = payload.search(/[[{]/);
  if (start === -1) {
    throw new Error("Model response did not contain JSON");
  }
  return parseJson(sliceBalancedJson(payload, start));
}

export function parseNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Invalid ${field}`);
  }
  return value.trim();
}

export function parseArchetype(value: unknown, field: string): Archetype {
  if (typeof value !== "string") {
    throw new Error(`Invalid ${field}`);
  }
  for (const archetype of ARCHETYPES) {
    if (archetype === value) {
      return archetype;
    }
  }
  throw new Error(`Invalid ${field}`);
}

function parseGoldenPrompt(value: unknown, index: number): GoldenPrompt {
  if (typeof value === "string") {
    return {
      id: `export-${String(index + 1)}`,
      text: parseNonEmptyString(value, `prompts[${String(index)}]`),
    };
  }
  if (!isRecord(value)) {
    throw new Error(`Invalid prompts[${String(index)}]`);
  }
  const text = parseNonEmptyString(
    value.text,
    `prompts[${String(index)}].text`,
  );
  const id =
    typeof value.id === "string" && value.id.trim() !== ""
      ? value.id.trim()
      : typeof value.id === "number"
        ? `db-${String(value.id)}`
        : `export-${String(index + 1)}`;
  return { id, text };
}

export function parseGoldenSet(value: unknown): GoldenSet {
  if (Array.isArray(value)) {
    return {
      prompts: value.map((item, index) => parseGoldenPrompt(item, index)),
    };
  }
  if (!isRecord(value)) {
    throw new Error("Golden set must be an object or array");
  }
  const rawPrompts = Array.isArray(value.prompts)
    ? value.prompts
    : Array.isArray(value.questions)
      ? value.questions
      : undefined;
  if (rawPrompts === undefined) {
    throw new Error("Golden set is missing a prompts array");
  }
  return {
    prompts: rawPrompts.map((item, index) => parseGoldenPrompt(item, index)),
  };
}
