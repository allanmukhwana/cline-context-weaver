import * as path from "path";
import { Convention, Scanner } from "../types";
import { readFileSafe, fileExists, findFiles, readJsonSafe } from "./utils";

/** Detect linting and formatting conventions. */
async function detectFormatting(rootPath: string): Promise<Convention[]> {
  const conventions: Convention[] = [];

  // ESLint
  const eslintFiles = [
    ".eslintrc",
    ".eslintrc.js",
    ".eslintrc.cjs",
    ".eslintrc.json",
    ".eslintrc.yml",
    ".eslintrc.yaml",
    "eslint.config.js",
    "eslint.config.mjs",
  ];
  for (const f of eslintFiles) {
    if (await fileExists(path.join(rootPath, f))) {
      conventions.push({
        category: "formatting",
        rule: `ESLint configured via ${f}`,
        source: f,
        enforced: true,
      });
      break;
    }
  }

  // Prettier
  const prettierFiles = [
    ".prettierrc",
    ".prettierrc.js",
    ".prettierrc.json",
    ".prettierrc.yml",
    ".prettierrc.yaml",
    ".prettierrc.toml",
    "prettier.config.js",
    "prettier.config.mjs",
  ];
  for (const f of prettierFiles) {
    if (await fileExists(path.join(rootPath, f))) {
      conventions.push({
        category: "formatting",
        rule: `Prettier configured via ${f}`,
        source: f,
        enforced: true,
      });
      break;
    }
  }

  // Check package.json for prettier key
  const pkg = await readJsonSafe(path.join(rootPath, "package.json"));
  if (pkg?.prettier) {
    conventions.push({
      category: "formatting",
      rule: "Prettier config embedded in package.json",
      source: "package.json",
      enforced: true,
    });
  }

  // EditorConfig
  if (await fileExists(path.join(rootPath, ".editorconfig"))) {
    const content = await readFileSafe(path.join(rootPath, ".editorconfig"));
    conventions.push({
      category: "formatting",
      rule: "EditorConfig present for cross-editor consistency",
      source: ".editorconfig",
      enforced: true,
    });
    if (content.includes("indent_style = tab")) {
      conventions.push({
        category: "formatting",
        rule: "Indentation: tabs",
        source: ".editorconfig",
        enforced: true,
      });
    } else if (content.includes("indent_style = space")) {
      const sizeMatch = content.match(/indent_size\s*=\s*(\d+)/);
      conventions.push({
        category: "formatting",
        rule: `Indentation: ${sizeMatch ? sizeMatch[1] : "?"} spaces`,
        source: ".editorconfig",
        enforced: true,
      });
    }
  }

  // Biome
  if (await fileExists(path.join(rootPath, "biome.json"))) {
    conventions.push({
      category: "formatting",
      rule: "Biome (formatter + linter) configured",
      source: "biome.json",
      enforced: true,
    });
  }

  // Ruff (Python)
  const ruffFiles = ["ruff.toml", ".ruff.toml"];
  for (const f of ruffFiles) {
    if (await fileExists(path.join(rootPath, f))) {
      conventions.push({
        category: "formatting",
        rule: `Ruff (Python linter/formatter) configured via ${f}`,
        source: f,
        enforced: true,
      });
      break;
    }
  }

  // Black (Python)
  const pyproject = await readFileSafe(path.join(rootPath, "pyproject.toml"));
  if (pyproject.includes("[tool.black]")) {
    conventions.push({
      category: "formatting",
      rule: "Black (Python formatter) configured in pyproject.toml",
      source: "pyproject.toml",
      enforced: true,
    });
  }

  return conventions;
}

