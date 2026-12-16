import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Config {
  thresholdBytes: number;
  include: string[];
  exclude: string[];
  keep: number;
  maxMB: number;
}

export const DEFAULTS: Config = {
  thresholdBytes: 6144,
  include: ["Bash", "WebFetch", "Grep", "mcp__*", "Task"],
  exclude: ["Read"],
  keep: 100,
  maxMB: 200,
};

export function loadConfig(root: string): Config {
  const file = join(root, ".context-saver.json");
  if (!existsSync(file)) return { ...DEFAULTS };
  const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<Config>;
  const num = (v: unknown, d: number, name: string): number => {
    if (v === undefined) return d;
    if (typeof v !== "number" || v <= 0)
      throw new Error(`.context-saver.json: ${name} must be a positive number`);
    return v;
  };
  return {
    thresholdBytes: num(raw.thresholdBytes, DEFAULTS.thresholdBytes, "thresholdBytes"),
    include: raw.include ?? DEFAULTS.include,
    exclude: raw.exclude ?? DEFAULTS.exclude,
    keep: num(raw.keep, DEFAULTS.keep, "keep"),
    maxMB: num(raw.maxMB, DEFAULTS.maxMB, "maxMB"),
  };
}

const glob = (g: string): RegExp =>
  new RegExp(`^${g.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
export const wanted = (tool: string, c: Config): boolean =>
  !c.exclude.some((g) => glob(g).test(tool)) && c.include.some((g) => glob(g).test(tool));
