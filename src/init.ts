import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Agent } from "./agents.ts";

type Json = Record<string, unknown>;
type Group = { hooks?: { command?: string }[] };

export const settingsFile = (a: Agent): string =>
  a === "claude" ? ".claude/settings.json" : a === "gemini" ? ".gemini/settings.json" : ".codex/hooks.json";

export function merge(existing: string | null, agent: Agent, prefix: string): string {
  let data: Json = {};
  if (existing?.trim()) {
    try {
      data = JSON.parse(existing) as Json;
    } catch (error) {
      throw new Error(`settings file is not plain JSON (${(error as Error).message}); add the hooks by hand`);
    }
  }
  const hooks = (
    typeof data.hooks === "object" && data.hooks !== null && !Array.isArray(data.hooks) ? data.hooks : {}
  ) as Record<string, Group[]>;
  const cmd = (event: string) => [
    {
      type: "command",
      command: `${prefix} hook --agent ${agent} --event ${event}`,
      ...(agent === "gemini" ? { name: `context-saver-${event}`, timeout: 5000 } : { timeout: 15 }),
    },
  ];
  const plan: [string, { matcher?: string; hooks: ReturnType<typeof cmd> }][] =
    agent === "claude"
      ? [
          ["PostToolUse", { matcher: "Bash|WebFetch|Grep|Task|mcp__.*", hooks: cmd("post") }],
          ["SessionStart", { matcher: "compact|resume", hooks: cmd("session") }],
        ]
      : agent === "gemini"
        ? [
            ["AfterTool", { matcher: "run_shell_command|web_fetch|grep_search|mcp_.*", hooks: cmd("post") }],
            ["SessionStart", { matcher: "resume", hooks: cmd("session") }],
          ]
        : [
            ["PreToolUse", { matcher: "Bash", hooks: cmd("pre") }],
            ["SessionStart", { matcher: "compact|resume", hooks: cmd("session") }],
          ];
  for (const [event, entry] of plan)
    hooks[event] = [
      ...(hooks[event] ?? []).filter(
        (g) => !(g.hooks ?? []).some((h) => /ctx-saver hook --agent/.test(h.command ?? "")),
      ),
      entry,
    ];
  data.hooks = hooks;
  return `${JSON.stringify(data, null, 2)}\n`;
}

export function plan(
  root: string,
  agent: Agent,
  prefix: string,
): { file: string; before: string | null; after: string } {
  const file = join(root, settingsFile(agent));
  const before = existsSync(file) ? readFileSync(file, "utf8") : null;
  return { file, before, after: merge(before, agent, prefix) };
}

export function apply(root: string, p: { file: string; before: string | null; after: string }): string[] {
  mkdirSync(dirname(p.file), { recursive: true });
  const done: string[] = [];
  if (p.before !== null) {
    copyFileSync(p.file, `${p.file}.bak`);
    done.push(`backup ${p.file}.bak`);
  }
  writeFileSync(p.file, p.after);
  done.push(`wrote ${p.file}`);
  const gi = join(root, ".gitignore");
  const cur = existsSync(gi) ? readFileSync(gi, "utf8") : "";
  if (!/^\.context-saver\/?$/m.test(cur)) {
    writeFileSync(gi, `${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}.context-saver/\n`);
    done.push("added .context-saver/ to .gitignore");
  }
  return done;
}
