#!/usr/bin/env -S npx tsx
import { writeFileSync } from "node:fs";
import { Command } from "commander";
import { buildGraph, serializeGraph } from "./build.ts";

const program = new Command();

program.name("codemap").description("File-level dependency graph for TypeScript projects");

program
  .command("analyze")
  .argument("<tsconfig>", "path to the project's tsconfig.json")
  .option("-o, --output <file>", "output path", "graph.json")
  .option("--include-tests", "include test files", false)
  .action((tsconfig: string, opts: { output: string; includeTests: boolean }) => {
    const graph = buildGraph(tsconfig, { includeTests: opts.includeTests });
    writeFileSync(opts.output, serializeGraph(graph));
    console.log(`Wrote ${graph.nodes.length} nodes, ${graph.edges.length} edges to ${opts.output}`);
  });

try {
  program.parse();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
