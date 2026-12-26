import { CoreResult, fail, ok } from "./result";

export interface TimestampInfo {
  inputKind: "unix-seconds" | "unix-milliseconds" | "date-string" | "now";
  unixSeconds: number;
  unixMilliseconds: number;
  isoUtc: string;
  local: string;
  localTimeZone: string;
}

function pad(n: number, w = 2): string {
  return String(Math.abs(n)).padStart(w, "0");
}

export function formatLocal(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}` +
    `${sign}${pad(Math.trunc(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`
  );
}

function localZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "local";
  } catch {
    return "local";
  }
}

function build(d: Date, kind: TimestampInfo["inputKind"]): TimestampInfo {
  const ms = d.getTime();
  return {
    inputKind: kind,
    unixSeconds: Math.floor(ms / 1000),
    unixMilliseconds: ms,
    isoUtc: d.toISOString(),
    local: formatLocal(d),
    localTimeZone: localZone(),
  };
}

/**
 * Convert a Unix epoch (seconds if |n| < 1e11, otherwise milliseconds; fractional seconds allowed)
 * or a date string (ISO-8601 etc.) into epoch + ISO UTC + local time.
 */
export function convertTimestamp(input: string, now: Date = new Date()): CoreResult<TimestampInfo> {
  const s = input.trim().replace(/^["'`]|["'`]$/g, "").trim();
  if (!s) return ok(build(now, "now"));
  if (/^[+-]?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    const isMs = Math.abs(n) >= 1e11;
    const ms = isMs ? n : n * 1000;
    const d = new Date(Math.round(ms));
    if (Number.isNaN(d.getTime())) return fail("Timestamp is out of the representable date range");
    return ok(build(d, isMs ? "unix-milliseconds" : "unix-seconds"));
  }
  // Only accept strings that look like dates to avoid Date.parse quirks.
  if (!/^\d{4}[-/]\d{1,2}[-/]\d{1,2}([T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i.test(s) &&
      !/^[A-Za-z]{3},? /.test(s)) {
    return fail("Unrecognized timestamp. Enter Unix seconds/milliseconds or an ISO-8601 date such as 2026-12-26T05:00:00Z");
  }
  const t = Date.parse(s.replace(/\//g, "-"));
  if (Number.isNaN(t)) return fail("Invalid date string");
  return ok(build(new Date(t), "date-string"));
}

export function currentUnixTimestamp(unit: "seconds" | "milliseconds" = "seconds", now: Date = new Date()): string {
  return unit === "seconds" ? String(Math.floor(now.getTime() / 1000)) : String(now.getTime());
}

export function formatTimestamp(t: TimestampInfo): string {
  return [
    `Input interpreted as: ${t.inputKind}`,
    `Unix seconds:       ${t.unixSeconds}`,
    `Unix milliseconds:  ${t.unixMilliseconds}`,
    `ISO-8601 UTC:       ${t.isoUtc}`,
    `Local (${t.localTimeZone}): ${t.local}`,
  ].join("\n");
}
