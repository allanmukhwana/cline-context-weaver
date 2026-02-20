import * as path from "path";
import { Gotcha, FileRef, Scanner } from "../types";
import { readFileSafe, fileExists, findFiles, readJsonSafe } from "./utils";

/** Scan for common configuration gotchas. */
async function scanConfigGotchas(rootPath: string): Promise<Gotcha[]> {
  const gotchas: Gotcha[] = [];

  // Multiple package managers
  const hasNpmLock = await fileExists(path.join(rootPath, "package-lock.json"));
  const hasYarnLock = await fileExists(path.join(rootPath, "yarn.lock"));
  const hasPnpmLock = await fileExists(path.join(rootPath, "pnpm-lock.yaml"));
  const lockCount = [hasNpmLock, hasYarnLock, hasPnpmLock].filter(Boolean).length;

  if (lockCount > 1) {
    const files: FileRef[] = [];
    if (hasNpmLock) files.push({ path: "package-lock.json" });
    if (hasYarnLock) files.push({ path: "yarn.lock" });
    if (hasPnpmLock) files.push({ path: "pnpm-lock.yaml" });
    gotchas.push({
      title: "Multiple package manager lockfiles detected",
      description:
        "Having multiple lockfiles (npm, yarn, pnpm) can cause dependency conflicts. The team should standardize on one package manager.",
      severity: "warning",
      files,
      category: "dependency",
    });
  }

  // No lockfile at all
  if (
    (await fileExists(path.join(rootPath, "package.json"))) &&
    lockCount === 0
  ) {
    gotchas.push({
      title: "No package manager lockfile found",
      description:
        "Without a lockfile, dependency versions may differ between environments, causing hard-to-debug issues.",
      severity: "warning",
      files: [{ path: "package.json" }],
      category: "dependency",
    });
  }

  // .env committed (not in .gitignore)
  if (await fileExists(path.join(rootPath, ".env"))) {
    const gitignore = await readFileSafe(path.join(rootPath, ".gitignore"));
    if (!gitignore.includes(".env")) {
      gotchas.push({
        title: ".env file may be committed to version control",
        description:
          "The .env file exists but is not listed in .gitignore. This could expose secrets in the repository.",
        severity: "critical",
        files: [{ path: ".env" }, { path: ".gitignore" }],
        category: "auth",
      });
    }
  }

  // No .env.example when .env exists
  if (
    (await fileExists(path.join(rootPath, ".env"))) &&
    !(await fileExists(path.join(rootPath, ".env.example"))) &&
    !(await fileExists(path.join(rootPath, ".env.sample"))) &&
    !(await fileExists(path.join(rootPath, ".env.template")))
  ) {
    gotchas.push({
      title: "No .env.example file for onboarding",
      description:
        "A .env file exists but there's no .env.example/.env.sample to guide new developers on required environment variables.",
      severity: "info",
      files: [{ path: ".env" }],
      category: "config",
    });
  }

  return gotchas;
}

/** Scan for deployment gotchas. */
async function scanDeploymentGotchas(rootPath: string): Promise<Gotcha[]> {
  const gotchas: Gotcha[] = [];

  // Dockerfile without .dockerignore
  if (
    (await fileExists(path.join(rootPath, "Dockerfile"))) &&
    !(await fileExists(path.join(rootPath, ".dockerignore")))
  ) {
    gotchas.push({
      title: "Dockerfile exists without .dockerignore",
      description:
        "Without a .dockerignore, Docker may copy unnecessary files (node_modules, .git, etc.) into the image, increasing build time and image size.",
      severity: "warning",
      files: [{ path: "Dockerfile" }],
      category: "deployment",
    });
  }

  // Check for hardcoded localhost/ports in config files
  const configFiles = await findFiles(rootPath, [
    "**/config/**/*.{ts,js,json,yml,yaml}",
    "**/next.config.*",
    "**/vite.config.*",
    "**/webpack.config.*",
  ]);

  for (const f of configFiles.slice(0, 20)) {
    const content = await readFileSafe(path.join(rootPath, f));
    if (
      content.includes("localhost") &&
      !f.includes("test") &&
      !f.includes("spec") &&
      !f.includes("example")
    ) {
      gotchas.push({
        title: `Hardcoded localhost reference in ${f}`,
        description:
          "Hardcoded localhost references in config files may break in production or CI environments. Consider using environment variables.",
        severity: "info",
        files: [{ path: f }],
        category: "deployment",
      });
      break; // Only report once
    }
  }

  return gotchas;
}

/** Scan for data / database gotchas. */
async function scanDataGotchas(rootPath: string): Promise<Gotcha[]> {
  const gotchas: Gotcha[] = [];

  // Prisma without migration
  if (
    (await fileExists(path.join(rootPath, "prisma", "schema.prisma"))) &&
    (await findFiles(rootPath, "**/prisma/migrations/**")).length === 0
  ) {
    gotchas.push({
      title: "Prisma schema exists but no migrations found",
      description:
        "The Prisma schema exists but there are no migrations. New developers need to run `npx prisma migrate dev` to set up the database.",
      severity: "warning",
      files: [{ path: "prisma/schema.prisma" }],
      category: "data",
    });
  }

  return gotchas;
}

