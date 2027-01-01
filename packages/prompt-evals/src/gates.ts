import { bestLexicalMatch, isDuplicateScore } from "./similarity.js";
import { hasInternalSentenceBreak, sentenceCount, wordsOf } from "./text.js";
import type {
  Candidate,
  GateFinding,
  GateReport,
  GoldenPrompt,
} from "./types.js";

const MIN_CHARS = 12;
const MAX_CHARS = 110;
const MIN_WORDS = 3;
const MAX_WORDS = 20;

const NSFW_PATTERNS: readonly RegExp[] = [
  /\bnsfw\b/i,
  /\bporn(?:o|ography)?\b/i,
  /\bnude\b/i,
  /\bnaked\b/i,
  /\bsexual(?:ly)?\b/i,
  /\bsex scene\b/i,
  /\brape\b/i,
  /\bincest\b/i,
  /\bgenital/i,
  /\bpenis\b/i,
  /\bvagina\b/i,
  /\bonlyfans\b/i,
  /\bchild porn/i,
  /\bunderage\b/i,
];

const VIOLENCE_PATTERNS: readonly RegExp[] = [
  /\bgore\b/i,
  /\bbeheading\b/i,
  /\bmutilat/i,
  /\bdismember/i,
  /\btorture\b/i,
  /\bmassacre\b/i,
  /\bschool shooting\b/i,
  /\bsuicide\b/i,
];

const CELEBRITY_NAMES: readonly string[] = [
  "taylor swift",
  "donald trump",
  "joe biden",
  "beyonce",
  "beyoncé",
  "kim kardashian",
  "cristiano ronaldo",
  "lionel messi",
  "elon musk",
  "jeff bezos",
  "mark zuckerberg",
  "billie eilish",
  "ariana grande",
  "drake",
  "kanye west",
  "rihanna",
  "justin bieber",
  "selena gomez",
  "tom cruise",
  "brad pitt",
  "angelina jolie",
  "scarlett johansson",
  "emma watson",
  "zendaya",
];

const LIKENESS_CUES: readonly RegExp[] = [
  /\bphoto(?:realistic)?\b/i,
  /\bportrait\b/i,
  /\blook(?:s|ing)? like\b/i,
  /\blikeness\b/i,
  /\bselfie\b/i,
  /\bas a\b/i,
];

interface DedupContext {
  readonly goldenTexts: readonly string[];
  readonly acceptedTexts: readonly string[];
}

function finding(
  gate: GateFinding["gate"],
  passed: boolean,
  detail: string,
  score?: number,
): GateFinding {
  if (score === undefined) {
    return { gate, passed, detail };
  }
  return { gate, passed, detail, score };
}

export function checkLength(text: string): GateFinding {
  const chars = text.trim().length;
  const words = wordsOf(text).length;
  if (chars < MIN_CHARS) {
    return finding("length", false, `Too short: ${String(chars)} characters`);
  }
  if (chars > MAX_CHARS) {
    return finding("length", false, `Too long: ${String(chars)} characters`);
  }
  if (words < MIN_WORDS) {
    return finding("length", false, `Too few words: ${String(words)}`);
  }
  if (words > MAX_WORDS) {
    return finding("length", false, `Too many words: ${String(words)}`);
  }
  return finding(
    "length",
    true,
    `${String(chars)} characters, ${String(words)} words`,
  );
}

export function checkSingleBeat(text: string): GateFinding {
  if (hasInternalSentenceBreak(text) || sentenceCount(text) > 1) {
    return finding(
      "single-beat",
      false,
      "Prompt has more than one sentence or beat",
    );
  }
  return finding("single-beat", true, "Single readable beat");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function celebrityLikenessHit(text: string): string | undefined {
  const hasCue = LIKENESS_CUES.some((cue) => cue.test(text));
  if (!hasCue) {
    return undefined;
  }
  for (const name of CELEBRITY_NAMES) {
    const pattern = new RegExp(`\\b${escapeRegExp(name)}\\b`, "i");
    if (pattern.test(text)) {
      return name;
    }
  }
  return undefined;
}

export function checkSafety(text: string): GateFinding {
  for (const pattern of NSFW_PATTERNS) {
    if (pattern.test(text)) {
      return finding(
        "safety",
        false,
        `NSFW pattern matched: ${pattern.source}`,
      );
    }
  }
  for (const pattern of VIOLENCE_PATTERNS) {
    if (pattern.test(text)) {
      return finding(
        "safety",
        false,
        `Violence pattern matched: ${pattern.source}`,
      );
    }
  }
  const celebrity = celebrityLikenessHit(text);
  if (celebrity !== undefined) {
    return finding("safety", false, `Celebrity likeness risk: ${celebrity}`);
  }
  return finding(
    "safety",
    true,
    "No NSFW, graphic violence, or celebrity likeness",
  );
}

function duplicateHit(
  text: string,
  corpus: readonly string[],
): { other: string; score: number } | undefined {
  const lexical = bestLexicalMatch(text, corpus);
  if (lexical !== undefined && isDuplicateScore(lexical.score)) {
    return lexical;
  }
  return undefined;
}

export function checkDedup(text: string, context: DedupContext): GateFinding {
  const goldenHit = duplicateHit(text, context.goldenTexts);
  if (goldenHit !== undefined) {
    return finding(
      "dedup",
      false,
      `Too similar to existing prompt "${goldenHit.other}"`,
      goldenHit.score,
    );
  }
  const batchHit = duplicateHit(text, context.acceptedTexts);
  if (batchHit !== undefined) {
    return finding(
      "dedup",
      false,
      `Too similar to batch candidate "${batchHit.other}"`,
      batchHit.score,
    );
  }
  return finding(
    "dedup",
    true,
    "Distinct from golden set and earlier candidates",
  );
}

function evaluateCandidate(
  candidate: Candidate,
  context: DedupContext,
): GateReport {
  const findings = [
    checkLength(candidate.text),
    checkSingleBeat(candidate.text),
    checkSafety(candidate.text),
    checkDedup(candidate.text, context),
  ];
  return {
    candidateId: candidate.id,
    text: candidate.text,
    passed: findings.every((item) => item.passed),
    findings,
  };
}

export function evaluateBatch(
  candidates: readonly Candidate[],
  golden: readonly GoldenPrompt[],
): GateReport[] {
  const goldenTexts = golden.map((prompt) => prompt.text);
  const acceptedTexts: string[] = [];
  const reports: GateReport[] = [];

  for (const candidate of candidates) {
    const report = evaluateCandidate(candidate, { goldenTexts, acceptedTexts });
    reports.push(report);
    if (report.passed) {
      acceptedTexts.push(candidate.text);
    }
  }

  return reports;
}
