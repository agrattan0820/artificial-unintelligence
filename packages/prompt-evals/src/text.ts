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
const MIDDLE_INITIAL = /\b([A-Z][a-z]+)\s+([B-HJ-Z])\.\s+([A-Z][A-Za-z'’-]*)/g;
const SENTENCE_OPENER =
  /^(?:Then|The|A|An|And|But|Or|So|They|We|You|It|This|That|These|Those|He|She|I|If|When|After|Before|Suddenly|Meanwhile|Later|Now|Here|There|What|Why|How|Who)$/;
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

function maskAbbreviationPeriods(text: string): string {
  let masked = text.replace(/(\d)\.(\d)/g, "$1$2");
  masked = masked.replace(KNOWN_ABBREVIATION, (token) => token.slice(0, -1));
  masked = masked.replace(DOTTED_INITIALISM, (token) => {
    return `${token.replaceAll(".", "")}.`;
  });
  masked = masked.replace(
    MIDDLE_INITIAL,
    (full, prev: string, initial: string, next: string) => {
      if (SENTENCE_OPENER.test(next) || LABEL_NOUNS.has(prev)) {
        return full;
      }
      return `${prev} ${initial} ${next}`;
    },
  );
  return masked.replace(/\.(?=\s*[a-z0-9])/g, "");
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
