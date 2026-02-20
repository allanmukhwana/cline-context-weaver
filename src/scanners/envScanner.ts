import * as path from "path";
import { EnvEntry, Scanner } from "../types";
import { readFileSafe, fileExists, findFiles } from "./utils";

/** Known secret key patterns. */
const SECRET_PATTERNS = [
  /secret/i,
  /password/i,
  /passwd/i,
  /token/i,
  /api_key/i,
  /apikey/i,
  /private_key/i,
  /auth/i,
  /credential/i,
  /encryption/i,
  /jwt/i,
  /signing/i,
  /smtp_pass/i,
  /aws_secret/i,
  /stripe_secret/i,
];

/** Parse a .env-style file into entries. */
function parseEnvFile(
  content: string,
  source: string
): EnvEntry[] {
  const entries: EnvEntry[] = [];
  const lines = content.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;

    const key = trimmed.substring(0, eqIndex).trim();
    const value = trimmed.substring(eqIndex + 1).trim();

    if (!key) continue;

    const hasDefault = value.length > 0 && value !== '""' && value !== "''";
    const isSecret = SECRET_PATTERNS.some((p) => p.test(key));

    entries.push({
      key,
      source,
      hasDefault,
      isSecret,
    });
  }

  return entries;
}

/** Scan .env files. */
async function scanEnvFiles(rootPath: string): Promise<EnvEntry[]> {
  const entries: EnvEntry[] = [];

  const envFileNames = [
    ".env",
    ".env.example",
    ".env.sample",
    ".env.template",
    ".env.local",
    ".env.development",
    ".env.production",
    ".env.test",
    ".env.staging",
  ];

  for (const name of envFileNames) {
    const filePath = path.join(rootPath, name);
    if (await fileExists(filePath)) {
      const content = await readFileSafe(filePath);
      const parsed = parseEnvFile(content, name);
      entries.push(...parsed);
    }
  }

  return entries;
}

/** Scan for environment references in code (process.env.*, os.environ, etc.). */
async function scanCodeEnvRefs(rootPath: string): Promise<EnvEntry[]> {
  const entries: EnvEntry[] = [];
  const seen = new Set<string>();

  // Scan JS/TS files for process.env references
  const jsFiles = await findFiles(rootPath, ["**/*.ts", "**/*.js", "**/*.tsx", "**/*.jsx"]);

  const processEnvRegex = /process\.env\.([A-Z_][A-Z0-9_]*)/g;
  const importMetaRegex = /import\.meta\.env\.([A-Z_][A-Z0-9_]*)/g;

  for (const f of jsFiles.slice(0, 100)) {
    const content = await readFileSafe(path.join(rootPath, f));
    let match: RegExpExecArray | null;

    for (const regex of [processEnvRegex, importMetaRegex]) {
      regex.lastIndex = 0;
      while ((match = regex.exec(content)) !== null) {
        const key = match[1];
        if (!seen.has(key)) {
          seen.add(key);
          entries.push({
            key,
            source: `code reference (${f})`,
            hasDefault: false,
            isSecret: SECRET_PATTERNS.some((p) => p.test(key)),
          });
        }
      }
    }
  }

  // Scan Python files for os.environ / os.getenv references
  const pyFiles = await findFiles(rootPath, "**/*.py");
  const osEnvironRegex = /os\.environ(?:\.get)?\s*\[\s*["']([^"']+)["']\s*\]/g;
  const osGetenvRegex = /os\.getenv\s*\(\s*["']([^"']+)["']/g;

  for (const f of pyFiles.slice(0, 100)) {
    const content = await readFileSafe(path.join(rootPath, f));
    let match: RegExpExecArray | null;

    for (const regex of [osEnvironRegex, osGetenvRegex]) {
      regex.lastIndex = 0;
      while ((match = regex.exec(content)) !== null) {
        const key = match[1];
        if (!seen.has(key)) {
          seen.add(key);
          entries.push({
            key,
            source: `code reference (${f})`,
            hasDefault: false,
            isSecret: SECRET_PATTERNS.some((p) => p.test(key)),
          });
        }
      }
    }
  }

  return entries;
}

/** Scan Docker / docker-compose for environment definitions. */
async function scanDockerEnv(rootPath: string): Promise<EnvEntry[]> {
  const entries: EnvEntry[] = [];
  const seen = new Set<string>();

  const composeFiles = [
    "docker-compose.yml",
    "docker-compose.yaml",
    "compose.yml",
    "compose.yaml",
  ];

  for (const name of composeFiles) {
    const filePath = path.join(rootPath, name);
    if (await fileExists(filePath)) {
      const content = await readFileSafe(filePath);
      // Simple regex to find environment entries in compose files
      const envRegex = /^\s*-?\s*([A-Z_][A-Z0-9_]*)(?:=(.*))?$/gm;
      let match: RegExpExecArray | null;
      while ((match = envRegex.exec(content)) !== null) {
        const key = match[1];
        if (!seen.has(key) && key.length > 2) {
          seen.add(key);
          entries.push({
            key,
            source: name,
            hasDefault: !!match[2],
            isSecret: SECRET_PATTERNS.some((p) => p.test(key)),
          });
        }
      }
    }
  }

  return entries;
}

export class EnvScanner implements Scanner<EnvEntry[]> {
  name = "environment";

  async scan(rootPath: string): Promise<EnvEntry[]> {
    const [envFiles, codeRefs, dockerEnv] = await Promise.all([
      scanEnvFiles(rootPath),
      scanCodeEnvRefs(rootPath),
      scanDockerEnv(rootPath),
    ]);

    // Merge: prefer .env file entries, supplement with code refs
    const merged = new Map<string, EnvEntry>();
    for (const entry of [...envFiles, ...dockerEnv, ...codeRefs]) {
      if (!merged.has(entry.key)) {
        merged.set(entry.key, entry);
      } else {
        // Merge info: if env file has default but code ref doesn't, keep env file version
        const existing = merged.get(entry.key)!;
        if (!existing.hasDefault && entry.hasDefault) {
          merged.set(entry.key, entry);
        }
      }
    }

    return Array.from(merged.values());
  }
}
