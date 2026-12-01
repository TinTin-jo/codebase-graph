// Compare clustering under several parameter settings, and check stability across seeds.
// usage: npx tsx scripts/sweep-clusters.ts <graph.json>
//
// Agreement between two results is the Adjusted Rand Index (1 = identical, ~0 = chance level) over all
// files, each unclustered file counted as its own group. Plain pair agreement is not used: most file
// pairs are apart in any clustering, so it sits near 1 regardless.
import { clusterGraph, serializeClustered } from "../src/cluster/index.ts";
import { loadGraphFile } from "../src/cluster/input.ts";
import type { ClusteredFileNode, ClusteredGraph, ClusterParams } from "../src/cluster/types.ts";

const file = process.argv[2];
if (!file) {
  console.error("usage: npx tsx scripts/sweep-clusters.ts <graph.json>");
  process.exit(1);
}
const graph = loadGraphFile(file);
const ids = graph.nodes.map((n) => n.id);

/** File id → group label; unclustered files get a label of their own. */
function labels(c: ClusteredGraph): Map<string, string> {
  const files = c.nodes.filter((n): n is ClusteredFileNode => n.kind === "file");
  return new Map(files.map((f) => [f.id, f.parent ?? `solo:${f.id}`]));
}

const choose2 = (n: number) => (n * (n - 1)) / 2;

function ari(a: Map<string, string>, b: Map<string, string>): number {
  const cells = new Map<string, number>();
  const rows = new Map<string, number>();
  const cols = new Map<string, number>();
  for (const id of ids) {
    const x = a.get(id)!;
    const y = b.get(id)!;
    cells.set(`${x}\0${y}`, (cells.get(`${x}\0${y}`) ?? 0) + 1);
    rows.set(x, (rows.get(x) ?? 0) + 1);
    cols.set(y, (cols.get(y) ?? 0) + 1);
  }
  const index = [...cells.values()].reduce((s, n) => s + choose2(n), 0);
  const sumA = [...rows.values()].reduce((s, n) => s + choose2(n), 0);
  const sumB = [...cols.values()].reduce((s, n) => s + choose2(n), 0);
  const expected = (sumA * sumB) / choose2(ids.length);
  const max = (sumA + sumB) / 2;
  return max === expected ? 1 : (index - expected) / (max - expected);
}

function summary(c: ClusteredGraph) {
  const sizes = c.nodes.filter((n) => n.kind === "cluster").map((n) => n.size);
  const covered = sizes.reduce((s, n) => s + n, 0);
  return { clusters: sizes.length, covered, largest: sizes[0] ?? 0, sizes };
}

const pad = (s: string | number, n: number) => String(s).padStart(n);
const base = clusterGraph(graph);
const baseLabels = labels(base);

console.log(`${file}: ${ids.length} files, ${graph.edges.length} edges`);
console.log("\n== parameter grid (agreement = ARI vs default: hub on, γ 1, seed 42)");
console.log(" hub     γ  clusters  covered  largest  ARI     sizes");
for (const hubNormalization of [true, false]) {
  for (const resolution of [0.5, 1, 1.5, 2]) {
    const overrides: Partial<ClusterParams> = { hubNormalization, resolution };
    const c = clusterGraph(graph, overrides);
    const s = summary(c);
    console.log(
      `${pad(hubNormalization ? "on" : "off", 4)}  ${pad(resolution, 4)}  ${pad(s.clusters, 8)}  ${pad(`${s.covered}/${ids.length}`, 7)}  ${pad(s.largest, 7)}  ${ari(baseLabels, labels(c)).toFixed(3)}   ${s.sizes.join(" ")}`,
    );
  }
}

console.log("\n== seed stability (default params, seeds 1–20 vs seed 42)");
const baseText = serializeClustered(base);
const baseMates = new Map(ids.map((id) => [id, mates(baseLabels, id)]));
const fileScore = new Map(ids.map((id) => [id, 0]));
const aris: number[] = [];
let identical = 0;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
for (const seed of SEEDS) {
  const c = clusterGraph(graph, { seed });
  const l = labels(c);
  if (serializeClustered({ ...c, clusterParams: base.clusterParams }) === baseText) identical++;
  aris.push(ari(baseLabels, l));
  for (const id of ids) fileScore.set(id, fileScore.get(id)! + jaccard(baseMates.get(id)!, mates(l, id)));
}
console.log(`identical output: ${identical}/${SEEDS.length} seeds`);
console.log(`ARI vs seed 42: min ${Math.min(...aris).toFixed(3)}, mean ${(aris.reduce((s, x) => s + x, 0) / aris.length).toFixed(3)}`);
console.log("least stable files (mean Jaccard of cluster-mates vs seed 42; 1 = always the same mates):");
const unstable = [...fileScore].map(([id, s]) => [id, s / SEEDS.length] as const).filter(([, s]) => s < 1);
for (const [id, s] of unstable.sort((a, b) => a[1] - b[1]).slice(0, 15)) {
  console.log(`  ${s.toFixed(2)}  ${id}  (seed 42: ${baseLabels.get(id)!.startsWith("solo:") ? "unclustered" : baseLabels.get(id)})`);
}
console.log(`files with any change: ${unstable.length}/${ids.length}`);

/** Other files sharing id's group (empty when unclustered). */
function mates(l: Map<string, string>, id: string): Set<string> {
  const g = l.get(id)!;
  return new Set(ids.filter((other) => other !== id && l.get(other) === g));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let both = 0;
  for (const x of a) if (b.has(x)) both++;
  return both / (a.size + b.size - both);
}
