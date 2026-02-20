import * as vscode from "vscode";
import { GuidedTour, TourStep } from "./types";

/**
 * Manages the interactive tour webview panel in the editor sidebar.
 */
export class TourWebviewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "contextWeaver.tourView";

  private _view?: vscode.WebviewView;
  private _tour?: GuidedTour;
  private _currentStep = 0;

  constructor(private readonly _extensionUri: vscode.Uri) {}

  public setTour(tour: GuidedTour): void {
    this._tour = tour;
    this._currentStep = 0;
    this._updateWebview();
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };

    webviewView.webview.onDidReceiveMessage((message: { command: string; step?: number; path?: string; line?: number; section?: string }) => {
      switch (message.command) {
        case "navigate":
          this._currentStep = message.step ?? 0;
          this._updateWebview();
          break;
        case "openFile":
          this._openFile(message.path ?? "", message.line);
          break;
        case "jumpToSection":
          this._jumpToSection(message.section ?? "");
          break;
      }
    });

    this._updateWebview();
  }

  private _jumpToSection(section: string): void {
    if (!this._tour) return;
    const idx = this._tour.steps.findIndex((s) => s.section === section);
    if (idx >= 0) {
      this._currentStep = idx;
      this._updateWebview();
    }
  }

  private async _openFile(filePath: string, line?: number): Promise<void> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders) return;

    const fullPath = vscode.Uri.joinPath(workspaceFolders[0].uri, filePath);
    try {
      const doc = await vscode.workspace.openTextDocument(fullPath);
      const editor = await vscode.window.showTextDocument(doc, {
        preview: true,
        viewColumn: vscode.ViewColumn.One,
      });
      if (line && line > 0) {
        const position = new vscode.Position(line - 1, 0);
        editor.selection = new vscode.Selection(position, position);
        editor.revealRange(
          new vscode.Range(position, position),
          vscode.TextEditorRevealType.InCenter
        );
      }
    } catch {
      // File may not exist, silently ignore
    }
  }

  private _updateWebview(): void {
    if (!this._view) return;
    this._view.webview.html = this._getHtml();
  }

  private _getHtml(): string {
    if (!this._tour || this._tour.steps.length === 0) {
      return this._getEmptyHtml();
    }

    const tour = this._tour;
    const step = tour.steps[this._currentStep];
    const totalSteps = tour.steps.length;

    // Build section nav
    const sections = [...new Set(tour.steps.map((s) => s.section))];
    const sectionNav = sections
      .map((s) => {
        const isActive = step.section === s;
        const icon = this._sectionIcon(s);
        return `<button class="section-btn ${isActive ? "active" : ""}" onclick="jumpToSection('${s}')">${icon} ${this._capitalize(s)}</button>`;
      })
      .join("");

    // Build step content with file links
    const fileLinks = step.files
      .filter((f) => f.path && !f.path.endsWith("/"))
      .map((f) => {
        const lineRef = f.startLine ? `:${f.startLine}` : "";
        return `<button class="file-link" onclick="openFile('${this._escapeHtml(f.path)}', ${f.startLine ?? 0})">📄 ${this._escapeHtml(f.path)}${lineRef}</button>`;
      })
      .join("");

    // Build step list for sidebar
    const stepList = tour.steps
      .map((s, i) => {
        const isActive = i === this._currentStep;
        const isCompleted = i < this._currentStep;
        const icon = isCompleted ? "✅" : isActive ? "▶️" : "⬜";
        return `<button class="step-item ${isActive ? "active" : ""} ${isCompleted ? "completed" : ""}" onclick="navigate(${i})">${icon} <span class="step-num">${s.order}.</span> ${this._escapeHtml(s.title)}</button>`;
      })
      .join("");

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    :root {
      --bg: var(--vscode-editor-background);
      --fg: var(--vscode-editor-foreground);
      --accent: var(--vscode-textLink-foreground);
      --border: var(--vscode-panel-border);
      --hover: var(--vscode-list-hoverBackground);
      --active-bg: var(--vscode-list-activeSelectionBackground);
      --active-fg: var(--vscode-list-activeSelectionForeground);
      --badge-bg: var(--vscode-badge-background);
      --badge-fg: var(--vscode-badge-foreground);
      --input-bg: var(--vscode-input-background);
    }

    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--fg);
      background: var(--bg);
      line-height: 1.5;
    }

    .container { display: flex; flex-direction: column; height: 100vh; }

    /* Header */
    .header {
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--input-bg);
    }
    .header h1 {
      font-size: 14px;
      font-weight: 600;
      margin-bottom: 4px;
    }
    .header .subtitle {
      font-size: 11px;
      opacity: 0.7;
    }

    /* Section nav */
    .section-nav {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 8px 16px;
      border-bottom: 1px solid var(--border);
    }
    .section-btn {
      background: transparent;
      border: 1px solid var(--border);
      color: var(--fg);
      padding: 4px 10px;
      border-radius: 12px;
      font-size: 11px;
      cursor: pointer;
      transition: all 0.15s;
    }
    .section-btn:hover { background: var(--hover); }
    .section-btn.active {
      background: var(--accent);
      color: var(--bg);
      border-color: var(--accent);
    }

    /* Main content area */
    .main { flex: 1; overflow-y: auto; display: flex; flex-direction: column; }

    /* Progress bar */
    .progress-bar {
      height: 3px;
      background: var(--border);
    }
    .progress-fill {
      height: 100%;
      background: var(--accent);
      transition: width 0.3s ease;
    }

    /* Step content */
    .step-content {
      flex: 1;
      padding: 16px;
      overflow-y: auto;
    }
    .step-content h2 {
      font-size: 15px;
      margin-bottom: 4px;
    }
    .step-badge {
      display: inline-block;
      background: var(--badge-bg);
      color: var(--badge-fg);
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 10px;
      margin-bottom: 12px;
    }
    .step-body {
      font-size: 13px;
      line-height: 1.6;
      white-space: pre-wrap;
    }
    .step-body h3 {
      font-size: 13px;
      font-weight: 600;
      margin-top: 12px;
      margin-bottom: 4px;
    }

    /* File links */
    .file-links {
      margin-top: 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .file-link {
      background: var(--input-bg);
      border: 1px solid var(--border);
      color: var(--accent);
      padding: 6px 10px;
      border-radius: 4px;
      font-size: 12px;
      cursor: pointer;
      text-align: left;
      transition: background 0.15s;
    }
    .file-link:hover { background: var(--hover); }

    /* Navigation */
    .nav-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 16px;
      border-top: 1px solid var(--border);
      background: var(--input-bg);
    }
    .nav-btn {
      background: var(--accent);
      color: var(--bg);
      border: none;
      padding: 6px 16px;
      border-radius: 4px;
      font-size: 12px;
      cursor: pointer;
      font-weight: 500;
    }
    .nav-btn:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .nav-btn:hover:not(:disabled) { opacity: 0.85; }
    .nav-info {
      font-size: 11px;
      opacity: 0.7;
    }

    /* Step list (collapsible) */
    .step-list-toggle {
      background: transparent;
      border: none;
      color: var(--accent);
      font-size: 11px;
      cursor: pointer;
      padding: 8px 16px;
      text-align: left;
      border-bottom: 1px solid var(--border);
    }
    .step-list-toggle:hover { text-decoration: underline; }
    .step-list {
      display: none;
      flex-direction: column;
      max-height: 200px;
      overflow-y: auto;
      border-bottom: 1px solid var(--border);
    }
    .step-list.open { display: flex; }
    .step-item {
      background: transparent;
      border: none;
      color: var(--fg);
      padding: 6px 16px;
      font-size: 12px;
      cursor: pointer;
      text-align: left;
      transition: background 0.1s;
    }
    .step-item:hover { background: var(--hover); }
    .step-item.active {
      background: var(--active-bg);
      color: var(--active-fg);
      font-weight: 600;
    }
    .step-item.completed { opacity: 0.6; }
    .step-num { opacity: 0.5; margin-right: 4px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🧶 Context Weaver Tour</h1>
      <div class="subtitle">${this._escapeHtml(tour.repoName)} — ${totalSteps} steps</div>
    </div>

    <div class="section-nav">${sectionNav}</div>

    <button class="step-list-toggle" onclick="toggleStepList()">📋 All Steps ▾</button>
    <div class="step-list" id="stepList">${stepList}</div>

    <div class="main">
      <div class="progress-bar">
        <div class="progress-fill" style="width: ${((this._currentStep + 1) / totalSteps) * 100}%"></div>
      </div>

      <div class="step-content">
        <h2>${this._escapeHtml(step.title)}</h2>
        <span class="step-badge">${this._capitalize(step.section)} · Step ${step.order} of ${totalSteps}</span>
        <div class="step-body">${this._renderMarkdown(step.body)}</div>
        ${fileLinks ? `<div class="file-links">${fileLinks}</div>` : ""}
      </div>
    </div>

    <div class="nav-bar">
      <button class="nav-btn" ${this._currentStep === 0 ? "disabled" : ""} onclick="navigate(${this._currentStep - 1})">← Previous</button>
      <span class="nav-info">${this._currentStep + 1} / ${totalSteps}</span>
      <button class="nav-btn" ${this._currentStep >= totalSteps - 1 ? "disabled" : ""} onclick="navigate(${this._currentStep + 1})">Next →</button>
    </div>
  </div>

  <script>
    const vscode = acquireVsCodeApi();

    function navigate(step) {
      vscode.postMessage({ command: 'navigate', step });
    }
    function openFile(path, line) {
      vscode.postMessage({ command: 'openFile', path, line });
    }
    function jumpToSection(section) {
      vscode.postMessage({ command: 'jumpToSection', section });
    }
    function toggleStepList() {
      document.getElementById('stepList').classList.toggle('open');
    }
  </script>
</body>
</html>`;
  }

  private _getEmptyHtml(): string {
    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    body {
      font-family: var(--vscode-font-family);
      color: var(--vscode-editor-foreground);
      background: var(--vscode-editor-background);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100vh;
      text-align: center;
      padding: 20px;
    }
    h2 { font-size: 16px; margin-bottom: 8px; }
    p { font-size: 13px; opacity: 0.7; line-height: 1.5; }
    code {
      background: var(--vscode-input-background);
      padding: 2px 6px;
      border-radius: 3px;
      font-size: 12px;
    }
  </style>
</head>
<body>
  <h2>🧶 Context Weaver</h2>
  <p>No tour generated yet.<br><br>
  Run <code>Context Weaver: Scan Repo & Generate Onboarding Tour</code><br>
  from the Command Palette (Ctrl+Shift+P) to get started.</p>
</body>
</html>`;
  }

  private _sectionIcon(section: string): string {
    const icons: Record<string, string> = {
      overview: "🏠",
      architecture: "🏗",
      conventions: "📏",
      database: "🗄",
      environment: "🔑",
      gotchas: "⚠️",
    };
    return icons[section] ?? "📄";
  }

  private _capitalize(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  private _escapeHtml(s: string): string {
    return s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  private _renderMarkdown(md: string): string {
    // Lightweight markdown rendering for the webview
    let html = this._escapeHtml(md);

    // Headers
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h3>$1</h3>');

    // Bold
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    // Italic
    html = html.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');

    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code style="background:var(--vscode-input-background);padding:1px 4px;border-radius:3px;font-size:12px;">$1</code>');

    // Horizontal rules
    html = html.replace(/^---$/gm, '<hr style="border:none;border-top:1px solid var(--vscode-panel-border);margin:12px 0;">');

    // List items
    html = html.replace(/^- (.+)$/gm, '<div style="padding-left:12px;">• $1</div>');

    // Line breaks
    html = html.replace(/\n\n/g, '<br><br>');

    return html;
  }
}
