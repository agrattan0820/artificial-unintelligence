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

const KNOWN_ABBREVIATION = /\b(?:Mr|Mrs|Ms|Dr|Jr|Sr|St|Prof|vs|etc)\./gi;
const DOTTED_INITIALISM = /\b(?:[A-Z]\.){2,}/g;
const MIDDLE_INITIAL = /\b([A-Z][a-z]+)\s+([B-HJ-Z])\.(?=\s+\S)/g;
const CLEAR_NEW_BEAT =
  /^\s*(?:\d|(?:Then|Suddenly|Meanwhile|Later|Afterwards|It['’]s|He['’]s|She['’]s|They['’]re|We['’]re|You['’]re|That['’]s|There['’]s|I['’]m|I['’]ve|I['’]d|I['’]ll)\b|(?:He|She|It|They|We|You|I)(?=\s|$|[,;:!?]|['’]))/i;
const LABEL_NOUNS = new Set([
  "Answer",
  "Choice",
  "Class",
  "Grade",
  "Group",
  "Item",
  "Letter",
  "Level",
  "Option",
  "Part",
  "Phase",
  "Plan",
  "Player",
  "Rank",
  "Round",
  "Section",
  "Step",
  "Team",
  "Tier",
  "Type",
  "Vitamin",
]);

function startsClearNewBeat(source: string, offset: number): boolean {
  return CLEAR_NEW_BEAT.test(source.slice(offset));
}

function maskAbbreviationPeriods(text: string): string {
  let masked = text.replace(/(\d)\.(\d)/g, "$1$2");
  masked = masked.replace(
    KNOWN_ABBREVIATION,
    (token: string, offset: number, source: string) => {
      if (startsClearNewBeat(source, offset + token.length)) {
        return token;
      }
      return token.slice(0, -1);
    },
  );
  masked = masked.replace(
    DOTTED_INITIALISM,
    (token: string, offset: number, source: string) => {
      const letters = token.replaceAll(".", "");
      if (startsClearNewBeat(source, offset + token.length)) {
        return `${letters}.`;
      }
      return letters;
    },
  );
  return masked.replace(
    MIDDLE_INITIAL,
    (
      full: string,
      prev: string,
      initial: string,
      offset: number,
      source: string,
    ) => {
      if (
        LABEL_NOUNS.has(prev) ||
        startsClearNewBeat(source, offset + full.length)
      ) {
        return full;
      }
      return `${prev} ${initial}`;
    },
  );
}

export function sentenceCount(text: string): number {
  const trimmed = maskAbbreviationPeriods(text).trim();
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
  const withoutTrailing = maskAbbreviationPeriods(text)
    .trim()
    .replace(/[.!?]+$/u, "");
  return /[.!?]/.test(withoutTrailing) || /[\n\r;]/.test(text);
}
