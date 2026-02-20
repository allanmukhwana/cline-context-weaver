import * as path from "path";
import { DbSchemaInfo, Scanner } from "../types";
import { readFileSafe, fileExists, findFiles, readJsonSafe } from "./utils";

/** Extract table names from SQL content. */
function extractTablesFromSQL(sql: string): string[] {
  const tables: string[] = [];
  const createRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?(\w+)[`"']?/gi;
  let match: RegExpExecArray | null;
  while ((match = createRegex.exec(sql)) !== null) {
    tables.push(match[1]);
  }
  return tables;
}

/** Extract model names from Prisma schema. */
function extractPrismaModels(content: string): string[] {
  const models: string[] = [];
  const regex = /model\s+(\w+)\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    models.push(match[1]);
  }
  return models;
}

/** Scan for Prisma schema. */
async function scanPrisma(rootPath: string): Promise<DbSchemaInfo[]> {
  const results: DbSchemaInfo[] = [];
  const prismaFiles = await findFiles(rootPath, "**/prisma/schema.prisma");

  for (const f of prismaFiles) {
    const content = await readFileSafe(path.join(rootPath, f));
    const models = extractPrismaModels(content);
    results.push({
      type: "schema_file",
      path: f,
      tables: models,
      description: `Prisma schema with ${models.length} models: ${models.slice(0, 10).join(", ")}${models.length > 10 ? "..." : ""}`,
    });
  }

  // Prisma migrations
  const migrations = await findFiles(rootPath, "**/prisma/migrations/**/migration.sql");
  if (migrations.length > 0) {
    results.push({
      type: "migration",
      path: "prisma/migrations/",
      description: `${migrations.length} Prisma migration(s) found`,
    });
  }

  return results;
}

/** Scan for TypeORM / Sequelize / Mongoose models. */
async function scanOrmModels(rootPath: string): Promise<DbSchemaInfo[]> {
  const results: DbSchemaInfo[] = [];

  // TypeORM entities
  const entityFiles = await findFiles(rootPath, [
    "**/*.entity.ts",
    "**/*.entity.js",
    "**/entities/**/*.ts",
    "**/entities/**/*.js",
  ]);
  if (entityFiles.length > 0) {
    results.push({
      type: "model",
      path: entityFiles[0],
      tables: entityFiles.map((f) => {
        const base = path.basename(f, path.extname(f)).replace(".entity", "");
        return base.charAt(0).toUpperCase() + base.slice(1);
      }),
      description: `${entityFiles.length} TypeORM entity file(s) detected`,
    });
  }

  // Sequelize models
  const sequelizeModels = await findFiles(rootPath, "**/models/**/*.{ts,js}");
  const pkg = await readJsonSafe(path.join(rootPath, "package.json"));
  if (
    sequelizeModels.length > 0 &&
    (pkg?.dependencies?.sequelize || pkg?.dependencies?.["sequelize-typescript"])
  ) {
    results.push({
      type: "model",
      path: "models/",
      description: `${sequelizeModels.length} Sequelize model file(s) detected`,
    });
  }

  // Mongoose schemas
  const mongooseSchemas = await findFiles(rootPath, [
    "**/*.schema.ts",
    "**/*.schema.js",
    "**/schemas/**/*.ts",
    "**/schemas/**/*.js",
  ]);
  if (
    mongooseSchemas.length > 0 &&
    (pkg?.dependencies?.mongoose || pkg?.dependencies?.mongodb)
  ) {
    results.push({
      type: "model",
      path: mongooseSchemas[0],
      tables: mongooseSchemas.map((f) =>
        path.basename(f, path.extname(f)).replace(".schema", "")
      ),
      description: `${mongooseSchemas.length} Mongoose schema file(s) detected`,
    });
  }

  return results;
}

/** Scan for raw SQL migrations. */
async function scanSqlMigrations(rootPath: string): Promise<DbSchemaInfo[]> {
  const results: DbSchemaInfo[] = [];

  const migrationPatterns = [
    "**/migrations/**/*.sql",
    "**/db/migrate/**/*.rb",
    "**/alembic/versions/**/*.py",
    "**/flyway/**/*.sql",
    "**/knex/migrations/**/*.{ts,js}",
  ];

  const migrationFiles = await findFiles(rootPath, migrationPatterns);
  if (migrationFiles.length > 0) {
    // Sample first few for table names
    const allTables: string[] = [];
    for (const f of migrationFiles.slice(0, 10)) {
      const content = await readFileSafe(path.join(rootPath, f));
      allTables.push(...extractTablesFromSQL(content));
    }
    const uniqueTables = [...new Set(allTables)];

    results.push({
      type: "migration",
      path: migrationFiles[0],
      tables: uniqueTables,
      description: `${migrationFiles.length} SQL migration(s) found${uniqueTables.length > 0 ? `, tables: ${uniqueTables.slice(0, 10).join(", ")}` : ""}`,
    });
  }

  return results;
}

/** Scan for seed files. */
async function scanSeeds(rootPath: string): Promise<DbSchemaInfo[]> {
  const results: DbSchemaInfo[] = [];
  const seedFiles = await findFiles(rootPath, [
    "**/seeds/**/*",
    "**/seeders/**/*",
    "**/db/seeds/**/*",
    "**/prisma/seed.*",
  ]);

  if (seedFiles.length > 0) {
    results.push({
      type: "seed",
      path: seedFiles[0],
      description: `${seedFiles.length} seed file(s) found for populating dev/test data`,
    });
  }

  return results;
}

/** Scan for Drizzle ORM schema. */
async function scanDrizzle(rootPath: string): Promise<DbSchemaInfo[]> {
  const results: DbSchemaInfo[] = [];
  const pkg = await readJsonSafe(path.join(rootPath, "package.json"));
  if (pkg?.dependencies?.["drizzle-orm"] || pkg?.devDependencies?.["drizzle-kit"]) {
    const schemaFiles = await findFiles(rootPath, [
      "**/drizzle/**/*.ts",
      "**/schema.ts",
      "**/db/schema.ts",
    ]);
    if (schemaFiles.length > 0) {
      results.push({
        type: "schema_file",
        path: schemaFiles[0],
        description: `Drizzle ORM schema detected (${schemaFiles.length} file(s))`,
      });
    }
  }
  return results;
}

export class DbSchemaScanner implements Scanner<DbSchemaInfo[]> {
  name = "dbSchema";

  async scan(rootPath: string): Promise<DbSchemaInfo[]> {
    const [prisma, orm, sql, seeds, drizzle] = await Promise.all([
      scanPrisma(rootPath),
      scanOrmModels(rootPath),
      scanSqlMigrations(rootPath),
      scanSeeds(rootPath),
      scanDrizzle(rootPath),
    ]);

    return [...prisma, ...orm, ...sql, ...seeds, ...drizzle];
  }
}
