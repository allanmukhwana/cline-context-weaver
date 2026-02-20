import * as path from "path";
import {
  ArchitectureLayer,
  FileRef,
  Scanner,
  StackEntry,
} from "../types";
import {
  readFileSafe,
  readJsonSafe,
  fileExists,
  findFiles,
  getTopLevelDirs,
  countFiles,
} from "./utils";

/** Known framework signatures mapped to detection logic. */
const FRAMEWORK_SIGNATURES: {
  name: string;
  role: StackEntry["role"];
  detect: (root: string) => Promise<boolean>;
}[] = [
  {
    name: "Next.js",
    role: "framework",
    detect: async (r) =>
      (await fileExists(path.join(r, "next.config.js"))) ||
      (await fileExists(path.join(r, "next.config.mjs"))) ||
      (await fileExists(path.join(r, "next.config.ts"))),
  },
  {
    name: "React",
    role: "framework",
    detect: async (r) => {
      const pkg = await readJsonSafe(path.join(r, "package.json"));
      return !!(pkg?.dependencies?.react || pkg?.devDependencies?.react);
    },
  },
  {
    name: "Vue",
    role: "framework",
    detect: async (r) => {
      const pkg = await readJsonSafe(path.join(r, "package.json"));
      return !!(pkg?.dependencies?.vue || pkg?.devDependencies?.vue);
    },
  },
  {
    name: "Angular",
    role: "framework",
    detect: async (r) => fileExists(path.join(r, "angular.json")),
  },
  {
    name: "Svelte",
    role: "framework",
    detect: async (r) =>
      (await fileExists(path.join(r, "svelte.config.js"))) ||
      (await fileExists(path.join(r, "svelte.config.ts"))),
  },
  {
    name: "Express",
    role: "framework",
    detect: async (r) => {
      const pkg = await readJsonSafe(path.join(r, "package.json"));
      return !!(pkg?.dependencies?.express);
    },
  },
  {
    name: "FastAPI",
    role: "framework",
    detect: async (r) => {
      const req = await readFileSafe(path.join(r, "requirements.txt"));
      const pyproject = await readFileSafe(path.join(r, "pyproject.toml"));
      return req.includes("fastapi") || pyproject.includes("fastapi");
    },
  },
  {
    name: "Django",
    role: "framework",
    detect: async (r) =>
      (await fileExists(path.join(r, "manage.py"))) &&
      (await findFiles(r, "**/settings.py")).length > 0,
  },
  {
    name: "Flask",
    role: "framework",
    detect: async (r) => {
      const req = await readFileSafe(path.join(r, "requirements.txt"));
      return req.includes("flask") || req.includes("Flask");
    },
  },
  {
    name: "Rails",
    role: "framework",
    detect: async (r) =>
      (await fileExists(path.join(r, "Gemfile"))) &&
      (await fileExists(path.join(r, "config", "routes.rb"))),
  },
  {
    name: "Spring Boot",
    role: "framework",
    detect: async (r) => {
      const pom = await readFileSafe(path.join(r, "pom.xml"));
      const gradle = await readFileSafe(path.join(r, "build.gradle"));
      return (
        pom.includes("spring-boot") || gradle.includes("spring-boot")
      );
    },
  },
  {
    name: "Docker",
    role: "tool",
    detect: async (r) =>
      (await fileExists(path.join(r, "Dockerfile"))) ||
      (await fileExists(path.join(r, "docker-compose.yml"))) ||
      (await fileExists(path.join(r, "docker-compose.yaml"))),
  },
  {
    name: "Terraform",
    role: "tool",
    detect: async (r) => (await findFiles(r, "**/*.tf")).length > 0,
  },
];

/** Well-known directory roles. */
const DIR_ROLES: Record<string, string> = {
  src: "Main source code",
  lib: "Library / shared utilities",
  app: "Application entry / pages",
  pages: "Page-based routing (Next.js / Nuxt)",
  api: "API routes or handlers",
  routes: "Route definitions",
  controllers: "Request controllers (MVC)",
  models: "Data models / ORM entities",
  services: "Business logic / service layer",
  middleware: "Middleware functions",
  utils: "Utility / helper functions",
  helpers: "Helper functions",
  components: "UI components",
  hooks: "React / custom hooks",
  store: "State management",
  stores: "State management stores",
  config: "Configuration files",
  scripts: "Build / utility scripts",
  test: "Test files",
  tests: "Test files",
  __tests__: "Test files (Jest convention)",
  spec: "Test specifications",
  migrations: "Database migrations",
  db: "Database related files",
  prisma: "Prisma ORM schema & migrations",
  public: "Static / public assets",
  static: "Static assets",
  assets: "Asset files (images, fonts, etc.)",
  styles: "Stylesheets",
  types: "TypeScript type definitions",
  interfaces: "Interface definitions",
  docs: "Documentation",
  deploy: "Deployment configurations",
  infra: "Infrastructure as code",
  ".github": "GitHub Actions & config",
  ".circleci": "CircleCI config",
};