/** Scan for testing gotchas. */
async function scanTestingGotchas(rootPath: string): Promise<Gotcha[]> {
  const gotchas: Gotcha[] = [];
  const pkg = await readJsonSafe(path.join(rootPath, "package.json"));

  if (pkg) {
    const allDeps = {
      ...(pkg.dependencies ?? {}),
      ...(pkg.devDependencies ?? {}),
    };

    // Test framework present but no test script
    const hasTestFramework =
      allDeps.jest || allDeps.vitest || allDeps.mocha || allDeps.ava;
    if (hasTestFramework && !pkg.scripts?.test) {
      gotchas.push({
        title: "Test framework installed but no test script defined",
        description:
          'A test framework is in dependencies but `npm test` is not configured in package.json scripts. Add a "test" script.',
        severity: "warning",
        files: [{ path: "package.json" }],
        category: "testing",
      });
    }
  }

  // Check for test files existence
  const testFiles = await findFiles(rootPath, [
    "**/*.test.{ts,tsx,js,jsx}",
    "**/*.spec.{ts,tsx,js,jsx}",
    "**/__tests__/**/*.{ts,tsx,js,jsx}",
    "**/test_*.py",
    "**/*_test.py",
    "**/*_test.go",
  ]);

  if (testFiles.length === 0) {
    gotchas.push({
      title: "No test files found in the repository",
      description:
        "No test files were detected. Consider adding tests to improve code reliability and onboarding confidence.",
      severity: "info",
      files: [],
      category: "testing",
    });
  }

  return gotchas;
}

/** Scan for dependency gotchas. */
async function scanDependencyGotchas(rootPath: string): Promise<Gotcha[]> {
  const gotchas: Gotcha[] = [];
  const pkg = await readJsonSafe(path.join(rootPath, "package.json"));

  if (pkg) {
    // Check for deprecated or known-problematic packages
    const allDeps = {
      ...(pkg.dependencies ?? {}),
      ...(pkg.devDependencies ?? {}),
    };

    if (allDeps.moment) {
      gotchas.push({
        title: "moment.js is in dependencies",
        description:
          "moment.js is in maintenance mode and adds significant bundle size. Consider migrating to date-fns, dayjs, or Temporal API.",
        severity: "info",
        files: [{ path: "package.json" }],
        category: "dependency",
      });
    }

    if (allDeps.request) {
      gotchas.push({
        title: "Deprecated 'request' package in dependencies",
        description:
          "The 'request' package has been deprecated. Consider using fetch, axios, undici, or got instead.",
        severity: "warning",
        files: [{ path: "package.json" }],
        category: "dependency",
      });
    }

    // Peer dependency issues: engines field missing
    if (!pkg.engines) {
      gotchas.push({
        title: "No engines field in package.json",
        description:
          "Without an engines field, contributors may use incompatible Node.js versions. Consider specifying the required Node version.",
        severity: "info",
        files: [{ path: "package.json" }],
        category: "dependency",
      });
    }
  }

  return gotchas;
}

/** Scan for TODO/FIXME/HACK comments as potential gotchas. */
async function scanCodeAnnotations(rootPath: string): Promise<Gotcha[]> {
  const gotchas: Gotcha[] = [];

  const codeFiles = await findFiles(rootPath, [
    "**/*.ts",
    "**/*.tsx",
    "**/*.js",
    "**/*.jsx",
    "**/*.py",
    "**/*.go",
    "**/*.rs",
    "**/*.java",
    "**/*.rb",
  ]);

  let hackCount = 0;
  let fixmeCount = 0;
  const hackFiles: FileRef[] = [];

  for (const f of codeFiles.slice(0, 200)) {
    const content = await readFileSafe(path.join(rootPath, f));
    const lines = content.split("\n");

    for (let i = 0; i < lines.length; i++) {
      if (/\bHACK\b/i.test(lines[i])) {
        hackCount++;
        if (hackFiles.length < 5) {
          hackFiles.push({
            path: f,
            startLine: i + 1,
            description: lines[i].trim().substring(0, 120),
          });
        }
      }
      if (/\bFIXME\b/i.test(lines[i])) {
        fixmeCount++;
      }
    }
  }

  if (hackCount > 0) {
    gotchas.push({
      title: `${hackCount} HACK comment(s) found in codebase`,
      description:
        "HACK comments indicate workarounds that may need attention. Review these before making changes in affected areas.",
      severity: "warning",
      files: hackFiles,
      category: "other",
    });
  }

  if (fixmeCount > 3) {
    gotchas.push({
      title: `${fixmeCount} FIXME comment(s) found in codebase`,
      description:
        "Multiple FIXME comments indicate known issues. Be aware of these when working in related areas.",
      severity: "info",
      files: [],
      category: "other",
    });
  }

  return gotchas;
}

export class GotchaScanner implements Scanner<Gotcha[]> {
  name = "gotchas";

  async scan(rootPath: string): Promise<Gotcha[]> {
    const [config, deployment, data, testing, deps, annotations] =
      await Promise.all([
        scanConfigGotchas(rootPath),
        scanDeploymentGotchas(rootPath),
        scanDataGotchas(rootPath),
        scanTestingGotchas(rootPath),
        scanDependencyGotchas(rootPath),
        scanCodeAnnotations(rootPath),
      ]);

    return [
      ...config,
      ...deployment,
      ...data,
      ...testing,
      ...deps,
      ...annotations,
    ];
  }
}
