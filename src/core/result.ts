/** Shared result type for pure core transforms. */
export type CoreResult<T = string> =
  | { ok: true; value: T }
  | { ok: false; error: string; line?: number; column?: number };

export function ok<T>(value: T): CoreResult<T> {
  return { ok: true, value };
}

export function fail<T = string>(error: string, line?: number, column?: number): CoreResult<T> {
  return line === undefined ? { ok: false, error } : { ok: false, error, line, column };
}