/** Detect testing conventions. */
async function detectTesting(rootPath: string): Promise<Convention[]> {
  const conventions: Convention[] = [];
  const pkg = await readJsonSafe(path.join(rootPath, "package.json"));
  const allDeps = {
    ...(pkg?.dependencies ?? {}),
    ...(pkg?.devDependencies ?? {}),
  };

  if (allDeps.jest || (await fileExists(path.join(rootPath, "jest.config.js")))) {
    conventions.push({
      category: "testing",
      rule: "Jest test framework",
      source: "package.json / jest.config.js",
      enforced: true,
    });
  }
  if (allDeps.vitest || (await fileExists(path.join(rootPath, "vitest.config.ts")))) {
    conventions.push({
      category: "testing",
      rule: "Vitest test framework",
      source: "package.json / vitest.config.ts",
      enforced: true,
    });
  }
  if (allDeps.mocha) {
    conventions.push({
      category: "testing",
      rule: "Mocha test framework",
      source: "package.json",
      enforced: true,
    });
  }
  if (allDeps.cypress) {
    conventions.push({
      category: "testing",
      rule: "Cypress E2E testing",
      source: "package.json",
      enforced: true,
    });
  }
  if (allDeps.playwright || allDeps["@playwright/test"]) {
    conventions.push({
      category: "testing",
      rule: "Playwright E2E testing",
      source: "package.json",
      enforced: true,
    });
  }

  // Python testing
  if (await fileExists(path.join(rootPath, "pytest.ini"))) {
    conventions.push({
      category: "testing",
      rule: "pytest configured via pytest.ini",
      source: "pytest.ini",
      enforced: true,
    });
  }
  const pyprojectContent = await readFileSafe(path.join(rootPath, "pyproject.toml"));
  if (pyprojectContent && pyprojectContent.includes("[tool.pytest")) {
    conventions.push({
      category: "testing",
      rule: "pytest configured in pyproject.toml",
      source: "pyproject.toml",
      enforced: true,
    });
  }

  return conventions;
}

/** Detect git conventions (hooks, commit lint, etc.). */
async function detectGitConventions(rootPath: string): Promise<Convention[]> {
  const conventions: Convention[] = [];

  // Husky
  if (await fileExists(path.join(rootPath, ".husky"))) {
    conventions.push({
      category: "git",
      rule: "Husky git hooks configured",
      source: ".husky/",
      enforced: true,
    });
  }

  // lint-staged
  const pkg = await readJsonSafe(path.join(rootPath, "package.json"));
  if (
    pkg?.["lint-staged"] ||
    (await fileExists(path.join(rootPath, ".lintstagedrc"))) ||
    (await fileExists(path.join(rootPath, ".lintstagedrc.json")))
  ) {
    conventions.push({
      category: "git",
      rule: "lint-staged runs linters on staged files before commit",
      source: "package.json / .lintstagedrc",
      enforced: true,
    });
  }

  // commitlint
  if (
    (await fileExists(path.join(rootPath, "commitlint.config.js"))) ||
    (await fileExists(path.join(rootPath, ".commitlintrc.json")))
  ) {
    conventions.push({
      category: "git",
      rule: "Commitlint enforces conventional commit messages",
      source: "commitlint.config.js",
      enforced: true,
    });
  }

  // .gitignore analysis
  if (await fileExists(path.join(rootPath, ".gitignore"))) {
    conventions.push({
      category: "git",
      rule: ".gitignore present",
      source: ".gitignore",
      enforced: true,
    });
  }

  return conventions;
}

/** Detect import / module conventions. */
async function detectImportConventions(rootPath: string): Promise<Convention[]> {
  const conventions: Convention[] = [];

  const tsconfig = await readJsonSafe(path.join(rootPath, "tsconfig.json"));
  if (tsconfig?.compilerOptions?.paths) {
    const aliases = Object.keys(tsconfig.compilerOptions.paths);
    conventions.push({
      category: "imports",
      rule: `TypeScript path aliases: ${aliases.join(", ")}`,
      source: "tsconfig.json",
      enforced: true,
    });
  }
  if (tsconfig?.compilerOptions?.baseUrl) {
    conventions.push({
      category: "imports",
      rule: `TypeScript baseUrl: ${tsconfig.compilerOptions.baseUrl}`,
      source: "tsconfig.json",
      enforced: true,
    });
  }

  // Check for barrel exports pattern
  const barrelFiles = await findFiles(rootPath, "**/index.ts");
  if (barrelFiles.length > 5) {
    conventions.push({
      category: "imports",
      rule: `Barrel export pattern detected (${barrelFiles.length} index.ts files)`,
      source: "codebase",
      enforced: false,
    });
  }

  return conventions;
}

export class ConventionScanner implements Scanner<Convention[]> {
  name = "conventions";

  async scan(rootPath: string): Promise<Convention[]> {
    const [formatting, testing, git, imports] = await Promise.all([
      detectFormatting(rootPath),
      detectTesting(rootPath),
      detectGitConventions(rootPath),
      detectImportConventions(rootPath),
    ]);

    return [...formatting, ...testing, ...git, ...imports];
  }
}
