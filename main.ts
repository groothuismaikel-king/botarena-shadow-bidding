// BotArena bidding strategy — entrypoint.
//
// Reads the one case file in the input directory (MAKEFUN_INPUT_DIR,
// else /input): line 1 is N, then N lines of
// "order size ceiling capacity seat". Writes N answer lines to the
// matching .out file in the output directory (MAKEFUN_OUTPUT_DIR, else
// /output): a whole-number bid, or "pass". Each moment is answered from
// its own line alone by the pure function in strategy.ts, so two runs
// on the same input write the same bytes.
//
// With no input file present (a plain local run), it instead answers a
// small built-in set of moments on stdout as a smoke test.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { chooseBid } from "./strategy.ts";

function answersFor(text: string): string {
  const nums = text.trim().split(/\s+/).filter(Boolean).map(Number);
  const n = nums[0] ?? 0;
  const lines: string[] = [];
  for (let i = 0; i < n; i++) {
    const base = 1 + i * 5;
    const bid = chooseBid({
      order: nums[base],
      size: nums[base + 1],
      ceiling: nums[base + 2],
      capacity: nums[base + 3],
      seat: nums[base + 4],
    });
    lines.push(bid === null ? "pass" : String(bid));
  }
  return lines.join("\n") + "\n";
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

let caseFile: string | undefined;
try {
  caseFile = readdirSync(inputDir).find((f) => f.endsWith(".in"));
} catch {
  caseFile = undefined;
}

if (caseFile) {
  const text = readFileSync(join(inputDir, caseFile), "utf8");
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, caseFile.replace(/\.in$/, ".out")), answersFor(text));
} else {
  const demo = "6\n1 3 10 24 1\n1 1 28 24 2\n15 5 16 12 1\n28 2 20 6 2\n30 5 15 5 1\n30 4 28 4 2\n";
  process.stdout.write(answersFor(demo));
}
