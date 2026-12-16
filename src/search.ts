import { readFileSync } from "node:fs";
import { join } from "node:path";
import { index } from "./store.ts";

export const CAP = 50;

/** Regex over saved outputs: `id:line: text`, newest first, capped. */
export function search(root: string, pattern: string, opts: { last?: number; id?: string } = {}): string[] {
  const re = new RegExp(pattern, "i");
  let entries = [...index(root)].reverse();
  if (opts.id) entries = entries.filter((e) => e.id === opts.id);
  if (opts.last) entries = entries.slice(0, opts.last);
  const out: string[] = [];
  for (const e of entries) {
    let text: string;
    try {
      text = readFileSync(join(root, e.path), "utf8");
    } catch {
      continue;
    }
    for (const [i, line] of text.split("\n").entries()) {
      if (re.test(line)) {
        out.push(`${e.id}:${i + 1}: ${line.slice(0, 200)}`);
        if (out.length >= CAP) return out;
      }
    }
  }
  return out;
}
