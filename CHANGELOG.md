# Changelog

All notable changes to **DevClean Local** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-26

### Added
- **Initial offline-first release** of DevClean Local (100% local execution, zero telemetry, zero external network requests).
- **20 editor commands** available via the Command Palette and the **DevClean Local** editor context submenu:
  - **JSON:** Format, Minify, Sort Keys (recursive), and Validate (with line/column error reporting).
  - **Base64:** UTF-8 safe Encode and Decode.
  - **URL:** Encode (`encodeURIComponent`) and Decode (`decodeURIComponent`).
  - **JWT:** Offline Decode (header, payload, human-readable `iat`/`exp`/`nbf` timestamps, and offline signature notice).
  - **UUID:** Generate UUID v4 at cursor.
  - **Timestamp:** Convert Unix epoch (seconds/milliseconds) to ISO-8601 UTC and local time, plus insert current Unix timestamp (seconds or milliseconds).
  - **Regex & Text Cleaner:** Deduplicate Lines, Sort Lines (A–Z / Z–A), Trim Line Whitespace, Remove Blank Lines, Regex Extract Matches, and Regex Find & Replace.
- Automated unit and static offline-compliance test suite (`npm test`).
