import { GuidedTour, OnboardingContext, TourStep } from "./types";

/**
 * Transforms an OnboardingContext into a sequenced GuidedTour
 * with human-readable steps organized by section.
 */
export class TourGenerator {
  generate(context: OnboardingContext): GuidedTour {
    const steps: TourStep[] = [];
    let order = 0;

    // --- 1. Overview ---
    steps.push(this.makeStep(++order, "overview", {
      id: "overview-welcome",
      title: `Welcome to ${context.repoName}`,
      body: this.buildOverviewBody(context),
      files: [],
      tags: ["start", "overview"],
    }));

    // --- 2. Architecture ---
    if (context.stack.length > 0) {
      steps.push(this.makeStep(++order, "architecture", {
        id: "arch-stack",
        title: "Tech Stack",
        body: this.buildStackBody(context),
        files: [],
        tags: ["stack", "tech"],
      }));
    }

    for (const layer of context.architecture) {
      steps.push(this.makeStep(++order, "architecture", {
        id: `arch-layer-${layer.name}`,
        title: `Directory: ${layer.name}/`,
        body: `**${layer.description}**\n\nDirectories: \`${layer.directories.join(", ")}\`${
          layer.entryPoints.length > 0
            ? `\n\nEntry points:\n${layer.entryPoints
                .map((ep) => `- \`${ep.path}\`${ep.description ? ` — ${ep.description}` : ""}`)
                .join("\n")}`
            : ""
        }`,
        files: layer.entryPoints,
        tags: ["architecture", layer.name],
      }));
    }

    // --- 3. Conventions ---
    if (context.conventions.length > 0) {
      const grouped = this.groupBy(context.conventions, (c) => c.category);
      for (const [category, items] of Object.entries(grouped)) {
        steps.push(this.makeStep(++order, "conventions", {
          id: `conv-${category}`,
          title: `Conventions: ${this.capitalize(category)}`,
          body: items
            .map(
              (c) =>
                `- ${c.enforced ? "✅" : "📝"} **${c.rule}**\n  Source: \`${c.source}\``
            )
            .join("\n\n"),
          files: items.map((c) => ({ path: c.source })),
          tags: ["conventions", category],
        }));
      }
    }

    // --- 4. Database ---
    if (context.dbSchema.length > 0) {
      steps.push(this.makeStep(++order, "database", {
        id: "db-overview",
        title: "Database & Data Layer",
        body: context.dbSchema
          .map((d) => {
            let entry = `### ${this.capitalize(d.type)}: \`${d.path}\`\n${d.description}`;
            if (d.tables && d.tables.length > 0) {
              entry += `\n\nTables/Models: ${d.tables.map((t) => `\`${t}\``).join(", ")}`;
            }
            return entry;
          })
          .join("\n\n---\n\n"),
        files: context.dbSchema.map((d) => ({ path: d.path })),
        tags: ["database", "schema"],
      }));
    }

    // --- 5. Environment ---
    if (context.environment.length > 0) {
      const secrets = context.environment.filter((e) => e.isSecret);
      const nonSecrets = context.environment.filter((e) => !e.isSecret);

      let envBody = "";

      if (secrets.length > 0) {
        envBody += `### 🔐 Secret / Sensitive Variables (${secrets.length})\n\n`;
        envBody += secrets
          .map(
            (e) =>
              `- **\`${e.key}\`** — Source: \`${e.source}\`${e.hasDefault ? " (has default)" : " ⚠️ no default"}`
          )
          .join("\n");
        envBody += "\n\n";
      }

      if (nonSecrets.length > 0) {
        envBody += `### ⚙️ Configuration Variables (${nonSecrets.length})\n\n`;
        envBody += nonSecrets
          .slice(0, 30)
          .map(
            (e) =>
              `- **\`${e.key}\`** — Source: \`${e.source}\`${e.hasDefault ? " (has default)" : ""}`
          )
          .join("\n");
        if (nonSecrets.length > 30) {
          envBody += `\n\n_...and ${nonSecrets.length - 30} more_`;
        }
      }

      steps.push(this.makeStep(++order, "environment", {
        id: "env-vars",
        title: "Environment Variables",
        body: envBody,
        files: [],
        tags: ["environment", "config"],
      }));
    }

    // --- 6. Gotchas ---
    if (context.gotchas.length > 0) {
      const bySeverity = {
        critical: context.gotchas.filter((g) => g.severity === "critical"),
        warning: context.gotchas.filter((g) => g.severity === "warning"),
        info: context.gotchas.filter((g) => g.severity === "info"),
      };

      for (const [severity, items] of Object.entries(bySeverity)) {
        if (items.length === 0) continue;
        const icon =
          severity === "critical" ? "🚨" : severity === "warning" ? "⚠️" : "ℹ️";

        steps.push(this.makeStep(++order, "gotchas", {
          id: `gotcha-${severity}`,
          title: `${icon} Gotchas: ${this.capitalize(severity)}`,
          body: items
            .map(
              (g) =>
                `### ${g.title}\n${g.description}${
                  g.files.length > 0
                    ? `\n\nRelated files:\n${g.files.map((f) => `- \`${f.path}\`${f.description ? ` — ${f.description}` : ""}`).join("\n")}`
                    : ""
                }`
            )
            .join("\n\n---\n\n"),
          files: items.flatMap((g) => g.files),
          tags: ["gotchas", severity],
        }));
      }
    }

    return {
      repoName: context.repoName,
      generatedAt: new Date().toISOString(),
      steps,
    };
  }

  private makeStep(
    order: number,
    section: TourStep["section"],
    partial: Omit<TourStep, "order" | "section">
  ): TourStep {
    return { ...partial, order, section };
  }

  private buildOverviewBody(ctx: OnboardingContext): string {
    const parts: string[] = [];
    parts.push(`This guided tour will walk you through the **${ctx.repoName}** repository.`);
    parts.push("");
    parts.push(`**Scanned at:** ${new Date(ctx.scannedAt).toLocaleString()}`);
    parts.push("");

    const summary = [
      `**${ctx.stack.length}** tech stack entries`,
      `**${ctx.architecture.length}** architecture layers`,
      `**${ctx.conventions.length}** conventions detected`,
      `**${ctx.dbSchema.length}** database artifacts`,
      `**${ctx.environment.length}** environment variables`,
      `**${ctx.gotchas.length}** gotchas / warnings`,
    ];
    parts.push("### What was found:\n");
    parts.push(summary.map((s) => `- ${s}`).join("\n"));

    return parts.join("\n");
  }

  private buildStackBody(ctx: OnboardingContext): string {
    const grouped = this.groupBy(ctx.stack, (s) => s.role);
    const parts: string[] = [];

    for (const [role, items] of Object.entries(grouped)) {
      parts.push(`### ${this.capitalize(role)}s`);
      parts.push(
        items
          .map((i) => `- **${i.name}**${i.version ? ` v${i.version}` : ""}`)
          .join("\n")
      );
      parts.push("");
    }

    return parts.join("\n");
  }

  private groupBy<T>(items: T[], keyFn: (item: T) => string): Record<string, T[]> {
    const result: Record<string, T[]> = {};
    for (const item of items) {
      const key = keyFn(item);
      if (!result[key]) result[key] = [];
      result[key].push(item);
    }
    return result;
  }

  private capitalize(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
}
