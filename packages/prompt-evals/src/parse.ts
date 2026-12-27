import {
  ARCHETYPES,
  type Archetype,
  type CalibrationItem,
  type CalibrationLabelFile,
  type Candidate,
  type GoldenPrompt,
  type GoldenSet,
  type HumanLabel,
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

export function parseHumanLabel(value: unknown, field: string): HumanLabel {
  if (value === "keep" || value === "cut") {
    return value;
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
  if (value.archetype === undefined) {
    return { id, text };
  }
  return {
    id,
    text,
    archetype: parseArchetype(
      value.archetype,
      `prompts[${String(index)}].archetype`,
    ),
  };
}

export function parseGoldenSet(value: unknown): GoldenSet {
  if (Array.isArray(value)) {
    return {
      source: "array-export",
      replaceInstructions:
        "Replace this array with production question texts or objects with id and text.",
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
    source:
      typeof value.source === "string" && value.source.trim() !== ""
        ? value.source.trim()
        : "unknown",
    replaceInstructions:
      typeof value.replaceInstructions === "string"
        ? value.replaceInstructions
        : "Replace prompts with a production DB export.",
    prompts: rawPrompts.map((item, index) => parseGoldenPrompt(item, index)),
  };
}

export function parseCalibrationLabels(value: unknown): CalibrationLabelFile {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new Error("Calibration file must contain an items array");
  }
  const items: CalibrationItem[] = value.items.map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(`Invalid items[${String(index)}]`);
    }
    return {
      id:
        typeof item.id === "string" && item.id.trim() !== ""
          ? item.id.trim()
          : `label-${String(index + 1)}`,
      text: parseNonEmptyString(item.text, `items[${String(index)}].text`),
      label: parseHumanLabel(item.label, `items[${String(index)}].label`),
    };
  });
  return {
    replaceInstructions:
      typeof value.replaceInstructions === "string"
        ? value.replaceInstructions
        : "Replace items with human keep/cut labels.",
    items,
  };
}

export function parseCandidateList(value: unknown): Candidate[] {
  const raw = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.candidates)
      ? value.candidates
      : undefined;
  if (raw === undefined) {
    throw new Error("Candidate file must be an array or { candidates: [] }");
  }
  return raw.map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(`Invalid candidates[${String(index)}]`);
    }
    return {
      id:
        typeof item.id === "string" && item.id.trim() !== ""
          ? item.id.trim()
          : `cand-${String(index + 1)}`,
      text: parseNonEmptyString(item.text, `candidates[${String(index)}].text`),
      archetype:
        item.archetype === undefined
          ? "absurd-discovery"
          : parseArchetype(
              item.archetype,
              `candidates[${String(index)}].archetype`,
            ),
    };
  });
}