/** Detect programming languages by file extensions. */
async function detectLanguages(rootPath: string): Promise<StackEntry[]> {
  const langMap: Record<string, { name: string; exts: string[] }> = {
    TypeScript: { name: "TypeScript", exts: ["ts", "tsx"] },
    JavaScript: { name: "JavaScript", exts: ["js", "jsx", "mjs", "cjs"] },
    Python: { name: "Python", exts: ["py"] },
    Go: { name: "Go", exts: ["go"] },
    Rust: { name: "Rust", exts: ["rs"] },
    Java: { name: "Java", exts: ["java"] },
    Ruby: { name: "Ruby", exts: ["rb"] },
    PHP: { name: "PHP", exts: ["php"] },
    CSharp: { name: "C#", exts: ["cs"] },
    Kotlin: { name: "Kotlin", exts: ["kt", "kts"] },
    Swift: { name: "Swift", exts: ["swift"] },
  };

  const results: StackEntry[] = [];
  for (const [, lang] of Object.entries(langMap)) {
    const patterns = lang.exts.map((e) => `**/*.${e}`);
    const count = (await findFiles(rootPath, patterns)).length;
    if (count > 0) {
      results.push({ name: lang.name, role: "language" });
    }
  }
  return results;
}

/** Detect package manager / runtime. */
async function detectRuntime(rootPath: string): Promise<StackEntry[]> {
  const entries: StackEntry[] = [];

  if (await fileExists(path.join(rootPath, "package.json"))) {
    const pkg = await readJsonSafe(path.join(rootPath, "package.json"));
    const nodeVersion = pkg?.engines?.node;
    entries.push({ name: "Node.js", role: "runtime", version: nodeVersion });
  }
  if (await fileExists(path.join(rootPath, "go.mod"))) {
    const content = await readFileSafe(path.join(rootPath, "go.mod"));
    const m = content.match(/^go\s+(\S+)/m);
    entries.push({ name: "Go", role: "runtime", version: m?.[1] });
  }
  if (
    (await fileExists(path.join(rootPath, "Cargo.toml")))
  ) {
    entries.push({ name: "Rust / Cargo", role: "runtime" });
  }
  if (await fileExists(path.join(rootPath, "pyproject.toml"))) {
    entries.push({ name: "Python (pyproject)", role: "runtime" });
  } else if (await fileExists(path.join(rootPath, "requirements.txt"))) {
    entries.push({ name: "Python (pip)", role: "runtime" });
  }

  return entries;
}

/** Build architecture layers from top-level directories. */
async function buildLayers(
  rootPath: string
): Promise<ArchitectureLayer[]> {
  const dirs = await getTopLevelDirs(rootPath);
  const layers: ArchitectureLayer[] = [];

  for (const dir of dirs) {
    const description =
      DIR_ROLES[dir] ?? `Project directory: ${dir}`;
    const fullDir = path.join(rootPath, dir);

    // Find potential entry points
    const entryPoints: FileRef[] = [];
    const indexFiles = await findFiles(fullDir, [
      "index.*",
      "main.*",
      "app.*",
      "server.*",
      "mod.*",
    ]);
    for (const f of indexFiles.slice(0, 3)) {
      entryPoints.push({
        path: path.join(dir, f),
        description: `Entry point in ${dir}/`,
      });
    }

    layers.push({
      name: dir,
      description,
      directories: [dir],
      entryPoints,
      dependencies: [],
    });
  }

  return layers;
}

export class ArchitectureScanner
  implements Scanner<{ stack: StackEntry[]; architecture: ArchitectureLayer[] }>
{
  name = "architecture";

  async scan(
    rootPath: string
  ): Promise<{ stack: StackEntry[]; architecture: ArchitectureLayer[] }> {
    // Detect stack
    const languages = await detectLanguages(rootPath);
    const runtimes = await detectRuntime(rootPath);
    const frameworks: StackEntry[] = [];

    for (const sig of FRAMEWORK_SIGNATURES) {
      try {
        if (await sig.detect(rootPath)) {
          frameworks.push({ name: sig.name, role: sig.role });
        }
      } catch {
        // skip detection errors
      }
    }

    const stack = [...languages, ...runtimes, ...frameworks];

    // Build architecture layers
    const architecture = await buildLayers(rootPath);

    return { stack, architecture };
  }
}
