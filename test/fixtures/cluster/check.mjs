#!/usr/bin/env node
// Independent check of the `basic` clustering fixture. Imports no project code.
//
//   node test/fixtures/cluster/check.mjs           verify basic.expected.json, print the numbers used in basic.expected.md
//   node test/fixtures/cluster/check.mjs --write   regenerate basic.expected.json (only after a spec change)
//
// What it derives from basic.graph.json, following the spec in CLAUDE.md ("第二阶段：聚类"):
//   1. edge weight and dirDistance agree with the fact-layer formula (the input is self-consistent)
//   2. hub-normalized weights w' = w / √(deg(a)·deg(b))
//   3. modularity (γ = 1, on w') of the candidate partitions → which one Louvain should settle on
//   4. share(v) under that partition, iterated minShare filtering, minSize, cluster ids → expected output
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const INPUT = path.join(here, "basic.graph.json");
const EXPECTED = path.join(here, "basic.expected.json");
const CLUSTER_PARAMS = { seed: 42, restarts: 20, resolution: 1, hubNormalization: true, minShare: 0.5, minSize: 2 };

const graph = JSON.parse(readFileSync(INPUT, "utf8"));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const key = (a, b) => (cmp(a, b) < 0 ? `${a}|${b}` : `${b}|${a}`);
const short = (id) => id.replace(/^src\//, "").replace(/\.ts$/, "");
const f4 = (x) => x.toFixed(4);
const problems = [];
const check = (ok, message) => ok || problems.push(message);

// 1. Input self-consistency.
{
  const { alpha, beta, lambda, tau, typeImportFactor } = graph.params;
  const segs = (d) => (d === "" ? [] : d.split("/"));
  const dirOf = new Map(graph.nodes.map((n) => [n.id, n.dir]));
  for (const e of graph.edges) {
    const a = segs(dirOf.get(e.source));
    const b = segs(dirOf.get(e.target));
    let common = 0;
    while (common < a.length && common < b.length && a[common] === b[common]) common++;
    const d = a.length + b.length - 2 * common;
    const imports = e.forward.imports + e.backward.imports + typeImportFactor * (e.forward.typeImports + e.backward.typeImports);
    const calls = e.forward.calls + e.backward.calls;
    const w = (alpha * imports + beta * Math.log1p(calls)) * (lambda + (1 - lambda) * Math.exp(-d / tau));
    check(e.dirDistance === d, `dirDistance ${e.source} — ${e.target}: ${e.dirDistance} ≠ ${d}`);
    check(e.weight === Math.round(w * 1e4) / 1e4, `weight ${e.source} — ${e.target}: ${e.weight} ≠ ${f4(w)}`);
  }
}

// 2. Hub-normalized weights.
const ids = graph.nodes.map((n) => n.id);
const neighbors = new Map(ids.map((id) => [id, []]));
for (const e of graph.edges) {
  neighbors.get(e.source).push(e.target);
  neighbors.get(e.target).push(e.source);
}
const deg = (id) => neighbors.get(id).length;
const w2 = new Map(
  graph.edges.map((e) => [key(e.source, e.target), e.weight / Math.sqrt(deg(e.source) * deg(e.target))]),
);
const wOf = (a, b) => w2.get(key(a, b));
const strength = (id) => neighbors.get(id).reduce((s, n) => s + wOf(id, n), 0);

console.log("w' = w / √(deg·deg)");
for (const e of graph.edges) {
  console.log(`  ${short(e.source).padEnd(14)} ${short(e.target).padEnd(14)} w=${f4(e.weight)}  deg=${deg(e.source)}·${deg(e.target)}  w'=${f4(wOf(e.source, e.target))}`);
}

// 3. Modularity of candidate partitions (γ = 1). Isolated files sit alone and contribute 0.
const group = (prefix) => ids.filter((id) => id.startsWith(prefix));
const AUTH = group("src/auth/");
const DB = group("src/db/");
const LOG = group("src/log/");
const HUB = "src/types.ts";
const SLUG = "src/util/slug.ts";
const total = [...w2.values()].reduce((s, w) => s + w, 0);

function modularity(groups) {
  let q = 0;
  for (const g of groups) {
    const inside = new Set(g);
    let internal = 0;
    for (const [k, w] of w2) {
      const [a, b] = k.split("|");
      if (inside.has(a) && inside.has(b)) internal += w;
    }
    const degreeSum = g.reduce((s, id) => s + strength(id), 0);
    q += internal / total - CLUSTER_PARAMS.resolution * (degreeSum / (2 * total)) ** 2;
  }
  return q;
}

const candidates = [
  ["types alone", [AUTH, DB, LOG, [HUB], [SLUG]]],
  ["types ∈ auth", [[...AUTH, HUB], DB, LOG, [SLUG]]],
  ["types ∈ db", [AUTH, [...DB, HUB], LOG, [SLUG]]],
  ["types ∈ log", [AUTH, DB, [...LOG, HUB], [SLUG]]],
  ["log ∈ auth, types alone", [[...AUTH, ...LOG], DB, [HUB], [SLUG]]],
  ["auth ∪ db, types alone", [[...AUTH, ...DB], LOG, [HUB], [SLUG]]],
].map(([name, groups]) => ({ name, groups, q: modularity(groups) }));
const best = candidates.reduce((a, b) => (b.q > a.q ? b : a));

console.log("\nmodularity (γ = 1, on w')");
for (const c of candidates) console.log(`  ${c.name.padEnd(24)} Q=${f4(c.q)}${c === best ? "  ← best" : ""}`);
check(best.name.startsWith("types "), `expected a "types …" candidate to win, got ${best.name}`);

// 4. share(v) and best-effort selection — for every "types …" variant, which must all agree.
//    Iterated: recompute shares on the current members, drop all below minShare, repeat; then minSize.
function sharesOf(groups) {
  const groupOf = new Map();
  groups.forEach((g, i) => g.forEach((id) => groupOf.set(id, i)));
  return new Map(
    ids.map((id) => {
      const s = strength(id);
      const inside = neighbors.get(id).filter((n) => groupOf.get(n) === groupOf.get(id)).reduce((t, n) => t + wOf(id, n), 0);
      return [id, s === 0 ? 0 : inside / s];
    }),
  );
}

function select(groups) {
  const share = sharesOf(groups);
  let current = groups.map((g) => [...g]);
  const rounds = [];
  for (;;) {
    const singles = ids.filter((id) => !current.some((g) => g.includes(id))).map((id) => [id]);
    const s = sharesOf([...current, ...singles]);
    const removed = current.flat().filter((id) => s.get(id) < CLUSTER_PARAMS.minShare);
    if (removed.length === 0) break;
    rounds.push(removed);
    current = current.map((g) => g.filter((id) => s.get(id) >= CLUSTER_PARAMS.minShare));
  }
  const kept = current
    .filter((g) => g.length >= CLUSTER_PARAMS.minSize)
    .map((g) => [...g].sort(cmp))
    .sort((a, b) => b.length - a.length || cmp(a[0], b[0]));
  const finalShare = sharesOf([...kept, ...ids.filter((id) => !kept.flat().includes(id)).map((id) => [id])]);
  return { share, rounds, kept, finalShare };
}

const variants = candidates.filter((c) => c.name.startsWith("types ")).map((c) => ({ ...c, ...select(c.groups) }));
const picked = variants.find((v) => v.name === best.name);

console.log(`\nshare(v) under "${best.name}"`);
for (const id of ids) {
  const s = picked.share.get(id);
  console.log(`  ${short(id).padEnd(14)} ${f4(s)}  ${s >= CLUSTER_PARAMS.minShare ? "keep" : "drop"}`);
}
console.log(`\ndropped per round: ${picked.rounds.map((r) => r.map(short).join(", ")).join("  |  ")}`);
console.log("share(v) against the final clusters");
for (const id of picked.kept.flat()) console.log(`  ${short(id).padEnd(14)} ${f4(picked.finalShare.get(id))}`);
for (const id of picked.kept.flat()) check(picked.finalShare.get(id) >= CLUSTER_PARAMS.minShare, `${id}: final share below minShare`);
console.log("\nshare(types) when Louvain puts it …");
for (const v of variants) console.log(`  ${v.name.padEnd(24)} ${f4(v.share.get(HUB))}`);
for (const v of variants) {
  check(JSON.stringify(v.kept) === JSON.stringify(picked.kept), `"${v.name}" selects different clusters than "${best.name}"`);
}

// Expected output.
const parent = new Map(ids.map((id) => [id, null]));
const locOf = new Map(graph.nodes.map((n) => [n.id, n.loc]));
const clusters = picked.kept.map((members, i) => {
  const id = `c${i + 1}`;
  members.forEach((m) => parent.set(m, id));
  return { kind: "cluster", id, size: members.length, loc: members.reduce((s, m) => s + locOf.get(m), 0) };
});
const expected = {
  schemaVersion: graph.schemaVersion,
  root: graph.root,
  tsconfig: graph.tsconfig,
  params: graph.params,
  clusterSchemaVersion: 1,
  clusterParams: CLUSTER_PARAMS,
  nodes: [
    ...clusters,
    ...graph.nodes.map((n) => ({ kind: "file", id: n.id, dir: n.dir, depth: n.depth, loc: n.loc, tsconfig: n.tsconfig, parent: parent.get(n.id) })),
  ],
  edges: graph.edges,
};

console.log("\nclusters");
for (const c of clusters) console.log(`  ${c.id}  size=${c.size} loc=${c.loc}  ${picked.kept[+c.id.slice(1) - 1].map(short).join(", ")}`);
console.log(`  unclustered: ${ids.filter((id) => parent.get(id) === null).map(short).join(", ")}`);

const text = JSON.stringify(expected, null, 2) + "\n";
if (process.argv.includes("--write")) {
  writeFileSync(EXPECTED, text);
  console.log(`\nwrote ${path.relative(process.cwd(), EXPECTED)}`);
} else {
  check(readFileSync(EXPECTED, "utf8") === text, "basic.expected.json differs from the derivation (run with --write after a spec change)");
}

if (problems.length) {
  console.error(`\nFAIL\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("\nOK");
