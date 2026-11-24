// Sanity checks for a graph.json produced from a real repo.
// usage: npx tsx scripts/inspect.ts <tsconfig> <graph.json>
import { readFileSync } from "node:fs";
import { Node } from "ts-morph";
import { loadProject } from "../src/load.ts";
import { FileIndex } from "../src/resolve.ts";
import type { Graph } from "../src/types.ts";

const [tsconfig, graphPath] = process.argv.slice(2);
const g: Graph = JSON.parse(readFileSync(graphPath, "utf8"));
const sum = (c: { imports: number; typeImports: number; calls: number }) => c.imports + c.typeImports + c.calls;
const fmt = (c: { imports: number; typeImports: number; calls: number }) => `i${c.imports} t${c.typeImports} c${c.calls}`;

console.log(`nodes ${g.nodes.length}, edges ${g.edges.length}`);
const ws = g.edges.map((e) => e.weight).sort((a, b) => a - b);
const q = (p: number) => ws[Math.floor(p * (ws.length - 1))];
console.log(`weight min ${q(0)} p25 ${q(0.25)} p50 ${q(0.5)} p75 ${q(0.75)} p95 ${q(0.95)} max ${q(1)}`);
const typeOnly = g.edges.filter((e) => e.forward.imports + e.backward.imports + e.forward.calls + e.backward.calls === 0);
console.log(`type-only edges ${typeOnly.length}; edges with calls ${g.edges.filter((e) => e.forward.calls + e.backward.calls > 0).length}`);

console.log("\n== top 15 edges by weight");
for (const e of [...g.edges].sort((a, b) => b.weight - a.weight).slice(0, 15)) {
  console.log(`${e.weight.toFixed(4)}  d${e.dirDistance}  ${e.source}  [${fmt(e.forward)}]  ⇄  [${fmt(e.backward)}]  ${e.target}`);
}

console.log("\n== isolated nodes");
const touched = new Set(g.edges.flatMap((e) => [e.source, e.target]));
for (const n of g.nodes.filter((n) => !touched.has(n.id))) console.log(`${n.id} (loc ${n.loc})`);

console.log("\n== top 12 hubs by in-degree (distinct dependents)");
const inDeg = new Map<string, { n: number; w: number }>();
const bump = (id: string, w: number) => {
  const v = inDeg.get(id) ?? { n: 0, w: 0 };
  inDeg.set(id, { n: v.n + 1, w: v.w + w });
};
for (const e of g.edges) {
  if (sum(e.forward) > 0) bump(e.target, e.weight);
  if (sum(e.backward) > 0) bump(e.source, e.weight);
}
for (const [id, v] of [...inDeg].sort((a, b) => b[1].n - a[1].n).slice(0, 12)) {
  console.log(`${String(v.n).padStart(3)} dependents  Σw ${v.w.toFixed(1).padStart(6)}  ${id}`);
}

console.log("\n== unresolved project-internal imports");
const { root, files } = loadProject(tsconfig);
const index = new FileIndex(files, root);
let moduleMiss = 0, symbolMiss = 0, symbolTotal = 0;
const samples: string[] = [];
for (const sf of files) {
  const from = index.id(sf)!;
  const decls = [...sf.getImportDeclarations(), ...sf.getExportDeclarations()];
  for (const d of decls) {
    const spec = d.getModuleSpecifier();
    if (!spec || !spec.getLiteralText().startsWith(".")) continue;
    const mod = index.moduleFile(spec);
    if (!mod) {
      moduleMiss++;
      samples.push(`module  ${from} → ${spec.getLiteralText()}`);
      continue;
    }
    const named = Node.isImportDeclaration(d) ? d.getNamedImports() : d.getNamedExports();
    for (const s of named) {
      symbolTotal++;
      if (!index.declaringFile(s.getSymbol())) {
        symbolMiss++;
        samples.push(`symbol  ${from}: ${s.getText()} from ${spec.getLiteralText()}`);
      }
    }
  }
}
console.log(`relative module specifiers unresolved: ${moduleMiss}`);
console.log(`named specifiers from resolved modules unresolved: ${symbolMiss} / ${symbolTotal}`);
for (const s of samples.slice(0, 25)) console.log("  " + s);
