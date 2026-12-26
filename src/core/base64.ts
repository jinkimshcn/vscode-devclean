import { CoreResult, fail, ok } from "./result";

/** UTF-8 safe Base64 encode. */
export function base64Encode(input: string): CoreResult {
  return ok(Buffer.from(input, "utf8").toString("base64"));
}

/**
 * UTF-8 safe Base64 decode. Accepts standard and URL-safe alphabets, optional padding,
 * and ASCII whitespace/newlines. Rejects invalid characters and invalid UTF-8.
 */
export function base64Decode(input: string): CoreResult {
  let s = input.replace(/\s+/g, "");
  if (s.length === 0) return ok("");
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  const padMatch = /=+$/.exec(s);
  const padding = padMatch ? padMatch[0].length : 0;
  const body = padding ? s.slice(0, -padding) : s;
  if (padding > 2) return fail("Invalid Base64: too much padding");
  if (!/^[A-Za-z0-9+/]*$/.test(body)) {
    const bad = [...body].find((c) => !/[A-Za-z0-9+/]/.test(c));
    return fail(`Invalid Base64 character ${JSON.stringify(bad)}`);
  }
  if (body.length % 4 === 1) return fail("Invalid Base64 length");
  if (padding && (body.length + padding) % 4 !== 0) return fail("Invalid Base64 padding");
  const buf = Buffer.from(body, "base64");
  // Reject non-canonical trailing bits by round-tripping.
  if (buf.toString("base64").replace(/=+$/, "") !== body) return fail("Invalid Base64 data");
  try {
    return ok(new TextDecoder("utf-8", { fatal: true }).decode(buf));
  } catch {
    return fail("Decoded bytes are not valid UTF-8 text");
  }
}
