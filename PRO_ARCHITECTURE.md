# DevClean Local — Pro Architecture & Release Design

Status: **design only**. The current build (`devclean-local-0.1.0.vsix`) is the Free tier: every command runs 100% offline and the runtime makes zero network calls. Nothing in this document has been implemented, published, or deployed.

---

## 1. Goals and constraints

| Constraint | Rule |
| --- | --- |
| Free tier privacy | Free commands never touch the network, even after Pro code is added. |
| Opt-in only | Network access happens only when the user explicitly runs a Pro command that needs license verification (activate / refresh). |
| No license server of our own | Use Gumroad's public license verification endpoint. |
| Secrets stay secret | License keys are stored only in VS Code `SecretStorage`, never in `settings.json`, logs, or telemetry. |
| Offline friendly | A previously verified license keeps working offline for a bounded grace period. |
| No long-lived publish secrets | Marketplace releases use Trusted Publishing (OIDC), not Azure DevOps PATs. |

---

## 2. Free vs Pro command boundary

All current commands stay **Free** and offline:

- JSON format / minify / sort keys / validate
- Base64 encode / decode, URL encode / decode
- JWT offline decode
- UUID v4
- Timestamp convert / insert now
- Line dedupe / sort / trim / remove blank lines
- Regex extract / find & replace

Candidate **Pro** features (product decision owned by business, not engineering):

| Pro command (proposed ID) | Description |
| --- | --- |
| `devclean.pro.jsonToTypes` | Generate TypeScript interfaces / JSON Schema from JSON |
| `devclean.pro.batchFolder` | Apply a saved transform pipeline to many files in a folder |
| `devclean.pro.savedPipelines` | Save and replay named transform pipelines (e.g. trim → dedupe → sort) |
| `devclean.pro.csvJson` | CSV ↔ JSON conversion with delimiter detection |
| `devclean.pro.diffSelections` | Structural JSON diff between two selections |
| `devclean.license.activate` | Enter and verify a Gumroad license key |
| `devclean.license.status` | Show license state (Pro / grace / Free) |
| `devclean.license.deactivate` | Remove the stored key from this machine |

Boundary rules:

1. Pro command handlers call a single `requirePro(context)` gate before doing work. If not entitled, show an information message with "Enter License Key" and stop. No network call is made by the gate itself unless a refresh is due (see §4).
2. Free command handlers never import the license module's network path. Enforce with a static test: files under `src/core/` and all Free handlers must not reference the license client.
3. Pro features are still local computations; Pro only gates access, it does not upload user text.

Suggested layout when implemented:

```
src/
  core/                 # pure, offline transforms (unchanged)
  extension.ts          # registers Free + Pro + license commands
  license/
    gumroadClient.ts    # the ONLY module allowed to perform network I/O
    licenseStore.ts     # SecretStorage read/write of license state
    entitlement.ts      # pure function: state + clock -> Free | Pro | Grace | Expired
```

---

## 3. Gumroad license verification

Endpoint: `POST https://api.gumroad.com/v2/licenses/verify` (form-encoded body). No access token is required for verification.

Request fields:

| Field | Value |
| --- | --- |
| `product_id` | The Gumroad product ID of the DevClean Pro product (preferred over the legacy `product_permalink`). |
| `license_key` | Key entered by the user. |
| `increment_uses_count` | `true` only on first activation on this machine; `false` on later re-checks so routine checks do not consume uses. |

Response handling (do **not** trust `success` alone — refunded, charged-back or cancelled purchases can still return `success: true`):

```ts
type Verdict = "valid" | "invalid" | "revoked";

function evaluate(res: any): Verdict {
  if (!res || res.success !== true) return "invalid";
  const p = res.purchase ?? {};
  if (p.refunded || p.chargebacked || p.disputed) return "revoked";
  if (p.subscription_cancelled_at || p.subscription_failed_at) return "revoked";
  if (p.subscription_ended_at && Date.parse(p.subscription_ended_at) <= Date.now()) return "revoked";
  return "valid";
}
```

Transport rules:

- Use the extension host's global `fetch` (Node 18+ / VS Code ≥ 1.85) with a timeout (`AbortSignal.timeout(10000)`).
- Send only `product_id`, `license_key`, `increment_uses_count`. Never send editor text, file names, or machine identifiers.
- Treat HTTP 404 as "invalid key"; treat network errors / 5xx / timeouts as "could not verify" (keep previous state, do not downgrade).
- Never log the license key.

Activation UX:

1. User runs **DevClean: Activate Pro License**.
2. `showInputBox({ password: true })` collects the key.
3. Verify with `increment_uses_count=true`.
4. On `valid`: store state in `SecretStorage`, set context key `devclean.isPro = true` (`vscode.commands.executeCommand("setContext", ...)`) so menus can show Pro items.
5. On failure: keep Free, show the reason.

---

## 4. SecretStorage caching and offline grace period

Stored value (`context.secrets.store("devclean.license", JSON.stringify(state))`), encrypted by VS Code's OS keychain integration:

```ts
interface LicenseState {
  key: string;              // license key
  verdict: "valid" | "revoked";
  verifiedAt: number;       // epoch ms of last successful server response
  lastSeenClock: number;    // epoch ms, monotonic guard against clock rollback
  activatedHere: boolean;   // whether uses count was incremented on this machine
}
```

Policy (pure function, unit-testable with an injected clock):

