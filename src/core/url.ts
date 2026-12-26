import { CoreResult, fail, ok } from "./result";

export function urlEncode(input: string): CoreResult {
  try {
    return ok(encodeURIComponent(input));
  } catch (e) {
    return fail(`URL encode failed: ${(e as Error).message} (lone surrogate?)`);
  }
}

export function urlDecode(input: string): CoreResult {
  try {
    return ok(decodeURIComponent(input));
  } catch {
    return fail("Invalid URL-encoded input (malformed % escape or invalid UTF-8 sequence)");
  }
}
