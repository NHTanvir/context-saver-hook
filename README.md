# context-saver-hook: keep large tool output out of Claude Code's context window

```
ctx-saver init --agent claude     # PostToolUse + SessionStart hooks (diff first, --yes to write)
ctx-saver search "FAIL|Error"     # grep every saved output
ctx-saver show 7f3a --lines 800:830
```

When a tool returns 6 KB or more, the **verbatim output is saved** to `.context-saver/<time>-<tool>-<id>.txt` (mode 0600, git-ignored) and the model sees a short replacement instead: size and line count, up to 10 error lines **with line numbers**, the first 15 and last 25 lines, and how to dig in with tools the agent already has (Grep, Read with offset/limit, `ctx-saver search`). No MCP server, no sandbox, no database, no lossy compression: the file is always the complete output. `index.jsonl` lists every saved output.

| Agent | How |
|---|---|
| Claude Code | `PostToolUse` `updatedToolOutput` for Bash, WebFetch, Grep, Task and MCP tools (Read is excluded by default) |
| Gemini CLI | `AfterTool` returning the preview as the result (`decision: "deny"` + `reason`) |
| Codex CLI | shell only: `PreToolUse` `updatedInput` wraps the command in `ctx-saver run --b64 ...`, which runs it verbatim, keeps the exit code and prints the preview |

`SessionStart` with source `compact` or `resume` lists the last 5 saved outputs. Config: `.context-saver.json` `{"thresholdBytes": 6144, "include": [...], "exclude": ["Read"], "keep": 100, "maxMB": 200}`. `prune` is explicit; nothing is deleted mid-session.

## Limits

- Claude requires the replacement to match each tool's output shape; Bash (`stdout`/`stderr`) and MCP (string or text blocks) are handled, other built-ins fall back to replacing their largest text field. If a shape is wrong, Claude sees the original output.
- The Gemini replacement via `deny` + `reason` follows the plan and was not verified against current Gemini docs.
- Codex's other tools (not shell) are not covered.

MIT licensed.
