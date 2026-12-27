const WORD_SPLIT = /\s+/;

export function normalizeText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function wordsOf(text: string): string[] {
  const normalized = normalizeText(text);
  if (normalized === "") {
    return [];
  }
  return normalized.split(WORD_SPLIT);
}

function withoutAbbreviations(text: string): string {
  return text.replace(/\b[A-Za-z]\./g, "").replace(/\d+\.\d+/g, "0");
}

export function sentenceCount(text: string): number {
  const trimmed = withoutAbbreviations(text).trim();
  if (trimmed === "") {
    return 0;
  }
  const parts = trimmed
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  return parts.length;
}

export function hasInternalSentenceBreak(text: string): boolean {
  const withoutTrailing = withoutAbbreviations(text)
    .trim()
    .replace(/[.!?]+$/u, "");
  return /[.!?]/.test(withoutTrailing) || /[\n\r;]/.test(text);
}
