import * as fs from "fs";
import * as path from "path";
import { glob } from "glob";

/** Read a file safely, returning empty string on failure. */
export async function readFileSafe(filePath: string): Promise<string> {
  try {
    return await fs.promises.readFile(filePath, "utf-8");
  } catch {
    return "";
  }
}

/** Check if a file exists. */
export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.promises.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/** Glob files relative to root, respecting .gitignore by default. */
export async function findFiles(
  rootPath: string,
  pattern: string | string[],
  options?: { ignore?: string[] }
): Promise<string[]> {
  const patterns = Array.isArray(pattern) ? pattern : [pattern];
  const results: string[] = [];
  for (const p of patterns) {
    const matches = await glob(p, {
      cwd: rootPath,
      nodir: true,
      dot: true,
      ignore: options?.ignore ?? [
        "**/node_modules/**",
        "**/.git/**",
        "**/dist/**",
        "**/build/**",
        "**/out/**",
        "**/.next/**",
        "**/vendor/**",
        "**/__pycache__/**",
        "**/target/**",
      ],
    });
    results.push(...matches);
  }
  return [...new Set(results)];
}

/** Read JSON file safely, returning null on failure. */
export async function readJsonSafe(filePath: string): Promise<any | null> {
  const content = await readFileSafe(filePath);
  if (!content) return null;
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/** Extract top-level directory names from a root path. */
export async function getTopLevelDirs(rootPath: string): Promise<string[]> {
  try {
    const entries = await fs.promises.readdir(rootPath, {
      withFileTypes: true,
    });
    return entries
      .filter(
        (e) =>
          e.isDirectory() &&
          !e.name.startsWith(".") &&
          e.name !== "node_modules" &&
          e.name !== "vendor" &&
          e.name !== "__pycache__" &&
          e.name !== "target" &&
          e.name !== "dist" &&
          e.name !== "build" &&
          e.name !== "out"
      )
      .map((e) => e.name);
  } catch {
    return [];
  }
}

/** Count files matching a pattern under a directory. */
export async function countFiles(
  rootPath: string,
  pattern: string
): Promise<number> {
  const files = await findFiles(rootPath, pattern);
  return files.length;
}

/** Extract lines matching a regex from file content. */
export function extractMatches(
  content: string,
  regex: RegExp
): { line: number; match: string; text: string }[] {
  const lines = content.split("\n");
  const results: { line: number; match: string; text: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(regex);
    if (m) {
      results.push({ line: i + 1, match: m[0], text: lines[i].trim() });
    }
  }
  return results;
}
