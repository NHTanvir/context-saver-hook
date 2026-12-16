import { capture, replace } from "./capture.ts";
import { type Config, loadConfig, wanted } from "./config.ts";
import { preview } from "./preview.ts";
import { index, save } from "./store.ts";

export type Agent = "claude" | "codex" | "gemini";

interface Input {
  cwd?: string;
  source?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  tool_response?: unknown;
}

const GEMINI_TOOLS: Record<string, string> = {
  run_shell_command: "Bash",
  web_fetch: "WebFetch",
  grep_search: "Grep",
  read_file: "Read",
  google_web_search: "WebSearch",
};

const label = (tool: string, input: Record<string, unknown>): string =>
  String(
    input.command ?? input.url ?? input.pattern ?? input.query ?? input.prompt ?? input.description ?? tool,
  );

/** Save the output verbatim and return the preview that replaces it, or null to leave the output alone. */
export function shrink(
  root: string,
  tool: string,
  input: Record<string, unknown>,
  response: unknown,
  config: Config,
): { preview: string; replaced: unknown } | null {
  if (!wanted(tool, config)) return null;
  const cap = capture(response);
  if (!cap || Buffer.byteLength(cap.text) < config.thresholdBytes || cap.text.includes("[context-saver]"))
    return null;
  const entry = save(root, tool, label(tool, input), cap.text, cap.json, () => 0);
  const p = preview({ tool, label: label(tool, input), text: cap.text, path: entry.path });
  return { preview: p.text, replaced: replace(response, p.text) };
}

export function hook(
  agent: Agent,
  event: "post" | "pre" | "session",
  raw: string,
  fallbackCwd: string,
): string | null {
  const input = JSON.parse(raw || "{}") as Input;
  const root = input.cwd ?? fallbackCwd;
  if (event === "session") {
    if (input.source !== "compact" && input.source !== "resume") return null;
    const recent = index(root).slice(-5).reverse();
    if (!recent.length) return null;
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: `Recent saved tool outputs (full text on disk):\n${recent.map((e) => `- ${e.path}: ${e.tool} "${e.label.slice(0, 60)}" ${e.lines} lines`).join("\n")}\nSearch them with: ctx-saver search "<regex>"`,
      },
    });
  }
  const config = loadConfig(root);
  const tool =
    agent === "gemini"
      ? (GEMINI_TOOLS[input.tool_name ?? ""] ?? input.tool_name ?? "")
      : (input.tool_name ?? "");
  const toolInput = input.tool_input ?? {};
  if (agent === "codex") {
    const command = toolInput.command;
    if (
      event !== "pre" ||
      typeof command !== "string" ||
      !(tool === "Bash" || /shell|exec/i.test(input.tool_name ?? "")) ||
      !wanted("Bash", config) ||
      command.includes("ctx-saver run")
    )
      return null;
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        updatedInput: {
          ...toolInput,
          command: `ctx-saver run --root ${JSON.stringify(root)} --b64 ${Buffer.from(command).toString("base64")}`,
        },
      },
    });
  }
  if (event !== "post") return null;
  const r = shrink(root, tool, toolInput, input.tool_response, config);
  if (!r) return null;
  if (agent === "gemini") return JSON.stringify({ decision: "deny", reason: r.preview });
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: r.replaced },
  });
}
