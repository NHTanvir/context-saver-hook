import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type Agent, hook } from "./agents.ts";
import { loadConfig } from "./config.ts";
import { diff } from "./diff.ts";
import { apply, plan } from "./init.ts";
import { runWrapped } from "./run.ts";
import { search } from "./search.ts";
import { index, prune } from "./store.ts";

export interface Io {
  out(text: string): void;
  err(text: string): void;
  cwd: string;
  readStdin(): string;
}

export const COMMANDS: [string, string][] = [
  ["hook --agent <claude|codex|gemini> --event <post|pre|session>", "Hook entry point; reads JSON on stdin"],
  [
    "run --b64 <command> [--root DIR]",
    "Run a command verbatim, save its output, print a preview (Codex wrapper)",
  ],
  ["list", "Saved outputs, newest first"],
  ['search "<regex>" [--last N] [--id ID]', "Search saved outputs: id:line: text (capped at 50)"],
  ["show <id> [--lines a:b]", "Print a saved output, or a range of its lines"],
  ["prune", "Keep the newest `keep` outputs under `maxMB`"],
  ["init --agent <claude|codex|gemini> [--yes]", "Install the hooks (diff first)"],
];

const OPTIONS = {
  agent: { type: "string" },
  event: { type: "string" },
  b64: { type: "string" },
  root: { type: "string" },
  last: { type: "string" },
  id: { type: "string" },
  lines: { type: "string" },
  yes: { type: "boolean" },
  command: { type: "string" },
  help: { type: "boolean", short: "h" },
} as const;

class UsageError extends Error {}

export const help = (): string =>
  [
    "Usage: ctx-saver <command>",
    "",
    ...COMMANDS.map(([u, d]) => `  ${u.padEnd(62)} ${d}`),
    "",
    "Exit codes: 0 ok, 1 no match or unknown id, 2 usage",
  ].join("\n");

export async function main(argv: string[], io: Io): Promise<number> {
  try {
    return await run(argv, io);
  } catch (error) {
    io.err(`error: ${(error as Error).message}`);
    return 2;
  }
}

async function run(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    options: OPTIONS,
    allowPositionals: true,
    strict: true,
  });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    io.out(help());
    return command || values.help ? 0 : 2;
  }
  const root = values.root ?? io.cwd;
  switch (command) {
    case "hook": {
      const agent = values.agent as Agent;
      const event = values.event as "post" | "pre" | "session";
      if (!["claude", "codex", "gemini"].includes(agent) || !["post", "pre", "session"].includes(event))
        throw new UsageError(
          "usage: ctx-saver hook --agent <claude|codex|gemini> --event <post|pre|session>",
        );
      try {
        const out = hook(agent, event, io.readStdin(), io.cwd);
        if (out) io.out(out);
      } catch (error) {
        io.err(`ctx-saver hook: ${(error as Error).message}`);
      }
      return 0;
    }
    case "run": {
      if (!values.b64) throw new UsageError("run needs --b64");
      return runWrapped(Buffer.from(values.b64, "base64").toString("utf8"), root);
    }
    case "list": {
      const all = [...index(root)].reverse();
      if (!all.length) {
        io.out("no saved outputs");
        return 1;
      }
      for (const e of all)
        io.out(
          `${e.id}  ${e.ts}  ${e.tool.padEnd(8)} ${String(e.lines).padStart(6)} lines  ${e.label.slice(0, 50)}  ${e.path}`,
        );
      return 0;
    }
    case "search": {
      if (!rest[0]) throw new UsageError('usage: ctx-saver search "<regex>"');
      let hits: string[];
      try {
        hits = search(root, rest[0], { last: values.last ? Number(values.last) : undefined, id: values.id });
      } catch (error) {
        throw new UsageError(`bad regex: ${(error as Error).message}`);
      }
      for (const h of hits) io.out(h);
      return hits.length ? 0 : 1;
    }
    case "show": {
      const e = index(root).find((x) => x.id === rest[0]);
      if (!e) {
        io.err(`no saved output ${rest[0] ?? ""}`);
        return 1;
      }
      const text = readFileSync(join(root, e.path), "utf8");
      if (values.lines) {
        const m = /^(\d+):(\d+)$/.exec(values.lines);
        if (!m) throw new UsageError("--lines must look like 10:40");
        io.out(
          text
            .split("\n")
            .slice(Number(m[1]) - 1, Number(m[2]))
            .join("\n"),
        );
      } else io.out(text.replace(/\n$/, ""));
      return 0;
    }
    case "prune": {
      const c = loadConfig(root);
      const removed = prune(root, c.keep, c.maxMB);
      io.out(removed.length ? removed.map((r) => `removed ${r}`).join("\n") : "nothing to prune");
      return 0;
    }
    case "init": {
      const agent = values.agent as Agent | undefined;
      if (!agent || !["claude", "codex", "gemini"].includes(agent))
        throw new UsageError("init needs --agent claude|codex|gemini");
      const p = plan(io.cwd, agent, values.command ?? "ctx-saver");
      if (p.before === p.after) {
        io.out(`${p.file}: hooks already installed`);
        return 0;
      }
      io.out(diff(p.before, p.after, p.file));
      if (!values.yes) {
        io.out("\nNothing written. Run again with --yes to apply (an existing file is backed up to .bak).");
        return 0;
      }
      for (const l of apply(io.cwd, p)) io.out(l);
      return 0;
    }
    default:
      throw new UsageError(`unknown command "${command}". Run ctx-saver --help`);
  }
}
