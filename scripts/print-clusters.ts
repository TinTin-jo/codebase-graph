// Human-readable report of one clustering result.
// usage: npx tsx scripts/print-clusters.ts <clusters.json>
//
// Recomputes w' from the edges and clusterParams stored in clusters.json; re-runs Louvain (deterministic, same restarts)
// only to explain why unclustered files were dropped.
import { readFileSync } from "node:fs";
import { bestLouvain } from "../src/cluster/partition.ts";
import { shares } from "../src/cluster/select.ts";
import type { ClusteredFileNode, ClusteredGraph, ClusterNode, WeightedEdge } from "../src/cluster/types.ts";
import { normalizeHubs } from "../src/cluster/weight.ts";

const file = process.argv[2];
if (!file) {
  console.error("usage: npx tsx scripts/print-clusters.ts <clusters.json>");
  process.exit(1);
}
const g: ClusteredGraph = JSON.parse(readFileSync(file, "utf8"));
if (g.clusterSchemaVersion !== 1) throw new Error(`${file}: not a clusters.json (clusterSchemaVersion 1)`);

const p = g.clusterParams;
const clusters = g.nodes.filter((n): n is ClusterNode => n.kind === "cluster");
const files = g.nodes.filter((n): n is ClusteredFileNode => n.kind === "file");
const raw: WeightedEdge[] = g.edges.map(({ source, target, weight }) => ({ source, target, weight }));
const edges = p.hubNormalization ? normalizeHubs(raw) : raw;

const parentOf = new Map(files.map((f) => [f.id, f.parent]));
const neighbors = new Map<string, { id: string; w: number }[]>(files.map((f) => [f.id, []]));
for (const e of edges) {
  neighbors.get(e.source)!.push({ id: e.target, w: e.weight });
  neighbors.get(e.target)!.push({ id: e.source, w: e.weight });
}
const strength = (id: string) => neighbors.get(id)!.reduce((s, n) => s + n.w, 0);
const label = (c: string | null) => c ?? "(none)";

/** w' from `id` to each cluster (null = unclustered files), descending. */
function towards(id: string): [string | null, number][] {
  const sums = new Map<string | null, number>();
  for (const n of neighbors.get(id)!) {
    const c = parentOf.get(n.id) ?? null;
    sums.set(c, (sums.get(c) ?? 0) + n.w);
  }
  return [...sums].sort((a, b) => b[1] - a[1]);
}

const groups = clusters.map((c) => files.filter((f) => f.parent === c.id).map((f) => f.id));
const finalShare = shares([...groups, ...files.filter((f) => f.parent === null).map((f) => [f.id])], edges);
const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
const f2 = (x: number) => x.toFixed(2);

const covered = files.length - files.filter((f) => f.parent === null).length;
console.log(`${file}`);
console.log(`params ${JSON.stringify(p)}`);
console.log(`${clusters.length} clusters, ${covered} of ${files.length} files clustered (${pct(covered / files.length)})`);
console.log(`sizes ${clusters.map((c) => c.size).join(" ")}`);

for (const [i, c] of clusters.entries()) {
  const members = groups[i]!;
  let inside = 0;
  let total = 0;
  const outward = new Map<string | null, number>();
  for (const m of members) {
    total += strength(m);
    for (const n of neighbors.get(m)!) {
      const other = parentOf.get(n.id) ?? null;
      if (other === c.id) inside += n.w;
      else outward.set(other, (outward.get(other) ?? 0) + n.w);
    }
  }
  const dirs = new Map<string, number>();
  for (const m of members) {
    const d = files.find((f) => f.id === m)!.dir;
    dirs.set(d, (dirs.get(d) ?? 0) + 1);
  }
  const dirText = [...dirs]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([d, n]) => `${d || "(root)"} ×${n}`)
    .join(", ");
  const links = [...outward]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([o, w]) => `${label(o)} ${f2(w)}`)
    .join(", ");

  console.log(`\n== ${c.id}  size ${c.size}  loc ${c.loc}  cohesion ${pct(total === 0 ? 0 : inside / total)}`);
  console.log(`   dirs: ${dirText}`);
  console.log(`   strongest links out: ${links || "-"}`);
  for (const m of [...members].sort((a, b) => finalShare.get(a)! - finalShare.get(b)! || (a < b ? -1 : 1))) {
    console.log(`   ${f2(finalShare.get(m)!)}  ${m}`);
  }
}

// Why unclustered files were dropped: replay the selection on Louvain's original groups.
const original = bestLouvain(files.map((f) => f.id), edges, { resolution: p.resolution, seed: p.seed, restarts: p.restarts });
const groupMates = new Map<string, string[]>();
for (const grp of original) for (const id of grp) groupMates.set(id, grp);
const dropInfo = new Map<string, { round: number; share: number }>();
let current = original.map((grp) => [...grp]);
for (let round = 1; ; round++) {
  const dropped = [...dropInfo.keys()].map((id) => [id]);
  const s = shares([...current, ...dropped], edges);
  const removed = current.flat().filter((id) => s.get(id)! < p.minShare);
  if (removed.length === 0) break;
  for (const id of removed) dropInfo.set(id, { round, share: s.get(id)! });
  current = current.map((grp) => grp.filter((id) => s.get(id)! >= p.minShare));
}

console.log(`\n== unclustered (${files.length - covered})`);
for (const f of files.filter((f) => f.parent === null)) {
  const info = dropInfo.get(f.id);
  const mates = groupMates.get(f.id)!.filter((id) => id !== f.id);
  const why =
    neighbors.get(f.id)!.length === 0
      ? "isolated (no edges)"
      : info
        ? `dropped in round ${info.round} at share ${f2(info.share)}`
        : `its Louvain group was dissolved (< minSize ${p.minSize})`;
  const where = towards(f.id)
    .slice(0, 3)
    .map(([c, w]) => `${label(c)} ${pct(w / strength(f.id))}`)
    .join(", ");
  console.log(`   ${f.id}  (loc ${f.loc}, ${neighbors.get(f.id)!.length} neighbors)`);
  console.log(`      ${why}; Louvain group had ${mates.length} other files${where ? `; weight goes to ${where}` : ""}`);
}
