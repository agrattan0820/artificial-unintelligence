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
const STRONG_SENTENCE_START =
  /^(?:Then|Suddenly|Meanwhile|Later|Afterwards|Now|He|She|It|They|We|You|I|This|That|These|Those)$/i;
const CONTRACTION_START =
  /^(?:It's|He's|She's|They're|We're|You're|That's|There's|Here's|Who's|What's)$/i;
const ARTICLE = /^(?:The|A|An)$/i;
const AUXILIARY =
  /^(?:is|are|was|were|be|been|am|has|have|had|do|does|did|can|could|will|would|shall|should|may|might|must)$/i;
const COMMON_VERB =
  /^(?:start|starts|vote|votes|arrive|arrives|begin|begins|flee|flees|panic|panics)$/i;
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

function bareWord(token: string): string {
  return token.replace(/^[^A-Za-z]+|[^A-Za-z'’-]+$/g, "");
}

function looksLikeVerb(word: string): boolean {
  if (word === "" || word.charAt(0) !== word.charAt(0).toLowerCase()) {
    return false;
  }
  return (
    AUXILIARY.test(word) ||
    COMMON_VERB.test(word) ||
    (word.length > 4 && /(?:ed|ing)$/i.test(word))
  );
}

function startsNewSentence(source: string, offset: number): boolean {
  const after = source.slice(offset);
  if (/^\s*$/.test(after) || /^\s*[,:]/.test(after)) {
    return false;
  }
  const words = after
    .trim()
    .split(/\s+/)
    .map(bareWord)
    .filter((word) => word !== "");
  const first = words[0];
  if (!first) {
    return false;
  }
  if (first.charAt(0) === first.charAt(0).toLowerCase()) {
    return false;
  }
  if (STRONG_SENTENCE_START.test(first) || CONTRACTION_START.test(first)) {
    return true;
  }
  const second = words[1] ?? "";
  if (looksLikeVerb(second)) {
    return true;
  }
  const third = words[2] ?? "";
  return ARTICLE.test(first) && looksLikeVerb(third);
}

function abbreviationContinues(source: string, offset: number): boolean {
  return !startsNewSentence(source, offset);
}

function maskAbbreviationPeriods(text: string): string {
  let masked = text.replace(/(\d)\.(\d)/g, "$1$2");
  masked = masked.replace(
    KNOWN_ABBREVIATION,
    (token: string, offset: number, source: string) => {
      if (abbreviationContinues(source, offset + token.length)) {
        return token.slice(0, -1);
      }
      return token;
    },
  );
  masked = masked.replace(
    DOTTED_INITIALISM,
    (token: string, offset: number, source: string) => {
      const letters = token.replaceAll(".", "");
      if (abbreviationContinues(source, offset + token.length)) {
        return letters;
      }
      return `${letters}.`;
    },
  );
  return masked.replace(
    MIDDLE_INITIAL,
    (
      full: string,
      prev: string,
      initial: string,
      next: string,
      offset: number,
      source: string,
    ) => {
      const afterInitial = offset + full.length - next.length;
      if (startsNewSentence(source, afterInitial) || LABEL_NOUNS.has(prev)) {
        return full;
      }
      return `${prev} ${initial} ${next}`;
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
