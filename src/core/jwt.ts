import { CoreResult, fail, ok } from "./result";

export interface JwtTimeClaim {
  claim: "iat" | "exp" | "nbf";
  raw: unknown;
  epochSeconds?: number;
  isoUtc?: string;
  note?: string;
}

export interface JwtDecoded {
  header: unknown;
  payload: unknown;
  signature: { present: boolean; length: number; verified: false };
  times: JwtTimeClaim[];
  expired: boolean | null;
  notYetValid: boolean | null;
  warnings: string[];
  notice: string;
}

export const JWT_SIGNATURE_NOTICE =
  "Signature NOT verified: this is an offline decode only. Do not trust these claims for authentication or authorization.";

function decodeSegment(segment: string, name: string): CoreResult<unknown> {
  if (!/^[A-Za-z0-9_-]*$/.test(segment)) return fail(`JWT ${name} is not valid Base64URL`);
  if (segment.length % 4 === 1) return fail(`JWT ${name} has an invalid Base64URL length`);
  const buf = Buffer.from(segment.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return fail(`JWT ${name} is not valid UTF-8`);
  }
  try {
    return ok(JSON.parse(text));
  } catch (e) {
    return fail(`JWT ${name} is not valid JSON: ${(e as Error).message}`);
  }
}

function timeClaim(claim: JwtTimeClaim["claim"], payload: Record<string, unknown>): JwtTimeClaim | undefined {
  if (!(claim in payload)) return undefined;
  const raw = payload[claim];
  const num = typeof raw === "number" ? raw : typeof raw === "string" && /^-?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw) : NaN;
  if (!Number.isFinite(num)) return { claim, raw, note: "Not a numeric Unix timestamp" };
  const ms = num * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return { claim, raw, note: "Out of representable date range" };
  const out: JwtTimeClaim = { claim, raw, epochSeconds: num, isoUtc: d.toISOString() };
  if (typeof raw === "string") out.note = "Numeric string";
  return out;
}

/** Decode a JWT without verifying its signature. `now` is injectable for tests. */
export function decodeJwt(input: string, now: Date = new Date()): CoreResult<JwtDecoded> {
  let token = input.trim();
  for (let k = 0; k < 3; k++) {
    if ((token.startsWith('"') && token.endsWith('"') && token.length >= 2) || (token.startsWith("'") && token.endsWith("'") && token.length >= 2)) {
      token = token.slice(1, -1).trim();
    }
    token = token.replace(/^Bearer\s+/i, "").trim();
  }
  if (!token) return fail("Input is empty");
  const parts = token.split(".");
  if (parts.length !== 3 && parts.length !== 5) {
    return fail(`Not a JWT: expected 3 dot-separated parts (got ${parts.length})`);
  }
  const warnings: string[] = [];
  if (parts.length === 5) warnings.push("Token has 5 parts (JWE). Only the protected header is decoded; encrypted content cannot be read.");
  const h = decodeSegment(parts[0], "header");
  if (!h.ok) return h;
  const result: JwtDecoded = {
    header: h.value,
    payload: null,
    signature: { present: parts.length === 3 && parts[2].length > 0, length: parts.length === 3 ? parts[2].length : 0, verified: false },
    times: [],
    expired: null,
    notYetValid: null,
    warnings,
    notice: JWT_SIGNATURE_NOTICE,
  };
  if (parts.length === 5) return ok(result);
  const p = decodeSegment(parts[1], "payload");
  if (!p.ok) return p;
  result.payload = p.value;
  if (parts[2].length === 0) warnings.push("Signature part is empty (unsecured JWT, alg=none).");
  if (p.value !== null && typeof p.value === "object" && !Array.isArray(p.value)) {
    const payload = p.value as Record<string, unknown>;
    for (const c of ["iat", "exp", "nbf"] as const) {
      const t = timeClaim(c, payload);
      if (t) result.times.push(t);
    }
    const nowSec = now.getTime() / 1000;
    const exp = result.times.find((t) => t.claim === "exp")?.epochSeconds;
    const nbf = result.times.find((t) => t.claim === "nbf")?.epochSeconds;
    if (exp !== undefined) result.expired = nowSec >= exp;
    if (nbf !== undefined) result.notYetValid = nowSec < nbf;
  } else {
    warnings.push("Payload is not a JSON object.");
  }
  return ok(result);
}

export function formatJwt(d: JwtDecoded): string {
  const view = {
    header: d.header,
    payload: d.payload,
    signature: d.signature,
    timeClaims: d.times,
    expired: d.expired,
    notYetValid: d.notYetValid,
    warnings: d.warnings,
    notice: d.notice,
  };
  return JSON.stringify(view, null, 2);
}
