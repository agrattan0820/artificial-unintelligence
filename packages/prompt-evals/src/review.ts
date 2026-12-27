import type { CalibrationReport, ReviewQueue } from "./types.js";

export function renderReviewMarkdown(queue: ReviewQueue): string {
  const lines: string[] = [
    "# Prompt review queue",
    "",
    `Generated: ${queue.generatedAt}`,
    `Mode: ${queue.mock ? "mock" : "live"}`,
    `Top K: ${String(queue.topK)}`,
    `Panel agreement: ${(queue.panel.agreementRate * 100).toFixed(1)}% (${String(queue.panel.unanimous)}/${String(queue.panel.matches)} unanimous)`,
    `Panel disagreements: ${String(queue.panel.disagreements)}`,
    `Position-bias ties: ${String(queue.panel.positionBiasTies)}`,
    "",
    "Mark each item **keep** or **cut** after reading the simulated player answers.",
    "",
  ];

  for (const item of queue.items) {
    lines.push(`## ${String(item.rank)}. ${item.candidate.text}`);
    lines.push("");
    lines.push(`- Id: \`${item.candidate.id}\``);
    lines.push(`- Archetype: ${item.candidate.archetype}`);
    lines.push(`- Elo: ${item.elo.toFixed(1)}`);
    lines.push(
      `- Gates: ${item.gateReport.passed ? "pass" : "fail"} (${item.gateReport.findings
        .map((finding) => `${finding.gate}:${finding.passed ? "ok" : "no"}`)
        .join(", ")})`,
    );
    lines.push("- Simulated player answers:");
    for (const answer of item.simulatedAnswers) {
      lines.push(`  - ${answer.player}: ${answer.imagePrompt}`);
    }
    if (item.rationales.length > 0) {
      lines.push("- Panel rationale:");
      for (const rationale of item.rationales.slice(0, 4)) {
        lines.push(`  - ${rationale}`);
      }
    }
    lines.push("- Decision: [ ] keep  [ ] cut");
    lines.push("");
  }

  return `${lines.join("\n")}\n`;
}

export function renderCalibrationMarkdown(report: CalibrationReport): string {
  const lines: string[] = [
    "# Judge panel calibration",
    "",
    `Compared: ${String(report.compared)}`,
    `Agreed: ${String(report.agreed)}`,
    `Agreement rate: ${(report.agreementRate * 100).toFixed(1)}%`,
    "",
    "## Per-model agreement",
    "",
  ];
  for (const model of report.perModel) {
    lines.push(
      `- ${model.model}: ${(model.agreementRate * 100).toFixed(1)}% (${String(model.agreed)}/${String(model.compared)})`,
    );
  }
  lines.push("", "## False positives (panel keep, human cut)", "");
  if (report.falsePositives.length === 0) {
    lines.push("- none");
  } else {
    for (const example of report.falsePositives) {
      lines.push(`- ${example.text} — ${example.reason}`);
    }
  }
  lines.push("", "## False negatives (panel cut, human keep)", "");
  if (report.falseNegatives.length === 0) {
    lines.push("- none");
  } else {
    for (const example of report.falseNegatives) {
      lines.push(`- ${example.text} — ${example.reason}`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}
