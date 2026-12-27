import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseCalibrationLabels,
  parseCandidateList,
  parseGoldenSet,
  parseJson,
} from "./parse.js";
import type { CalibrationLabelFile, Candidate, GoldenSet } from "./types.js";

export const PACKAGE_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
);

export function defaultGoldenPath(): string {
  return resolve(PACKAGE_ROOT, "data/golden-set.json");
}

export function defaultLabelsPath(): string {
  return resolve(PACKAGE_ROOT, "data/calibration-labels.json");
}

export function defaultOutDir(): string {
  return resolve(PACKAGE_ROOT, "out");
}

export async function readGoldenSet(path: string): Promise<GoldenSet> {
  return parseGoldenSet(parseJson(await readFile(path, "utf8")));
}

export async function readCalibrationLabels(
  path: string,
): Promise<CalibrationLabelFile> {
  return parseCalibrationLabels(parseJson(await readFile(path, "utf8")));
}

export async function readCandidates(path: string): Promise<Candidate[]> {
  return parseCandidateList(parseJson(await readFile(path, "utf8")));
}

export async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function writeText(path: string, value: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, value, "utf8");
}
