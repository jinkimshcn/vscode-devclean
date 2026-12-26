import { CoreResult, fail, ok } from "./result";

export interface JsonValidationOk {
  ok: true;
  rootType: "object" | "array" | "string" | "number" | "boolean" | "null";
  keyCount?: number;
  itemCount?: number;
}
export interface JsonValidationError {
  ok: false;
  error: string;
  line: number;
  column: number;
  position: number;
}
export type JsonValidation = JsonValidationOk | JsonValidationError;

/** Convert a 0-based offset into 1-based line/column. */
export function offsetToLineColumn(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let column = 1;
  const end = Math.min(Math.max(offset, 0), text.length);
  for (let i = 0; i < end; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      column = 1;
    } else {
      column++;
    }
  }
  return { line, column };
}

class JsonSyntaxError extends Error {
  constructor(message: string, readonly position: number) {
    super(message);
  }
}

/**
 * Strict RFC 8259 validator that reports the exact error offset.
 * (Native JSON.parse messages omit positions on some engines, so we locate errors ourselves.)
 */
class JsonScanner {
  private i = 0;
  constructor(private readonly s: string) {}

  validate(): void {
    this.skipWs();
    if (this.i >= this.s.length) throw new JsonSyntaxError("Unexpected end of JSON input", this.i);
    this.value(0);
    this.skipWs();
    if (this.i < this.s.length) {
      throw new JsonSyntaxError(`Unexpected non-whitespace character ${JSON.stringify(this.s[this.i])} after JSON`, this.i);
    }
  }

