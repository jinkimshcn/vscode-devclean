import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatJson, minifyJson, sortJsonKeys, validateJson, formatValidation,
  base64Encode, base64Decode,
  urlEncode, urlDecode,
  decodeJwt, formatJwt, JWT_SIGNATURE_NOTICE,
  generateUuidV4, generateUuids, isUuidV4,
  convertTimestamp, currentUnixTimestamp, formatTimestamp,
  dedupeLines, sortLines, trimLines, removeBlankLines, regexExtract, regexReplace, normalizeFlags,
} from "../src/core";

function val<T>(r: { ok: true; value: T } | { ok: false; error: string }): T {
  assert.equal(r.ok, true, r.ok ? "" : `expected ok, got error: ${(r as { error: string }).error}`);
  return (r as { ok: true; value: T }).value;
}

// ---------------- JSON ----------------
test("JSON format pretty prints with 2 spaces and keeps Unicode", () => {
  assert.equal(val(formatJson('{"b":1,"a":[true,null,"한글😀"]}')), '{\n  "b": 1,\n  "a": [\n    true,\n    null,\n    "한글😀"\n  ]\n}');
});

test("JSON minify removes insignificant whitespace", () => {
  assert.equal(val(minifyJson('{ "a" : [ 1, 2 ],\n "b": "x y" }')), '{"a":[1,2],"b":"x y"}');
});

test("JSON sort keys is deep and recursive, arrays keep order", () => {
  const out = val(sortJsonKeys('{"b":{"z":1,"a":{"y":2,"x":3}},"a":[{"d":1,"c":2},3]}'));
  assert.equal(out, JSON.stringify({ a: [{ c: 2, d: 1 }, 3], b: { a: { x: 3, y: 2 }, z: 1 } }, null, 2));
  assert.equal(val(sortJsonKeys('{"b":1,"a":2}', false)), '{"a":2,"b":1}');
});

