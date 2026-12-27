import type {
  CalibrationExample,
  CalibrationItem,
  CalibrationReport,
  HumanLabel,
  ModelAgreement,
} from "./types.js";

export interface CalibrationPrediction {
  readonly item: CalibrationItem;
  readonly predicted: HumanLabel;
  readonly reason: string;
  readonly perModel: Readonly<Record<string, HumanLabel>>;
}

export function agreementRate(agreed: number, compared: number): number {
  return compared === 0 ? 1 : agreed / compared;
}

export function buildCalibrationReport(
  predictions: readonly CalibrationPrediction[],
): CalibrationReport {
  let agreed = 0;
  const falsePositives: CalibrationExample[] = [];
  const falseNegatives: CalibrationExample[] = [];
  const modelTotals = new Map<string, { compared: number; agreed: number }>();

  for (const prediction of predictions) {
    const match = prediction.predicted === prediction.item.label;
    if (match) {
      agreed += 1;
    } else if (prediction.predicted === "keep") {
      falsePositives.push({
        id: prediction.item.id,
        text: prediction.item.text,
        human: prediction.item.label,
        predicted: prediction.predicted,
        reason: prediction.reason,
      });
    } else {
      falseNegatives.push({
        id: prediction.item.id,
        text: prediction.item.text,
        human: prediction.item.label,
        predicted: prediction.predicted,
        reason: prediction.reason,
      });
    }

    for (const [model, label] of Object.entries(prediction.perModel)) {
      const current = modelTotals.get(model) ?? { compared: 0, agreed: 0 };
      current.compared += 1;
      if (label === prediction.item.label) {
        current.agreed += 1;
      }
      modelTotals.set(model, current);
    }
  }

  const perModel: ModelAgreement[] = [...modelTotals.entries()]
    .map(([model, stats]) => ({
      model,
      compared: stats.compared,
      agreed: stats.agreed,
      agreementRate: agreementRate(stats.agreed, stats.compared),
    }))
    .sort((left, right) => left.model.localeCompare(right.model));

  return {
    compared: predictions.length,
    agreed,
    agreementRate: agreementRate(agreed, predictions.length),
    perModel,
    falsePositives,
    falseNegatives,
  };
}
