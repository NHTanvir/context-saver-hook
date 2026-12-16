export interface Captured {
  text: string;
  json: boolean;
}

const blocks = (v: unknown): string | null =>
  Array.isArray(v) && v.every((b) => typeof b === "object" && b !== null && "text" in b)
    ? (v as { text: string }[]).map((b) => b.text).join("\n")
    : null;

/** The output text of a tool response, whatever shape the tool uses. */
export function capture(response: unknown): Captured | null {
  if (typeof response === "string") return { text: response, json: false };
  const b = blocks(response);
  if (b !== null) return { text: b, json: false };
  if (typeof response === "object" && response !== null) {
    const r = response as Record<string, unknown>;
    if (typeof r.stdout === "string" || typeof r.stderr === "string")
      return { text: [r.stdout, r.stderr].filter((x) => typeof x === "string" && x).join("\n"), json: false };
    for (const key of ["content", "result", "output", "llmContent", "text"]) {
      if (typeof r[key] === "string") return { text: r[key] as string, json: false };
      const inner = blocks(r[key]);
      if (inner !== null) return { text: inner, json: false };
    }
    return { text: JSON.stringify(response, null, 2), json: true };
  }
  return null;
}

/** Put the preview where the original text was, keeping the response's own shape. */
export function replace(response: unknown, preview: string): unknown {
  if (typeof response === "string") return preview;
  if (blocks(response) !== null) return [{ type: "text", text: preview }];
  const r = { ...(response as Record<string, unknown>) };
  if (typeof r.stdout === "string" || typeof r.stderr === "string") {
    r.stdout = preview;
    r.stderr = "";
    return r;
  }
  for (const key of ["content", "result", "output", "llmContent", "text"]) {
    if (typeof r[key] === "string") {
      r[key] = preview;
      return r;
    }
    if (blocks(r[key]) !== null) {
      r[key] = [{ type: "text", text: preview }];
      return r;
    }
  }
  const biggest = Object.entries(r)
    .filter(([, v]) => typeof v === "string")
    .sort((a, b) => (b[1] as string).length - (a[1] as string).length)[0];
  if (biggest) r[biggest[0]] = preview;
  else return { result: preview };
  return r;
}
