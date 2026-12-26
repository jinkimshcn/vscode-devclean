# DevClean Local

Offline developer toolbox for Visual Studio Code. JSON, Base64, URL, JWT decode, UUID, timestamps, regex and text cleanup — all processed locally inside the editor.

**Privacy guarantee:** 100% offline. No telemetry, no analytics, no network requests (`fetch`/HTTP/HTTPS) anywhere in the extension runtime, and no runtime dependencies. An automated static check in the test suite enforces this on every `npm test`.

## Features

| Group | Commands |
| --- | --- |
| JSON | Format (2-space pretty print), Minify, Sort Keys (deep recursive, arrays keep order), Validate (reports line/column on error) |
| Base64 | UTF-8 safe Encode, Decode (standard + URL-safe alphabet, optional padding) |
| URL | Encode (`encodeURIComponent`), Decode (`decodeURIComponent`) |
| JWT | Offline decode of header + payload, ISO-8601 UTC times for `iat`/`exp`/`nbf`, expired / not-yet-valid indicator. **Signature is not verified.** |
| UUID | Generate UUID v4 (`crypto.randomUUID()`) inserted at the cursor |
| Timestamp | Convert Unix epoch (seconds or milliseconds) ↔ ISO-8601 UTC + local time; insert current Unix timestamp (seconds or milliseconds) |
| Text cleaner | Deduplicate lines (keep order), Sort lines A→Z / Z→A, Trim line whitespace, Remove blank lines |
| Regex | Extract matches (opens results in a new editor beside), Find & Replace (supports `$1`, `$<name>`, `$&`, `$$`) |

## How it works

- Run any command from the **Command Palette** (`Ctrl+Shift+P` / `Cmd+Shift+P`, type "DevClean") or right-click in the editor and open the **DevClean Local** submenu.
- Transforms apply to the **selection**. With no selection they apply to the **whole document**. Multiple selections are transformed independently.
- **UUID** and **current timestamp** are inserted at each cursor (replacing the selection if there is one).
- **JSON Validate** shows the result as a notification and in the "DevClean Local" output panel; on error in the whole document the cursor jumps to the error position.
- **JWT Decode** opens the decoded result as an untitled JSON document beside the editor.
- **Timestamp Convert** shows Unix seconds, Unix milliseconds, ISO-8601 UTC and local time in the output panel. Numeric input with absolute value below 1e11 is read as seconds, otherwise as milliseconds. Empty input uses the current time.

## Command reference

| Command ID | Title |
| --- | --- |
| `devclean.json.format` | DevClean: JSON Format (2-space) |
| `devclean.json.minify` | DevClean: JSON Minify |
| `devclean.json.sortKeys` | DevClean: JSON Sort Keys (recursive) |
| `devclean.json.validate` | DevClean: JSON Validate |
| `devclean.base64.encode` | DevClean: Base64 Encode (UTF-8) |
| `devclean.base64.decode` | DevClean: Base64 Decode (UTF-8) |
| `devclean.url.encode` | DevClean: URL Encode |
| `devclean.url.decode` | DevClean: URL Decode |
| `devclean.jwt.decode` | DevClean: JWT Decode (offline, signature not verified) |
| `devclean.uuid.generate` | DevClean: Generate UUID v4 (insert at cursor) |
| `devclean.timestamp.convert` | DevClean: Timestamp Convert (Unix ↔ ISO-8601) |
| `devclean.timestamp.insertNow` | DevClean: Insert Current Unix Timestamp (seconds) |
| `devclean.timestamp.insertNowMs` | DevClean: Insert Current Unix Timestamp (milliseconds) |
| `devclean.text.dedupeLines` | DevClean: Deduplicate Lines (keep order) |
| `devclean.text.sortLinesAsc` | DevClean: Sort Lines A→Z |
| `devclean.text.sortLinesDesc` | DevClean: Sort Lines Z→A |
| `devclean.text.trimLines` | DevClean: Trim Line Whitespace |
| `devclean.text.removeBlankLines` | DevClean: Remove Blank Lines |
| `devclean.regex.extract` | DevClean: Regex Extract Matches |
| `devclean.regex.replace` | DevClean: Regex Find & Replace |

## Install the local package

```bash
code --install-extension devclean-local-0.1.0.vsix
```

Or in VS Code: Extensions view → "..." menu → **Install from VSIX...**

## Development

```bash
npm install
npm run compile   # tsc --noEmit type check + esbuild bundle to dist/extension.js
npm test          # compile + unit tests (node:test) + static offline check
npm run package   # builds devclean-local-0.1.0.vsix locally (does not publish)
```

Requires VS Code ^1.85.0.

## License

MIT — see the LICENSE file included in this package.
