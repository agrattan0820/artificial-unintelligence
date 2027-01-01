import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { parseGoldenSet, parseJson } from "./parse.js";
import type { GoldenSet } from "./types.js";

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function defaultGoldenPath(): string {
  return resolve(PACKAGE_ROOT, "data/golden-set.json");
}

export function defaultOutDir(): string {
  return resolve(PACKAGE_ROOT, "out");
}

export async function readGoldenSet(path: string): Promise<GoldenSet> {
  return parseGoldenSet(parseJson(await readFile(path, "utf8")));
}

export async function writeText(path: string, value: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, value, "utf8");
}
