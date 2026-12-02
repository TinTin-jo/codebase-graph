// Compare clustering under several parameter settings, and check stability across seeds.
// usage: npx tsx scripts/sweep-clusters.ts <graph.json>
//
// Agreement between two results is the Adjusted Rand Index (1 = identical, ~0 = chance level) over all
// files, each unclustered file counted as its own group. Plain pair agreement is not used: most file
// pairs are apart in any clustering, so it sits near 1 regardless.
import { clusterGraph, serializeClustered } from "../src/cluster/index.ts";
import { loadGraphFile } from "../src/cluster/input.ts";
import { DEFAULT_CLUSTER_PARAMS, type ClusteredFileNode, type ClusteredGraph, type ClusterParams } from "../src/cluster/types.ts";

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
console.log(`\n== parameter grid (agreement = ARI vs default: hub on, γ 1, seed 42, restarts ${DEFAULT_CLUSTER_PARAMS.restarts})`);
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

// Start seeds 100 apart, so the windows seed … seed+restarts−1 of different runs never overlap.
const STARTS = Array.from({ length: 20 }, (_, i) => 1 + 100 * i);
for (const restarts of [1, DEFAULT_CLUSTER_PARAMS.restarts]) {
  console.log(`\n== seed stability (default params, restarts ${restarts}; start seeds ${STARTS[0]}, ${STARTS[1]}, …, ${STARTS.at(-1)})`);
  const runs = STARTS.map((seed) => clusterGraph(graph, { seed, restarts }));
  const texts = runs.map((c) => serializeClustered({ ...c, clusterParams: base.clusterParams }));
  const counts = new Map<string, number>();
  for (const t of texts) counts.set(t, (counts.get(t) ?? 0) + 1);
  const [modeText, modeCount] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
  const mode = runs[texts.indexOf(modeText)]!;
  const modeLabels = labels(mode);
  console.log(`distinct outputs: ${counts.size}; most common: ${modeCount}/${STARTS.length}; same as default run: ${modeText === serializeClustered(base) ? "yes" : "no"}`);
  const aris = runs.map((c) => ari(modeLabels, labels(c)));
  console.log(`ARI vs most common: min ${Math.min(...aris).toFixed(3)}, mean ${(aris.reduce((t, x) => t + x, 0) / aris.length).toFixed(3)}`);
  const modeMates = new Map(ids.map((id) => [id, mates(modeLabels, id)]));
  const score = new Map(ids.map((id) => [id, 0]));
  for (const c of runs) {
    const l = labels(c);
    for (const id of ids) score.set(id, score.get(id)! + jaccard(modeMates.get(id)!, mates(l, id)));
  }
  const unstable = [...score].map(([id, t]) => [id, t / runs.length] as const).filter(([, t]) => t < 1);
  console.log(`files whose cluster-mates ever differ from the most common output: ${unstable.length}/${ids.length}`);
  for (const [id, t] of unstable.sort((a, b) => a[1] - b[1]).slice(0, 10)) {
    console.log(`  ${t.toFixed(2)}  ${id}  (most common: ${modeLabels.get(id)!.startsWith("solo:") ? "unclustered" : modeLabels.get(id)})`);
  }
}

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
