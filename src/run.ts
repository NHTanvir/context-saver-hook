import { spawn } from "node:child_process";
import { loadConfig } from "./config.ts";
import { preview } from "./preview.ts";
import { save } from "./store.ts";

/** Codex: run the original command verbatim (one ordered stream), save the output, print the preview, keep the exit code. */
export function runWrapped(command: string, root: string): Promise<number> {
  const config = loadConfig(root);
  return new Promise((resolve) => {
    const merged = process.platform === "win32" ? `(${command}) 2>&1` : `{ ${command}\n} 2>&1`;
    const child = spawn(
      process.platform === "win32" ? "cmd" : "sh",
      process.platform === "win32" ? ["/d", "/s", "/c", merged] : ["-c", merged],
      { cwd: process.cwd(), stdio: ["inherit", "pipe", "inherit"] },
    );
    const chunks: Buffer[] = [];
    child.stdout.on("data", (c: Buffer) => chunks.push(c));
    child.on("error", () => resolve(127));
    child.on("close", (code, signal) => {
      const text = Buffer.concat(chunks).toString("utf8");
      let shown = text;
      try {
        if (Buffer.byteLength(text) >= config.thresholdBytes) {
          const entry = save(root, "Bash", command, text, false, () => 0);
          shown = preview({ tool: "Bash", label: command, text, path: entry.path }).text;
        }
      } catch {
        shown = text;
      }
      process.stdout.write(shown.endsWith("\n") ? shown : `${shown}\n`);
      resolve(code ?? (signal ? 128 : 1));
    });
  });
}