| Condition | Entitlement |
| --- | --- |
| No stored state | Free |
| `verdict = valid` and `now - verifiedAt <= 7 days` | Pro |
| `verdict = valid` and `7 days < now - verifiedAt <= 30 days` | Pro (grace); re-check attempted in background only when the user runs a Pro command |
| `verdict = valid` and `now - verifiedAt > 30 days` | Free until a successful online re-check |
| `verdict = revoked` | Free |
| `now < lastSeenClock - 1 day` (clock set backwards) | Grace treated as expired until online re-check |

Re-check schedule:

- Re-check at most once every 7 days, and only as part of a user-initiated Pro command. No timers, no activation-time network calls.
- If the re-check cannot reach the network, keep the cached verdict within the grace window.
- If the re-check returns `revoked` or `invalid`, downgrade to Free and keep the key stored so the user can see why in **License Status**.

Deactivation removes the secret (`context.secrets.delete`). `context.secrets.onDidChange` updates the `devclean.isPro` context key if the secret changes.

Privacy note for the Marketplace listing: once Pro exists, the README and Marketplace description must state that the extension contacts `api.gumroad.com` **only** when the user activates or refreshes a Pro license, and that Free features remain fully offline.

---

## 5. VS Code Marketplace publishing after the 2027-01-27 Azure DevOps global PAT retirement

Background (Microsoft sources):

- Azure DevOps **global** PATs (scope "All accessible organizations") are fully decommissioned on **2027-01-27**; they stop working after that date. Source: <https://devblogs.microsoft.com/devops/retirement-of-global-personal-access-tokens-in-azure-devops/>
- Marketplace publishing historically used such PATs stored as CI secrets. Microsoft introduced **Trusted Publishing** for Visual Studio Marketplace (announced 2026-10-28): <https://developer.microsoft.com/blog/trusted-publishing-visual-studio-marketplace/>
- VS Code docs, "Secure automated publishing": <https://code.visualstudio.com/api/working-with-extensions/publishing-extension>

Chosen path: **GitHub Actions + Trusted Publishing (OIDC)**. Zero long-lived PATs or publishing secrets.

Facts that shape the setup:

- Trusted Publishing requires `@vscode/vsce` **4.0.0 or later** (the local dev dependency here is 4.1.1) and **Node.js 22 or later** in CI.
- The publish command is `npx @vscode/vsce publish --oidc`.
- The job needs `permissions: id-token: write`.
- The Marketplace credential issued to the workflow expires after **15 minutes**; each GitHub OIDC token can be exchanged only once.
- For a **private** repository, a new policy is temporarily active for 48 hours and becomes permanent after the first successful token exchange. If unused in that window it expires and can be reopened for another 48 hours.
- Marketplace Trusted Publishing currently supports GitHub Actions and Azure Pipelines only.

### 5.1 One-time setup

1. Create (or confirm) the Marketplace publisher, e.g. `jinkimshcn`, matching `"publisher"` in `package.json`. Creating the publisher is a manual account step by the owner.
2. Create the GitHub repository that will hold the extension (separate from `jinkimshcn/WN`, which must not be touched).
3. In Visual Studio Marketplace publisher management → open the publisher → **Trusted Publishing** → **Create**:
   - Policy name: `DevClean Local release`
   - Repository owner: `jinkimshcn`
   - Repository: the extension repository name (without owner)
   - Workflow: `publish.yml` (filename under `.github/workflows`)
   - Environment: `marketplace` (optional but recommended; lets required reviewers gate releases)
4. Create the GitHub environment `marketplace` with required reviewers if used.
5. Do **not** add any `VSCE_PAT` secret.

### 5.2 CI workflow template (`.github/workflows/publish.yml`) — not committed, template only

```yaml
name: Publish DevClean Local

on:
  push:
    tags:
      - "v*"
  workflow_dispatch:

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run package
      - uses: actions/upload-artifact@v4
        with:
          name: vsix
          path: "*.vsix"

  publish:
    needs: build
    runs-on: ubuntu-latest
    environment: marketplace
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      # Trusted Publishing: exchanges the job's GitHub OIDC token; no PAT.
      - run: npx @vscode/vsce publish --oidc
```

A pull-request workflow should run `npm ci && npm test && npm run package` only, without `id-token: write`.

### 5.3 Release checklist

- [ ] Owner approval for the release (publishing is an external action).
- [ ] Version bumped in `package.json`; `CHANGELOG.md` updated; git tag `vX.Y.Z` matches the version.
- [ ] `npm test` passes, including the static offline check.
- [ ] If Pro is shipped: listing and README disclose the opt-in Gumroad verification call.
- [ ] `.vsix` contents inspected (`unzip -l`): only `dist/extension.js`, `package.json`, `README.md`, `LICENSE`, manifest files; no `node_modules`, sources, tests, or maps.
- [ ] Local install smoke test: `code --install-extension <file>.vsix`, run each command on a sample selection.
- [ ] Trusted Publishing policy shows the expected repository, workflow and environment.
- [ ] Workflow run publishes with `--oidc` and the Marketplace page shows the new version.
- [ ] No PAT secret exists in the repository.

### 5.4 Alternative: Azure Pipelines

If releases ever move to Azure Pipelines, use a Workload Identity Federation service connection backed by Microsoft Entra, add that identity to the Marketplace publisher as **Contributor**, and publish with `vsce publish --azure-credential`. Do not create a Marketplace Trusted Publishing policy for Azure Pipelines. See the VS Code publishing docs linked above.