test("JSON sort keys preserves __proto__ key as data", () => {
  const out = val(sortJsonKeys('{"b":1,"__proto__":{"polluted":true}}', false));
  assert.ok(out.includes('"__proto__"'));
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test("JSON validate returns structured ok result", () => {
  const v = validateJson('{"a":1,"b":2}');
  assert.deepEqual(v, { ok: true, rootType: "object", keyCount: 2 });
  assert.deepEqual(validateJson("[1,2,3]"), { ok: true, rootType: "array", itemCount: 3 });
  assert.deepEqual(validateJson('"str"'), { ok: true, rootType: "string" });
  assert.deepEqual(validateJson("\uFEFF{\"bom\":true}"), { ok: true, rootType: "object", keyCount: 1 });
  assert.match(formatValidation(v), /^Valid JSON/);
});

test("JSON validate reports line/column for errors", () => {
  const v = validateJson('{\n  "a": 1,\n  "b": \n}');
  assert.equal(v.ok, false);
  if (!v.ok) {
    assert.equal(v.line, 4);
    assert.equal(v.column, 1);
    assert.match(formatValidation(v), /line 4, column 1/);
  }
  const cases: [string, number, number][] = [
    ["[1,2", 1, 5],
    ['{"a":1} x', 1, 9],
    ["", 1, 1],
    ["   ", 1, 4],
    ['{"a" 1}', 1, 6],
    ["[1,]", 1, 4],
    ['{"a":1,}', 1, 8],
    ["01", 1, 2],
    ['"abc', 1, 5],
    ["{'a':1}", 1, 2],
    ['"\\x"', 1, 2],
    ["tru", 1, 1],
    [String.raw`{"a":"\u12"}`, 1, 7],
  ];
  for (const [src, line, column] of cases) {
    const r = validateJson(src);
    assert.equal(r.ok, false, `should fail: ${JSON.stringify(src)}`);
    if (!r.ok) {
      assert.equal(r.line, line, `line for ${JSON.stringify(src)}: ${r.error}`);
      assert.equal(r.column, column, `column for ${JSON.stringify(src)}: ${r.error}`);
    }
  }
});

test("JSON transforms return errors instead of throwing on invalid input", () => {
  for (const fn of [formatJson, minifyJson, sortJsonKeys]) {
    const r = fn("{bad");
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.match(r.error, /Invalid JSON at line 1, column/);
      assert.equal(r.line, 1);
    }
  }
});

// ---------------- Base64 ----------------
test("Base64 UTF-8 round trip with Korean, Japanese, emoji", () => {
  const samples = ["hello", "안녕하세요", "こんにちは世界", "😀🚀", "mixed 한글 😀 \n\t", ""];
  for (const s of samples) {
    const enc = val(base64Encode(s));
    assert.equal(val(base64Decode(enc)), s);
  }
  assert.equal(val(base64Encode("안녕")), "7JWI64WV");
  assert.equal(val(base64Encode("😀")), "8J+YgA==");
});

test("Base64 decode accepts URL-safe alphabet, missing padding and whitespace", () => {
  assert.equal(val(base64Decode("8J-YgA")), "😀");
  assert.equal(val(base64Decode("7JWI\n64WV")), "안녕");
  assert.equal(val(base64Decode("aGVsbG8=")), "hello");
});

test("Base64 decode rejects invalid input", () => {
  for (const bad of ["!!!!", "a", "abc$def", "8J+YgA===", "/w=="]) {
    const r = base64Decode(bad);
    assert.equal(r.ok, false, `should reject ${bad}`);
  }
  assert.equal(val(base64Decode("")), "");
});

// ---------------- URL ----------------
test("URL encode/decode round trip and reserved characters", () => {
  assert.equal(val(urlEncode("a b&c=d/한글?😀")), "a%20b%26c%3Dd%2F%ED%95%9C%EA%B8%80%3F%F0%9F%98%80");
  assert.equal(val(urlDecode("a%20b%26c%3Dd%2F%ED%95%9C%EA%B8%80%3F%F0%9F%98%80")), "a b&c=d/한글?😀");
  assert.equal(val(urlEncode("!'()*")), "!'()*");
  const s = "키=값 & 100%";
  assert.equal(val(urlDecode(val(urlEncode(s)))), s);
});

test("URL decode/encode reject malformed input", () => {
  assert.equal(urlDecode("%E0%A4%A").ok, false);
  assert.equal(urlDecode("%ZZ").ok, false);
  assert.equal(urlDecode("%").ok, false);
  assert.equal(urlEncode("\uD800").ok, false);
});

// ---------------- JWT ----------------
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
function makeJwt(header: unknown, payload: unknown, sig = "c2ln"): string {
  return `${b64u(header)}.${b64u(payload)}.${sig}`;
}

test("JWT decode returns header, payload, ISO times and expiry state", () => {
  const token = makeJwt({ alg: "HS256", typ: "JWT" }, { sub: "사용자😀", iat: 1700000000, exp: 1700003600, nbf: 1700000000 });
  const before = val(decodeJwt(token, new Date(1700001000 * 1000)));
  assert.deepEqual(before.header, { alg: "HS256", typ: "JWT" });
  assert.equal((before.payload as { sub: string }).sub, "사용자😀");
  assert.equal(before.expired, false);
  assert.equal(before.notYetValid, false);
  const exp = before.times.find((t) => t.claim === "exp");
  assert.equal(exp?.isoUtc, "2023-11-14T23:13:20.000Z");
  assert.equal(before.times.find((t) => t.claim === "iat")?.isoUtc, "2023-11-14T22:13:20.000Z");
  assert.equal(before.signature.verified, false);
  assert.equal(before.notice, JWT_SIGNATURE_NOTICE);

  const after = val(decodeJwt(token, new Date(1700003600 * 1000)));
  assert.equal(after.expired, true);
  const early = val(decodeJwt(token, new Date(1699999999 * 1000)));
  assert.equal(early.notYetValid, true);
  const formatted = JSON.parse(formatJwt(after));
  assert.equal(formatted.expired, true);
  assert.match(formatted.notice, /NOT verified/);
});

test("JWT decode tolerates Bearer prefix and quotes; handles missing time claims", () => {
  const token = makeJwt({ alg: "none" }, { hello: "world" }, "");
  const r = val(decodeJwt(`  "Bearer ${token}"  `));
  assert.equal(r.expired, null);
  assert.equal(r.signature.present, false);
  assert.ok(r.warnings.some((w) => /alg=none/.test(w)));
});

test("JWT decode reports non-numeric time claims", () => {
  const r = val(decodeJwt(makeJwt({ alg: "HS256" }, { exp: "soon" })));
  assert.equal(r.times[0].note, "Not a numeric Unix timestamp");
  assert.equal(r.expired, null);
});

test("JWT decode rejects malformed tokens", () => {
  for (const bad of ["", "abc", "a.b", "a.b.c.d", "!!!.eyJhIjoxfQ.sig", `${b64u({ alg: "x" })}.bm90anNvbg.sig`]) {
    assert.equal(decodeJwt(bad).ok, false, `should reject ${JSON.stringify(bad)}`);
  }
});

// ---------------- UUID ----------------
test("UUID v4 generation format and uniqueness", () => {
  const ids = generateUuids(500);
  assert.equal(ids.length, 500);
  for (const id of ids) assert.ok(isUuidV4(id), id);
  assert.equal(new Set(ids).size, 500);
  assert.ok(isUuidV4(generateUuidV4()));
  assert.equal(isUuidV4("not-a-uuid"), false);
  assert.equal(generateUuids(0).length, 1);
});

// ---------------- Timestamp ----------------
test("Timestamp converts Unix seconds and milliseconds", () => {
  const s = val(convertTimestamp("1700000000"));
  assert.equal(s.inputKind, "unix-seconds");
  assert.equal(s.isoUtc, "2023-11-14T22:13:20.000Z");
  assert.equal(s.unixMilliseconds, 1700000000000);
  const ms = val(convertTimestamp("1700000000123"));
  assert.equal(ms.inputKind, "unix-milliseconds");
  assert.equal(ms.isoUtc, "2023-11-14T22:13:20.123Z");
  assert.equal(ms.unixSeconds, 1700000000);
  const neg = val(convertTimestamp("-1"));
  assert.equal(neg.isoUtc, "1969-12-31T23:59:59.000Z");
  assert.match(s.local, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}$/);
  assert.match(formatTimestamp(s), /ISO-8601 UTC/);
});

