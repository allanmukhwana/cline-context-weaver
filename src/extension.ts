import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { ContextAggregator } from "./contextAggregator";
import { TourGenerator } from "./tourGenerator";
import { MarkdownExporter } from "./markdownExporter";
import { TourWebviewProvider } from "./tourWebviewPanel";
import { GuidedTour, OnboardingContext } from "./types";

let cachedContext: OnboardingContext | undefined;
let cachedTour: GuidedTour | undefined;

export function activate(context: vscode.ExtensionContext) {
  // Register webview provider
  const tourProvider = new TourWebviewProvider(context.extensionUri);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      TourWebviewProvider.viewType,
      tourProvider
    )
  );

  // Command: Scan & Generate Tour
  context.subscriptions.push(
    vscode.commands.registerCommand("contextWeaver.scanAndTour", async () => {
      const rootPath = getWorkspaceRoot();
      if (!rootPath) {
        vscode.window.showErrorMessage(
          "Context Weaver: No workspace folder open."
        );
        return;
      }

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "Context Weaver",
          cancellable: false,
        },
        async (progress: vscode.Progress<{ message?: string }>) => {
          progress.report({ message: "Scanning repository..." });

          const aggregator = new ContextAggregator();
          cachedContext = await aggregator.aggregate(rootPath);

          progress.report({ message: "Generating tour..." });

          const generator = new TourGenerator();
          cachedTour = generator.generate(cachedContext);

          // Save context JSON for Cline consumption
          const outputDir = path.join(rootPath, ".context-weaver");
          if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
          }

          fs.writeFileSync(
            path.join(outputDir, "onboarding-context.json"),
            JSON.stringify(cachedContext, null, 2)
          );
          fs.writeFileSync(
            path.join(outputDir, "guided-tour.json"),
            JSON.stringify(cachedTour, null, 2)
          );

          // Also export markdown
          const exporter = new MarkdownExporter();
          fs.writeFileSync(
            path.join(outputDir, "ONBOARDING.md"),
            exporter.exportContext(cachedContext)
          );
          fs.writeFileSync(
            path.join(outputDir, "TOUR.md"),
            exporter.exportTour(cachedTour)
          );

          // Update webview
          tourProvider.setTour(cachedTour);

          progress.report({ message: "Done!" });
        }
      );

      const stats = [
        `${cachedContext!.stack.length} stack entries`,
        `${cachedContext!.architecture.length} layers`,
        `${cachedContext!.conventions.length} conventions`,
        `${cachedContext!.dbSchema.length} DB artifacts`,
        `${cachedContext!.environment.length} env vars`,
        `${cachedContext!.gotchas.length} gotchas`,
      ].join(", ");

      const action = await vscode.window.showInformationMessage(
        `Context Weaver: Scan complete! Found ${stats}.`,
        "Open Tour",
        "Export Markdown",
        "View JSON"
      );

      if (action === "Open Tour") {
        vscode.commands.executeCommand("contextWeaver.tourView.focus");
      } else if (action === "Export Markdown") {
        const mdPath = path.join(
          rootPath,
          ".context-weaver",
          "ONBOARDING.md"
        );
        const doc = await vscode.workspace.openTextDocument(mdPath);
        await vscode.window.showTextDocument(doc);
      } else if (action === "View JSON") {
        const jsonPath = path.join(
          rootPath,
          ".context-weaver",
          "onboarding-context.json"
        );
        const doc = await vscode.workspace.openTextDocument(jsonPath);
        await vscode.window.showTextDocument(doc);
      }
    })
  );

  // Command: Open Tour (from cached data or saved file)
  context.subscriptions.push(
    vscode.commands.registerCommand("contextWeaver.openTour", async () => {
      const rootPath = getWorkspaceRoot();
      if (!rootPath) {
        vscode.window.showErrorMessage(
          "Context Weaver: No workspace folder open."
        );
        return;
      }

      if (!cachedTour) {
        // Try loading from saved file
        const tourPath = path.join(
          rootPath,
          ".context-weaver",
          "guided-tour.json"
        );
        if (fs.existsSync(tourPath)) {
          try {
            cachedTour = JSON.parse(
              fs.readFileSync(tourPath, "utf-8")
            ) as GuidedTour;
          } catch {
            vscode.window.showErrorMessage(
              "Context Weaver: Could not load saved tour. Run scan first."
            );
            return;
          }
        } else {
          const action = await vscode.window.showInformationMessage(
            "Context Weaver: No tour found. Scan the repo first?",
            "Scan Now"
          );
          if (action === "Scan Now") {
            vscode.commands.executeCommand("contextWeaver.scanAndTour");
          }
          return;
        }
      }

      tourProvider.setTour(cachedTour);
      vscode.commands.executeCommand("contextWeaver.tourView.focus");
    })
  );

  // Command: Export Context as Markdown
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "contextWeaver.exportContext",
      async () => {
        const rootPath = getWorkspaceRoot();
        if (!rootPath) {
          vscode.window.showErrorMessage(
            "Context Weaver: No workspace folder open."
          );
          return;
        }

        if (!cachedContext) {
          // Try loading from saved file
          const ctxPath = path.join(
            rootPath,
            ".context-weaver",
            "onboarding-context.json"
          );
          if (fs.existsSync(ctxPath)) {
            try {
              cachedContext = JSON.parse(
                fs.readFileSync(ctxPath, "utf-8")
              ) as OnboardingContext;
            } catch {
              vscode.window.showErrorMessage(
                "Context Weaver: Could not load saved context. Run scan first."
              );
              return;
            }
          } else {
            vscode.window.showErrorMessage(
              "Context Weaver: No context found. Run scan first."
            );
            return;
          }
        }

        const exporter = new MarkdownExporter();
        const md = exporter.exportContext(cachedContext);

        const outputDir = path.join(rootPath, ".context-weaver");
        if (!fs.existsSync(outputDir)) {
          fs.mkdirSync(outputDir, { recursive: true });
        }

        const mdPath = path.join(outputDir, "ONBOARDING.md");
        fs.writeFileSync(mdPath, md);

        const doc = await vscode.workspace.openTextDocument(mdPath);
        await vscode.window.showTextDocument(doc);

        vscode.window.showInformationMessage(
          `Context Weaver: Exported to .context-weaver/ONBOARDING.md`
        );
      }
    )
  );
}

export function deactivate() {
  cachedContext = undefined;
  cachedTour = undefined;
}

function getWorkspaceRoot(): string | undefined {
  const folders = vscode.workspace.workspaceFolders;
  return folders?.[0]?.uri.fsPath;
}
