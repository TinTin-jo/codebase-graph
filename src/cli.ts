#!/usr/bin/env -S npx tsx
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Command, InvalidArgumentError } from "commander";
import { assembleGraph, serializeGraph } from "./build.ts";
import { loadGraphFile } from "./cluster/input.ts";
import { DEFAULT_CLUSTER_PARAMS } from "./cluster/types.ts";
import { loadProject, type LoadedProject } from "./load.ts";

const program = new Command();

program.name("codemap").description("File-level dependency graph for TypeScript projects");

program
  .command("analyze")
  .argument("<path>", "tsconfig file or project directory (project references are followed)")
  .option("-o, --output <file>", "output path", "graph.json")
  .option("--include-tests", "include test files", false)
  .action((entry: string, opts: { output: string; includeTests: boolean }) => {
    const loaded = loadProject(entry, { includeTests: opts.includeTests });
    printDiscovery(loaded);
    const graph = assembleGraph(loaded);
    writeFileSync(opts.output, serializeGraph(graph));
    console.log(`Wrote ${graph.nodes.length} nodes, ${graph.edges.length} edges to ${opts.output}`);
  });

program
  .command("cluster")
  .argument("<graph>", "graph.json produced by `codemap analyze`")
  .option("-o, --output <file>", "output path", "clusters.json")
  .option("--seed <n>", "random seed for Louvain", parseInteger, DEFAULT_CLUSTER_PARAMS.seed)
  .option("--resolution <r>", "Louvain resolution (higher → more, smaller clusters)", parsePositive, DEFAULT_CLUSTER_PARAMS.resolution)
  .option("--no-hub-normalization", "use fact-layer weights as is (no √degree damping of hub files)")
  .action((file: string, _opts: { output: string; seed: number; resolution: number; hubNormalization: boolean }) => {
    const graph = loadGraphFile(file);
    console.error(`Read ${graph.nodes.length} nodes, ${graph.edges.length} edges from ${file}`);
    throw new Error("clustering is not implemented yet");
  });

function parseInteger(value: string): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new InvalidArgumentError("expected an integer");
  return n;
}

function parsePositive(value: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new InvalidArgumentError("expected a positive number");
  return n;
}

/** Discovery table on stderr: which configs were found and how many files each owns. */
function printDiscovery({ root, units }: LoadedProject): void {
  console.error("  owned  included  tsconfig");
  for (const u of units) {
    const name = path.relative(root, u.tsconfig).split(path.sep).join("/");
    const note = u.files.length === 0 ? "  (unused)" : "";
    console.error(`${String(u.files.length).padStart(7)}  ${String(u.total).padStart(8)}  ${name}${note}`);
  }
}

try {
  program.parse();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