test("Timestamp converts ISO-8601 strings back to epoch", () => {
  const a = val(convertTimestamp("2023-11-14T22:13:20Z"));
  assert.equal(a.inputKind, "date-string");
  assert.equal(a.unixSeconds, 1700000000);
  const b = val(convertTimestamp("2023-11-15T07:13:20+09:00"));
  assert.equal(b.unixMilliseconds, 1700000000000);
  const c = val(convertTimestamp("2023-11-14"));
  assert.equal(c.isoUtc, "2023-11-14T00:00:00.000Z");
});

test("Timestamp empty input uses current time; invalid input errors", () => {
  const now = new Date("2026-12-26T05:00:00Z");
  const r = val(convertTimestamp("", now));
  assert.equal(r.inputKind, "now");
  assert.equal(r.isoUtc, "2026-12-26T05:00:00.000Z");
  assert.equal(currentUnixTimestamp("seconds", now), "1798261200");
  assert.equal(currentUnixTimestamp("milliseconds", now), "1798261200000");
  for (const bad of ["hello", "12abc", "2026-13-45", "NaN"]) {
    assert.equal(convertTimestamp(bad).ok, false, `should reject ${bad}`);
  }
});

// ---------------- Text cleaner ----------------
test("Deduplicate lines preserves order and first occurrence", () => {
  assert.equal(dedupeLines("b\na\nb\nc\na"), "b\na\nc");
  assert.equal(dedupeLines("x\nx\n"), "x\n");
  assert.equal(dedupeLines("한글\r\n한글\r\n日本"), "한글\r\n日本");
  assert.equal(dedupeLines("A\na"), "A\na");
});

test("Sort lines ascending and descending", () => {
  assert.equal(sortLines("banana\napple\nCherry", "asc"), "apple\nbanana\nCherry");
  assert.equal(sortLines("banana\napple\nCherry", "desc"), "Cherry\nbanana\napple");
  assert.equal(sortLines("b\na\n", "asc"), "a\nb\n");
});

test("Trim line whitespace and remove blank lines", () => {
  assert.equal(trimLines("  a  \n\tb\t\n   "), "a\nb\n");
  assert.equal(removeBlankLines("a\n\n  \nb\n"), "a\nb\n");
  assert.equal(removeBlankLines("a\r\n\r\nb"), "a\r\nb");
});

test("Regex extract matches (global by default) with Unicode flag", () => {
  const r = val(regexExtract("id=12 id=345 x", "\\d+"));
  assert.deepEqual(r.matches, ["12", "345"]);
  assert.equal(r.count, 2);
  const u = val(regexExtract("😀a😀", "😀", "u"));
  assert.equal(u.count, 2);
  const ci = val(regexExtract("Ab ab AB", "ab", "i"));
  assert.equal(ci.count, 3);
  assert.equal(val(regexExtract("none", "\\d")).count, 0);
});

test("Regex find & replace supports capture groups", () => {
  const r = val(regexReplace("2026-12-26 and 2027-01-01", "(\\d{4})-(\\d{2})-(\\d{2})", "$3/$2/$1"));
  assert.equal(r.text, "26/12/2026 and 01/01/2027");
  assert.equal(r.count, 2);
  const named = val(regexReplace("hello world", "(?<w>\\w+)", "[$<w>]"));
  assert.equal(named.text, "[hello] [world]");
  const del = val(regexReplace("a1b2", "\\d", ""));
  assert.equal(del.text, "ab");
});

test("Regex errors are reported, not thrown", () => {
  assert.equal(regexExtract("x", "(", "").ok, false);
  assert.equal(regexReplace("x", "[", "y").ok, false);
  assert.equal(regexExtract("x", "", "").ok, false);
  assert.equal(regexExtract("x", "a", "q").ok, false);
  assert.equal(normalizeFlags("gg").ok, false);
  assert.equal(normalizeFlags("uv").ok, false);
  assert.equal(val(normalizeFlags("i", true)), "ig");
});

test("Zero-length regex matches terminate", () => {
  const r = val(regexExtract("abc", "x*", ""));
  assert.ok(r.count >= 1);
});
