import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export const DIR = ".context-saver";

export interface Entry {
  id: string;
  ts: string;
  tool: string;
  label: string;
  bytes: number;
  lines: number;
  errors: number;
  path: string;
}

export function save(
  root: string,
  tool: string,
  label: string,
  text: string,
  json: boolean,
  errors: (path: string) => number,
): Entry {
  const dir = join(root, DIR);
  mkdirSync(dir, { recursive: true });
  if (!existsSync(join(dir, ".gitignore"))) writeFileSync(join(dir, ".gitignore"), "*\n");
  const id = Math.random().toString(16).slice(2, 6);
  const ts = new Date().toISOString();
  const name = `${ts.replace(/[:.]/g, "-")}-${tool.replace(/[^\w]/g, "").toLowerCase()}-${id}.${json ? "json" : "txt"}`;
  const file = join(dir, name);
  writeFileSync(file, text, { mode: 0o600 });
  try {
    chmodSync(file, 0o600);
  } catch {
    // not supported on this platform
  }
  const rel = `${DIR}/${name}`;
  const entry: Entry = {
    id,
    ts,
    tool,
    label,
    bytes: Buffer.byteLength(text),
    lines: text.split("\n").length,
    errors: errors(rel),
    path: rel,
  };
  appendFileSync(join(dir, "index.jsonl"), `${JSON.stringify(entry)}\n`);
  return entry;
}

export function index(root: string): Entry[] {
  const file = join(root, DIR, "index.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .flatMap((l) => {
      try {
        return l.trim() ? [JSON.parse(l) as Entry] : [];
      } catch {
        return [];
      }
    });
}

/** Delete the oldest saved outputs beyond `keep` files or `maxMB`, only inside .context-saver/. */
export function prune(root: string, keep: number, maxMB: number): string[] {
  const dir = join(root, DIR);
  const kept = index(root);
  const removed: string[] = [];
  let total = 0;
  const live: Entry[] = [];
  for (const e of [...kept].reverse()) {
    const file = join(root, e.path);
    if (!file.startsWith(`${dir}/`) && !file.startsWith(`${dir}\\`)) continue;
    if (!existsSync(file)) continue;
    total += statSync(file).size;
    if (live.length >= keep || total > maxMB * 1024 * 1024) {
      rmSync(file, { force: true });
      removed.push(e.path);
    } else live.push(e);
  }
  if (existsSync(dir))
    writeFileSync(
      join(dir, "index.jsonl"),
      live
        .reverse()
        .map((e) => JSON.stringify(e))
        .join("\n") + (live.length ? "\n" : ""),
    );
  return removed;
}

export const files = (root: string): string[] =>
  existsSync(join(root, DIR)) ? readdirSync(join(root, DIR)).filter((n) => /\.(txt|json)$/.test(n)) : [];
