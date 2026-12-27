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

export const GATE_NAMES = ["length", "single-beat", "dedup", "safety"] as const;

export type GateName = (typeof GATE_NAMES)[number];

export type HumanLabel = "keep" | "cut";

export const TIE_WINNER = "tie";

export type JudgeSide = "left" | "right" | "tie";

export type JudgeCriterion = "visual-distinction" | "laugh-factor";

export interface GoldenPrompt {
  readonly id: string;
  readonly text: string;
  readonly archetype?: Archetype;
}

export interface GoldenSet {
  readonly source: string;
  readonly replaceInstructions: string;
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

export interface SimulatedAnswer {
  readonly player: string;
  readonly imagePrompt: string;
}

export interface PairwiseJudgment {
  readonly leftId: string;
  readonly rightId: string;
  readonly winnerId: string;
  readonly model: string;
  readonly swapped: boolean;
  readonly rationale: string;
  readonly criteria: Readonly<Record<JudgeCriterion, JudgeSide>>;
}

export interface ResolvedMatch {
  readonly leftId: string;
  readonly rightId: string;
  readonly winnerId: string;
  readonly positionBias: boolean;
  readonly judgments: readonly PairwiseJudgment[];
}

export interface Rating {
  readonly id: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly games: number;
}

export interface PanelStats {
  readonly matches: number;
  readonly unanimous: number;
  readonly disagreements: number;
  readonly positionBiasTies: number;
  readonly agreementRate: number;
}

export interface RankedCandidate {
  readonly candidate: Candidate;
  readonly elo: number;
  readonly rank: number;
  readonly simulatedAnswers: readonly SimulatedAnswer[];
  readonly gateReport: GateReport;
  readonly rationales: readonly string[];
}

export interface ReviewQueue {
  readonly generatedAt: string;
  readonly mock: boolean;
  readonly topK: number;
  readonly panel: PanelStats;
  readonly ratings: readonly Rating[];
  readonly items: readonly RankedCandidate[];
}

export interface CalibrationItem {
  readonly id: string;
  readonly text: string;
  readonly label: HumanLabel;
}

export interface CalibrationLabelFile {
  readonly replaceInstructions: string;
  readonly items: readonly CalibrationItem[];
}

export interface CalibrationExample {
  readonly id: string;
  readonly text: string;
  readonly human: HumanLabel;
  readonly predicted: HumanLabel;
  readonly reason: string;
}

export interface ModelAgreement {
  readonly model: string;
  readonly compared: number;
  readonly agreed: number;
  readonly agreementRate: number;
}

export interface CalibrationReport {
  readonly compared: number;
  readonly agreed: number;
  readonly agreementRate: number;
  readonly perModel: readonly ModelAgreement[];
  readonly falsePositives: readonly CalibrationExample[];
  readonly falseNegatives: readonly CalibrationExample[];
}

export interface PipelineConfig {
  readonly mock: boolean;
  readonly candidateCount: number;
  readonly topK: number;
  readonly swissRounds: number;
  readonly playerAnswerCount: number;
  readonly seed: number;
  readonly generateModel: string;
  readonly simulateModel: string;
  readonly judgeModels: readonly string[];
  readonly embeddingModel: string | undefined;
  readonly goldenPath: string;
  readonly labelsPath: string;
  readonly outDir: string;
}
