import { normalizeText } from "./text.js";

const LEXICAL_DUPLICATE_THRESHOLD = 0.82;

function characterTrigrams(text: string): Set<string> {
  const normalized = `  ${normalizeText(text)}  `;
  const grams = new Set<string>();
  if (normalized.trim() === "") {
    return grams;
  }
  for (let i = 0; i <= normalized.length - 3; i += 1) {
    grams.add(normalized.slice(i, i + 3));
  }
  return grams;
}

function jaccardSimilarity(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 && right.size === 0) {
    return 1;
  }
  let intersection = 0;
  for (const gram of left) {
    if (right.has(gram)) {
      intersection += 1;
    }
  }
  const union = left.size + right.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function levenshteinDistance(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  if (left.length === 0) {
    return right.length;
  }
  if (right.length === 0) {
    return left.length;
  }

  const previous = new Array<number>(right.length + 1);
  const current = new Array<number>(right.length + 1);
  for (let j = 0; j <= right.length; j += 1) {
    previous[j] = j;
  }

  for (let i = 1; i <= left.length; i += 1) {
    current[0] = i;
    const leftChar = left[i - 1];
    for (let j = 1; j <= right.length; j += 1) {
      const rightChar = right[j - 1];
      const substitution = leftChar === rightChar ? 0 : 1;
      const deletion = (previous[j] ?? 0) + 1;
      const insertion = (current[j - 1] ?? 0) + 1;
      const replace = (previous[j - 1] ?? 0) + substitution;
      current[j] = Math.min(deletion, insertion, replace);
    }
    for (let j = 0; j <= right.length; j += 1) {
      previous[j] = current[j] ?? 0;
    }
  }

  return previous[right.length] ?? 0;
}

function normalizedEditSimilarity(left: string, right: string): number {
  const a = normalizeText(left);
  const b = normalizeText(right);
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) {
    return 1;
  }
  return 1 - levenshteinDistance(a, b) / maxLen;
}

function trigramJaccard(left: string, right: string): number {
  return jaccardSimilarity(characterTrigrams(left), characterTrigrams(right));
}

function lexicalSimilarity(left: string, right: string): number {
  const jaccard = trigramJaccard(left, right);
  const edit = normalizedEditSimilarity(left, right);
  return Math.max(jaccard, edit, 0.5 * jaccard + 0.5 * edit);
}

export interface SimilarityHit {
  readonly other: string;
  readonly score: number;
}

export function bestLexicalMatch(
  text: string,
  corpus: readonly string[],
): SimilarityHit | undefined {
  let best: SimilarityHit | undefined;
  for (const other of corpus) {
    const score = lexicalSimilarity(text, other);
    if (best === undefined || score > best.score) {
      best = { other, score };
    }
  }
  return best;
}

export function isDuplicateScore(score: number): boolean {
  return score >= LEXICAL_DUPLICATE_THRESHOLD;
}
