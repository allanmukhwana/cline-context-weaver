import * as path from "path";
import * as fs from "fs";
import { ContextAggregator } from "./contextAggregator";
import { TourGenerator } from "./tourGenerator";
import { MarkdownExporter } from "./markdownExporter";

async function main() {
  const root = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
  console.log(`Scanning repository at ${root}...`);

  const aggregator = new ContextAggregator();
  const context = await aggregator.aggregate(root);

  const generator = new TourGenerator();
  const tour = generator.generate(context);

  const outputDir = path.join(root, ".context-weaver");
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  fs.writeFileSync(
    path.join(outputDir, "onboarding-context.json"),
    JSON.stringify(context, null, 2)
  );
  fs.writeFileSync(
    path.join(outputDir, "guided-tour.json"),
    JSON.stringify(tour, null, 2)
  );

  const exporter = new MarkdownExporter();
  fs.writeFileSync(
    path.join(outputDir, "ONBOARDING.md"),
    exporter.exportContext(context)
  );
  fs.writeFileSync(
    path.join(outputDir, "TOUR.md"),
    exporter.exportTour(tour)
  );

  console.log("Scan complete. Output saved to .context-weaver/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});