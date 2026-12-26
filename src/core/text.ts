import { CoreResult, fail, ok } from "./result";

interface Lines {
  lines: string[];
  eol: string;
  trailingEol: boolean;
}

function splitLines(text: string): Lines {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const normalized = text.replace(/\r\n/g, "\n");
  const trailingEol = normalized.endsWith("\n");
  const lines = normalized.split("\n");
  if (trailingEol) lines.pop();
  return { lines, eol, trailingEol };
}

function joinLines(lines: string[], meta: Lines): string {
  return lines.join(meta.eol) + (meta.trailingEol && lines.length > 0 ? meta.eol : "");
}

/** Remove duplicate lines, keeping the first occurrence and original order. */
export function dedupeLines(text: string): string {
  const meta = splitLines(text);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of meta.lines) {
    if (!seen.has(l)) {
      seen.add(l);
      out.push(l);
    }
  }
  return joinLines(out, meta);
}

export function sortLines(text: string, direction: "asc" | "desc" = "asc"): string {
  const meta = splitLines(text);
  const sorted = [...meta.lines].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "variant" }));
  if (direction === "desc") sorted.reverse();
  return joinLines(sorted, meta);
}

/** Trim leading/trailing whitespace on every line. */
export function trimLines(text: string): string {
  const meta = splitLines(text);
  return joinLines(meta.lines.map((l) => l.trim()), meta);
}

/** Remove lines that are empty or whitespace-only. */
export function removeBlankLines(text: string): string {
  const meta = splitLines(text);
  return joinLines(meta.lines.filter((l) => l.trim() !== ""), meta);
}

const VALID_FLAGS = /^[dgimsuvy]*$/;

export function normalizeFlags(flags: string, forceGlobal = false): CoreResult<string> {
  const f = flags.trim();
  if (!VALID_FLAGS.test(f)) return fail(`Invalid regex flags ${JSON.stringify(f)} (allowed: d g i m s u v y)`);
  if (new Set(f).size !== f.length) return fail("Duplicate regex flags");
  if (f.includes("u") && f.includes("v")) return fail("Flags 'u' and 'v' cannot be combined");
  let out = f;
  if (forceGlobal && !out.includes("g")) out += "g";
  return ok(out);
}

export function compileRegex(pattern: string, flags: string): CoreResult<RegExp> {
  try {
    return ok(new RegExp(pattern, flags));
  } catch (e) {
    return fail(`Invalid regular expression: ${(e as Error).message}`);
  }
}

export interface ExtractResult {
  matches: string[];
  count: number;
}

/** Extract all matches (global by default). Each match is the full match text. */
export function regexExtract(text: string, pattern: string, flags = ""): CoreResult<ExtractResult> {
  if (pattern === "") return fail("Pattern is empty");
  const f = normalizeFlags(flags, true);
  if (!f.ok) return f;
  const re = compileRegex(pattern, f.value);
  if (!re.ok) return re;
  const matches: string[] = [];
  for (const m of text.matchAll(re.value)) {
    matches.push(m[0]);
    if (matches.length >= 100000) break;
  }
  return ok({ matches, count: matches.length });
}

export interface ReplaceResult {
  text: string;
  count: number;
}

/** Find & replace (all occurrences by default). Replacement supports $1, $<name>, $&, $$ */
export function regexReplace(text: string, pattern: string, replacement: string, flags = ""): CoreResult<ReplaceResult> {
  if (pattern === "") return fail("Pattern is empty");
  const f = normalizeFlags(flags, true);
  if (!f.ok) return f;
  const re = compileRegex(pattern, f.value);
  if (!re.ok) return re;
  let count = 0;
  for (const _ of text.matchAll(re.value)) {
    count++;
    if (count >= 1000000) break;
  }
  return ok({ text: text.replace(re.value, replacement), count });
}
