import * as vscode from "vscode";
import {
  base64Decode,
  base64Encode,
  convertTimestamp,
  currentUnixTimestamp,
  decodeJwt,
  dedupeLines,
  formatJson,
  formatJwt,
  formatTimestamp,
  formatValidation,
  generateUuidV4,
  minifyJson,
  regexExtract,
  regexReplace,
  removeBlankLines,
  sortJsonKeys,
  sortLines,
  trimLines,
  urlDecode,
  urlEncode,
  validateJson,
  CoreResult,
} from "./core";

let output: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext): void {
  output = vscode.window.createOutputChannel("DevClean Local");
  context.subscriptions.push(output);

  const reg = (id: string, handler: (...args: unknown[]) => unknown) =>
    context.subscriptions.push(vscode.commands.registerCommand(id, handler));

  // JSON
  reg("devclean.json.format", () => transformSelection((t) => formatJson(t)));
  reg("devclean.json.minify", () => transformSelection((t) => minifyJson(t)));
  reg("devclean.json.sortKeys", () => transformSelection((t) => sortJsonKeys(t)));
  reg("devclean.json.validate", () => validateJsonCommand());

  // Base64 / URL
  reg("devclean.base64.encode", () => transformSelection((t) => base64Encode(t)));
  reg("devclean.base64.decode", () => transformSelection((t) => base64Decode(t)));
  reg("devclean.url.encode", () => transformSelection((t) => urlEncode(t)));
  reg("devclean.url.decode", () => transformSelection((t) => urlDecode(t)));

  // JWT
  reg("devclean.jwt.decode", () => jwtDecodeCommand());

  // UUID / timestamp inserts
  reg("devclean.uuid.generate", () => insertAtCursors(() => generateUuidV4()));
  reg("devclean.timestamp.insertNow", () => insertAtCursors(() => currentUnixTimestamp("seconds")));
  reg("devclean.timestamp.insertNowMs", () => insertAtCursors(() => currentUnixTimestamp("milliseconds")));
  reg("devclean.timestamp.convert", () => timestampConvertCommand());

  // Text cleaner
  reg("devclean.text.dedupeLines", () => transformSelection((t) => ({ ok: true, value: dedupeLines(t) })));
  reg("devclean.text.sortLinesAsc", () => transformSelection((t) => ({ ok: true, value: sortLines(t, "asc") })));
  reg("devclean.text.sortLinesDesc", () => transformSelection((t) => ({ ok: true, value: sortLines(t, "desc") })));
  reg("devclean.text.trimLines", () => transformSelection((t) => ({ ok: true, value: trimLines(t) })));
  reg("devclean.text.removeBlankLines", () => transformSelection((t) => ({ ok: true, value: removeBlankLines(t) })));

  // Regex
  reg("devclean.regex.extract", () => regexExtractCommand());
  reg("devclean.regex.replace", () => regexReplaceCommand());
}

export function deactivate(): void {
  // nothing to clean up
}

interface Target {
  editor: vscode.TextEditor;
  ranges: vscode.Range[];
  wholeDocument: boolean;
}

/** Non-empty selections if any; otherwise the whole document. */
function getTarget(): Target | undefined {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage("DevClean Local: open a text editor first.");
    return undefined;
  }
  const selections = editor.selections.filter((s) => !s.isEmpty);
  if (selections.length > 0) {
    return { editor, ranges: selections.map((s) => new vscode.Range(s.start, s.end)), wholeDocument: false };
  }
  const doc = editor.document;
  const full = new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length));
  return { editor, ranges: [full], wholeDocument: true };
}

async function transformSelection(fn: (text: string) => CoreResult<string>): Promise<void> {
  const target = getTarget();
  if (!target) return;
  const { editor, ranges } = target;
  const results = ranges.map((r) => fn(editor.document.getText(r)));
  const firstError = results.find((r) => !r.ok);
  if (firstError && !firstError.ok) {
    void vscode.window.showErrorMessage(`DevClean Local: ${firstError.error}`);
    return;
  }
  await editor.edit((eb) => {
    ranges.forEach((r, i) => {
      const res = results[i];
      if (res.ok) eb.replace(r, res.value);
    });
  });
}

/** Insert generated text at each cursor (replacing the selection if there is one). */
async function insertAtCursors(generate: () => string): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    const value = generate();
    await vscode.env.clipboard.writeText(value);
    void vscode.window.showInformationMessage(`DevClean Local: ${value} (copied to clipboard; no editor open)`);
    return;
  }
  const selections = [...editor.selections];
  await editor.edit((eb) => {
    for (const s of selections) eb.replace(s, generate());
  });
}

