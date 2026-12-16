const ERROR =
  /\b(?:error|errors|fatal|panic|exception|traceback|failed|failure|assertion|cannot|segfault)\b|✖|✗|✕|\bFAIL\b|\bERR!/i;

export interface PreviewInput {
  tool: string;
  label: string;
  text: string;
  path: string;
}

export function preview({ tool, label, text, path }: PreviewInput): {
  text: string;
  errors: number;
  lines: number;
} {
  const lines = text.split("\n");
  const kb =
    text.length >= 1024
      ? `${(Buffer.byteLength(text) / 1024).toFixed(0)} KB`
      : `${Buffer.byteLength(text)} bytes`;
  const errors = lines.map((l, i) => ({ l, n: i + 1 })).filter((x) => ERROR.test(x.l));
  const out = [
    `[context-saver] ${tool}${label ? ` "${label.slice(0, 80)}"` : ""} returned ${kb} / ${lines.length.toLocaleString("en-US")} lines → saved ${path}`,
  ];
  if (errors.length)
    out.push(
      "",
      `Errors (${errors.length}${errors.length > 10 ? ", first 10 shown" : ""}):`,
      ...errors.slice(0, 10).map((e) => `  L${e.n} ${e.l.trim().slice(0, 160)}`),
    );
  const head = lines.slice(0, 15);
  const tailStart = Math.max(15, lines.length - 25);
  out.push("", "First lines:", ...head.map((l) => `  ${l.slice(0, 200)}`));
  if (tailStart < lines.length)
    out.push(
      ...(tailStart > 15 ? [`  … ${tailStart - 15} lines not shown …`] : []),
      "",
      "Last lines:",
      ...lines.slice(tailStart).map((l) => `  ${l.slice(0, 200)}`),
    );
  out.push(
    "",
    `Dig in: Grep "${errors.length ? "FAIL|Error" : "<pattern>"}" in that file, Read it with offset/limit, or ctx-saver search "<regex>". The file is the complete, unmodified output.`,
  );
  return { text: out.join("\n"), errors: errors.length, lines: lines.length };
}
