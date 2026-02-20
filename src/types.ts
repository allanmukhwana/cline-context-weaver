/**
 * Core types for Context Weaver onboarding context model.
 */

/** Severity of a gotcha or warning discovered during scanning. */
export type Severity = "info" | "warning" | "critical";

/** A single file or directory reference with optional line range. */
export interface FileRef {
  path: string;
  startLine?: number;
  endLine?: number;
  description?: string;
}

/** Detected project language / framework stack entry. */
export interface StackEntry {
  name: string;
  version?: string;
  role: "language" | "framework" | "library" | "tool" | "runtime";
}

/** Architecture layer or module detected in the repo. */
export interface ArchitectureLayer {
  name: string;
  description: string;
  directories: string[];
  entryPoints: FileRef[];
  dependencies: string[];
}

/** A coding convention detected from config or code patterns. */
export interface Convention {
  category: "formatting" | "naming" | "testing" | "git" | "imports" | "other";
  rule: string;
  source: string;
  enforced: boolean;
}

/** A database schema artifact found in the repo. */
export interface DbSchemaInfo {
  type: "migration" | "model" | "schema_file" | "orm_config" | "seed";
  path: string;
  tables?: string[];
  description: string;
}

/** An environment variable or config entry. */
export interface EnvEntry {
  key: string;
  source: string;
  hasDefault: boolean;
  isSecret: boolean;
  description?: string;
}

/** A "gotcha" — a non-obvious pitfall or important note for newcomers. */
export interface Gotcha {
  title: string;
  description: string;
  severity: Severity;
  files: FileRef[];
  category: "config" | "deployment" | "data" | "auth" | "performance" | "testing" | "dependency" | "other";
}

/** The full onboarding context produced by all scanners. */
export interface OnboardingContext {
  repoName: string;
  scannedAt: string;
  stack: StackEntry[];
  architecture: ArchitectureLayer[];
  conventions: Convention[];
  dbSchema: DbSchemaInfo[];
  environment: EnvEntry[];
  gotchas: Gotcha[];
}

/** A single step in the interactive guided tour. */
export interface TourStep {
  id: string;
  order: number;
  title: string;
  body: string;
  section: "overview" | "architecture" | "conventions" | "database" | "environment" | "gotchas";
  files: FileRef[];
  tags: string[];
}

/** The full guided tour. */
export interface GuidedTour {
  repoName: string;
  generatedAt: string;
  steps: TourStep[];
}

/** Interface that all scanners implement. */
export interface Scanner<T> {
  name: string;
  scan(rootPath: string): Promise<T>;
}