async function validateJsonCommand(): Promise<void> {
  const target = getTarget();
  if (!target) return;
  const lines: string[] = [];
  let allOk = true;
  let firstError: { line: number; column: number } | undefined;
  target.ranges.forEach((range, idx) => {
    const text = target.editor.document.getText(range);
    const v = validateJson(text);
    const label = target.ranges.length > 1 ? `Selection ${idx + 1}: ` : "";
    lines.push(label + formatValidation(v));
    if (!v.ok) {
      allOk = false;
      if (!firstError) firstError = { line: range.start.line + v.line, column: v.column };
    }
  });
  output.clear();
  output.appendLine(`[JSON Validate] ${target.editor.document.uri.toString() || "untitled"}${target.wholeDocument ? " (whole document)" : ""}`);
  lines.forEach((l) => output.appendLine(l));
  if (allOk) {
    void vscode.window.showInformationMessage(`DevClean Local: ${lines.join(" | ")}`);
  } else {
    output.show(true);
    if (firstError && target.wholeDocument) {
      const pos = new vscode.Position(Math.max(0, firstError.line - 1), Math.max(0, firstError.column - 1));
      target.editor.selection = new vscode.Selection(pos, pos);
      target.editor.revealRange(new vscode.Range(pos, pos));
    }
    void vscode.window.showErrorMessage(`DevClean Local: ${lines.join(" | ")}`);
  }
}

async function jwtDecodeCommand(): Promise<void> {
  const target = getTarget();
  if (!target) return;
  const text = target.editor.document.getText(target.ranges[0]).trim();
  if (!text) {
    void vscode.window.showWarningMessage("DevClean Local: select a JWT to decode.");
    return;
  }
  const r = decodeJwt(text);
  if (!r.ok) {
    void vscode.window.showErrorMessage(`DevClean Local: ${r.error}`);
    return;
  }
  const doc = await vscode.workspace.openTextDocument({ language: "json", content: formatJwt(r.value) });
  await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
  const status = r.value.expired === true ? "EXPIRED" : r.value.expired === false ? "not expired" : "no exp claim";
  void vscode.window.showInformationMessage(`DevClean Local: JWT decoded (${status}). Signature not verified.`);
}

async function timestampConvertCommand(): Promise<void> {
  const target = getTarget();
  if (!target) return;
  const text = target.editor.document.getText(target.ranges[0]).trim();
  const r = convertTimestamp(text);
  if (!r.ok) {
    void vscode.window.showErrorMessage(`DevClean Local: ${r.error}`);
    return;
  }
  const content = formatTimestamp(r.value);
  output.clear();
  output.appendLine("[Timestamp Convert]");
  output.appendLine(`Input: ${text || "(empty -> current time)"}`);
  output.appendLine(content);
  output.show(true);
}

async function askPatternAndFlags(): Promise<{ pattern: string; flags: string } | undefined> {
  const pattern = await vscode.window.showInputBox({
    title: "DevClean Local: Regular expression",
    prompt: "Pattern (without slashes), e.g. \\b\\d{4}-\\d{2}-\\d{2}\\b",
    ignoreFocusOut: true,
  });
  if (pattern === undefined) return undefined;
  const flags = await vscode.window.showInputBox({
    title: "DevClean Local: Regex flags",
    prompt: "Flags (g is added automatically). Allowed: d g i m s u v y",
    value: "",
    ignoreFocusOut: true,
    validateInput: (v) => (/^[dgimsuvy]*$/.test(v.trim()) ? undefined : "Allowed flags: d g i m s u v y"),
  });
  if (flags === undefined) return undefined;
  return { pattern, flags };
}

async function regexExtractCommand(): Promise<void> {
  const target = getTarget();
  if (!target) return;
  const pf = await askPatternAndFlags();
  if (!pf) return;
  const text = target.editor.document.getText(target.ranges[0]);
  const r = regexExtract(text, pf.pattern, pf.flags);
  if (!r.ok) {
    void vscode.window.showErrorMessage(`DevClean Local: ${r.error}`);
    return;
  }
  if (r.value.count === 0) {
    void vscode.window.showInformationMessage("DevClean Local: no matches found.");
    return;
  }
  const doc = await vscode.workspace.openTextDocument({ language: "plaintext", content: r.value.matches.join("\n") + "\n" });
  await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
  void vscode.window.showInformationMessage(`DevClean Local: ${r.value.count} match(es) extracted.`);
}

async function regexReplaceCommand(): Promise<void> {
  const target = getTarget();
  if (!target) return;
  const pf = await askPatternAndFlags();
  if (!pf) return;
  const replacement = await vscode.window.showInputBox({
    title: "DevClean Local: Replacement",
    prompt: "Replacement text. Supports $1, $<name>, $&, $$. Leave empty to delete matches.",
    value: "",
    ignoreFocusOut: true,
  });
  if (replacement === undefined) return;
  const { editor, ranges } = target;
  const results = ranges.map((rg) => regexReplace(editor.document.getText(rg), pf.pattern, replacement, pf.flags));
  const err = results.find((r) => !r.ok);
  if (err && !err.ok) {
    void vscode.window.showErrorMessage(`DevClean Local: ${err.error}`);
    return;
  }
  let total = 0;
  await editor.edit((eb) => {
    ranges.forEach((rg, i) => {
      const r = results[i];
      if (r.ok) {
        total += r.value.count;
        eb.replace(rg, r.value.text);
      }
    });
  });
  void vscode.window.showInformationMessage(`DevClean Local: ${total} replacement(s) made.`);
}
