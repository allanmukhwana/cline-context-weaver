import * as path from "path";
import { OnboardingContext } from "./types";
import {
  ArchitectureScanner,
  ConventionScanner,
  DbSchemaScanner,
  EnvScanner,
  GotchaScanner,
} from "./scanners";

/**
 * Orchestrates all scanners and merges their outputs into a single OnboardingContext.
 */
export class ContextAggregator {
  private architectureScanner = new ArchitectureScanner();
  private conventionScanner = new ConventionScanner();
  private dbSchemaScanner = new DbSchemaScanner();
  private envScanner = new EnvScanner();
  private gotchaScanner = new GotchaScanner();

  async aggregate(rootPath: string): Promise<OnboardingContext> {
    const repoName = path.basename(rootPath);

    const [archResult, conventions, dbSchema, environment, gotchas] =
      await Promise.all([
        this.architectureScanner.scan(rootPath),
        this.conventionScanner.scan(rootPath),
        this.dbSchemaScanner.scan(rootPath),
        this.envScanner.scan(rootPath),
        this.gotchaScanner.scan(rootPath),
      ]);

    return {
      repoName,
      scannedAt: new Date().toISOString(),
      stack: archResult.stack,
      architecture: archResult.architecture,
      conventions,
      dbSchema,
      environment,
      gotchas,
    };
  }
}
