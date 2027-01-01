import type { ReviewQueue } from "./types.js";

export function renderReviewMarkdown(queue: ReviewQueue): string {
  const lines: string[] = [
    "# Prompt review queue",
    "",
    `Generated: ${queue.generatedAt}`,
    `Mode: ${queue.mock ? "mock" : "live"}`,
    `Layer 1 passed: ${String(queue.passedCount)} of ${String(queue.generatedCount)}`,
    "",
    "Mark each item **keep** or **cut**.",
    "",
  ];

  for (const [index, item] of queue.items.entries()) {
    lines.push(`## ${String(index + 1)}. ${item.candidate.text}`);
    lines.push("");
    lines.push(`- Id: \`${item.candidate.id}\``);
    lines.push(`- Archetype: ${item.candidate.archetype}`);
    lines.push(
      `- Gates: ${item.gateReport.findings
        .map((finding) => `${finding.gate}:${finding.passed ? "ok" : "no"}`)
        .join(", ")}`,
    );
    lines.push("- Decision: [ ] keep  [ ] cut");
    lines.push("");
  }

  return `${lines.join("\n")}\n`;
}