  private skipWs(): void {
    while (this.i < this.s.length) {
      const c = this.s.charCodeAt(this.i);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) this.i++;
      else break;
    }
  }

  private value(depth: number): void {
    if (depth > 1000) throw new JsonSyntaxError("Maximum nesting depth exceeded", this.i);
    if (this.i >= this.s.length) throw new JsonSyntaxError("Unexpected end of JSON input", this.i);
    const ch = this.s[this.i];
    switch (ch) {
      case "{": return this.object(depth);
      case "[": return this.array(depth);
      case '"': return this.string();
      case "t": return this.literal("true");
      case "f": return this.literal("false");
      case "n": return this.literal("null");
      default:
        if (ch === "-" || (ch >= "0" && ch <= "9")) return this.number();
        throw new JsonSyntaxError(`Unexpected token ${JSON.stringify(ch)}`, this.i);
    }
  }

  private object(depth: number): void {
    this.i++; // {
    this.skipWs();
    if (this.s[this.i] === "}") { this.i++; return; }
    for (;;) {
      this.skipWs();
      if (this.i >= this.s.length) throw new JsonSyntaxError("Unexpected end of JSON input", this.i);
      if (this.s[this.i] !== '"') {
        throw new JsonSyntaxError(`Expected property name or '}' but found ${JSON.stringify(this.s[this.i])}`, this.i);
      }
      this.string();
      this.skipWs();
      if (this.s[this.i] !== ":") {
        if (this.i >= this.s.length) throw new JsonSyntaxError("Unexpected end of JSON input", this.i);
        throw new JsonSyntaxError(`Expected ':' after property name but found ${JSON.stringify(this.s[this.i])}`, this.i);
      }
      this.i++;
      this.skipWs();
      this.value(depth + 1);
      this.skipWs();
      const c = this.s[this.i];
      if (c === ",") {
        this.i++;
        this.skipWs();
        if (this.s[this.i] === "}") throw new JsonSyntaxError("Trailing comma is not allowed in JSON", this.i);
        continue;
      }
      if (c === "}") { this.i++; return; }
      if (this.i >= this.s.length) throw new JsonSyntaxError("Unexpected end of JSON input", this.i);
      throw new JsonSyntaxError(`Expected ',' or '}' after property value but found ${JSON.stringify(c)}`, this.i);
    }
  }

  private array(depth: number): void {
    this.i++; // [
    this.skipWs();
    if (this.s[this.i] === "]") { this.i++; return; }
    for (;;) {
      this.skipWs();
      if (this.s[this.i] === "]") throw new JsonSyntaxError("Trailing comma is not allowed in JSON", this.i);
      this.value(depth + 1);
      this.skipWs();
      const c = this.s[this.i];
      if (c === ",") { this.i++; continue; }
      if (c === "]") { this.i++; return; }
      if (this.i >= this.s.length) throw new JsonSyntaxError("Unexpected end of JSON input", this.i);
      throw new JsonSyntaxError(`Expected ',' or ']' after array element but found ${JSON.stringify(c)}`, this.i);
    }
  }

  private string(): void {
    this.i++; // opening quote
    for (;;) {
      if (this.i >= this.s.length) throw new JsonSyntaxError("Unterminated string in JSON", this.i);
      const c = this.s.charCodeAt(this.i);
      if (c === 0x22) { this.i++; return; }
      if (c < 0x20) throw new JsonSyntaxError("Bad control character in string literal", this.i);
      if (c === 0x5c) {
        const e = this.s[this.i + 1];
        if (e === undefined) throw new JsonSyntaxError("Unterminated string in JSON", this.s.length);
        if ('"\\/bfnrt'.includes(e)) { this.i += 2; continue; }
        if (e === "u") {
          const hex = this.s.slice(this.i + 2, this.i + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new JsonSyntaxError("Invalid Unicode escape in string", this.i);
          this.i += 6;
          continue;
        }
        throw new JsonSyntaxError(`Invalid escape \\ ${e} in string`.replace("\\ ", "\\"), this.i);
      }
      this.i++;
    }
  }

  private number(): void {
    const start = this.i;
    if (this.s[this.i] === "-") this.i++;
    if (this.s[this.i] === "0") {
      this.i++;
    } else if (this.s[this.i] >= "1" && this.s[this.i] <= "9") {
      while (this.s[this.i] >= "0" && this.s[this.i] <= "9") this.i++;
    } else {
      throw new JsonSyntaxError("Invalid number", start);
    }
    if (this.s[this.i] === ".") {
      this.i++;
      if (!(this.s[this.i] >= "0" && this.s[this.i] <= "9")) throw new JsonSyntaxError("Invalid number: expected digit after '.'", this.i);
      while (this.s[this.i] >= "0" && this.s[this.i] <= "9") this.i++;
    }
    if (this.s[this.i] === "e" || this.s[this.i] === "E") {
      this.i++;
      if (this.s[this.i] === "+" || this.s[this.i] === "-") this.i++;
      if (!(this.s[this.i] >= "0" && this.s[this.i] <= "9")) throw new JsonSyntaxError("Invalid number: expected exponent digits", this.i);
      while (this.s[this.i] >= "0" && this.s[this.i] <= "9") this.i++;
    }
  }

  private literal(word: string): void {
    if (this.s.startsWith(word, this.i)) { this.i += word.length; return; }
    throw new JsonSyntaxError(`Unexpected token ${JSON.stringify(this.s[this.i])}`, this.i);
  }
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function validateJson(input: string): JsonValidation {
  const text = stripBom(input);
  try {
    new JsonScanner(text).validate();
  } catch (e) {
    if (e instanceof JsonSyntaxError) {
      const { line, column } = offsetToLineColumn(text, e.position);
      return { ok: false, error: e.message, line, column, position: e.position };
    }
    throw e;
  }
  const parsed = JSON.parse(text);
  const rootType = parsed === null ? "null" : Array.isArray(parsed) ? "array" : (typeof parsed as JsonValidationOk["rootType"]);
  const result: JsonValidationOk = { ok: true, rootType };
  if (rootType === "object") result.keyCount = Object.keys(parsed).length;
  if (rootType === "array") result.itemCount = (parsed as unknown[]).length;
  return result;
}

function parseOrError(input: string): CoreResult<unknown> {
  const v = validateJson(input);
  if (!v.ok) return fail(`Invalid JSON at line ${v.line}, column ${v.column}: ${v.error}`, v.line, v.column);
  return ok(JSON.parse(stripBom(input)));
}

/** Pretty-print with 2-space indentation. */
export function formatJson(input: string): CoreResult {
  const p = parseOrError(input);
  if (!p.ok) return p;
  return ok(JSON.stringify(p.value, null, 2));
}

export function minifyJson(input: string): CoreResult {
  const p = parseOrError(input);
  if (!p.ok) return p;
  return ok(JSON.stringify(p.value));
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value !== null && typeof value === "object") {
    const src = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(src).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      // defineProperty keeps a literal "__proto__" key as data instead of mutating the prototype.
      Object.defineProperty(out, key, { value: sortDeep(src[key]), enumerable: true, writable: true, configurable: true });
    }
    return out;
  }
  return value;
}

/** Recursively sort object keys (arrays keep their order). Output is pretty-printed by default. */
export function sortJsonKeys(input: string, pretty = true): CoreResult {
  const p = parseOrError(input);
  if (!p.ok) return p;
  const sorted = sortDeep(p.value);
  return ok(pretty ? JSON.stringify(sorted, null, 2) : JSON.stringify(sorted));
}

export function formatValidation(v: JsonValidation): string {
  if (v.ok) {
    const extra =
      v.keyCount !== undefined ? `, ${v.keyCount} top-level key(s)` :
      v.itemCount !== undefined ? `, ${v.itemCount} item(s)` : "";
    return `Valid JSON (root: ${v.rootType}${extra})`;
  }
  return `Invalid JSON at line ${v.line}, column ${v.column}: ${v.error}`;
}
