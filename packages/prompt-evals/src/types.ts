export const ARCHETYPES = [
  "unexpected-crossover",
  "absurd-discovery",
  "hypothetical-if",
  "hidden-truth",
  "worst-of",
  "secret-cause",
  "rejected-design",
  "awkward-moment",
  "creature",
  "alternate-history",
] as const;

export type Archetype = (typeof ARCHETYPES)[number];

export type GateName = "length" | "single-beat" | "dedup" | "safety";

export interface GoldenPrompt {
  readonly id: string;
  readonly text: string;
}

export interface GoldenSet {
  readonly prompts: readonly GoldenPrompt[];
}

export interface Candidate {
  readonly id: string;
  readonly text: string;
  readonly archetype: Archetype;
}

export interface GateFinding {
  readonly gate: GateName;
  readonly passed: boolean;
  readonly detail: string;
  readonly score?: number;
}

export interface GateReport {
  readonly candidateId: string;
  readonly text: string;
  readonly passed: boolean;
  readonly findings: readonly GateFinding[];
}

export interface ReviewItem {
  readonly candidate: Candidate;
  readonly gateReport: GateReport;
}

export interface ReviewQueue {
  readonly generatedAt: string;
  readonly mock: boolean;
  readonly generatedCount: number;
  readonly passedCount: number;
  readonly items: readonly ReviewItem[];
}

export interface PipelineConfig {
  readonly mock: boolean;
  readonly candidateCount: number;
  readonly generateModel: string;
}
