import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bestLouvain, modularity, runLouvain } from "../../src/cluster/partition.ts";
import { loadGraphFile } from "../../src/cluster/input.ts";
import { DEFAULT_CLUSTER_PARAMS } from "../../src/cluster/types.ts";
import { normalizeHubs } from "../../src/cluster/weight.ts";

const OPTS = { resolution: 1, seed: 42 };
const e = (source: string, target: string, weight: number) => ({ source, target, weight });

// Two triangles {a1,a2,a3} and {b1,b2,b3} joined by a weak bridge, plus an isolated node z.
const NODES = ["a1", "a2", "a3", "b1", "b2", "b3", "z"];
const EDGES = [
  e("a1", "a2", 5),
  e("a1", "a3", 5),
  e("a2", "a3", 5),
  e("b1", "b2", 5),
  e("b1", "b3", 5),
  e("b2", "b3", 5),
  e("a3", "b1", 0.5),
];

describe("runLouvain", () => {
  it("separates two dense groups joined by a weak bridge; isolated nodes stay alone", () => {
    expect(runLouvain(NODES, EDGES, OPTS)).toEqual([["a1", "a2", "a3"], ["b1", "b2", "b3"], ["z"]]);
  });

  it("puts every node in its own group when there are no edges", () => {
    expect(runLouvain(["b", "a", "c"], [], OPTS)).toEqual([["a"], ["b"], ["c"]]);
  });

  it("is deterministic for a seed and independent of input order", () => {
    const first = runLouvain(NODES, EDGES, OPTS);
    expect(runLouvain(NODES, EDGES, OPTS)).toEqual(first);
    const flipped = EDGES.map(({ source, target, weight }) => e(target, source, weight)).reverse();
    expect(runLouvain([...NODES].reverse(), flipped, OPTS)).toEqual(first);
  });

  it("returns canonical groups: members sorted, groups sorted by first member", () => {
    const groups = runLouvain(["y", "x", "b", "a"], [e("y", "a", 1), e("x", "b", 1)], OPTS);
    expect(groups).toEqual([
      ["a", "y"],
      ["b", "x"],
    ]);
  });

  it("finds the partition check.mjs derives for the basic fixture (types ∈ db)", () => {
    const graph = JSON.parse(readFileSync("test/fixtures/cluster/basic.graph.json", "utf8"));
    const ids = graph.nodes.map((n: { id: string }) => n.id);
    const { resolution, seed } = DEFAULT_CLUSTER_PARAMS;
    expect(runLouvain(ids, normalizeHubs(graph.edges), { resolution, seed })).toEqual([
      ["src/auth/login.ts", "src/auth/password.ts", "src/auth/session.ts", "src/auth/token.ts"],
      ["src/db/client.ts", "src/db/query.ts", "src/db/schema.ts", "src/types.ts"],
      ["src/log/format.ts", "src/log/logger.ts"],
      ["src/util/slug.ts"],
    ]);
  });
});

describe("modularity", () => {
  // Two unit-weight triangles joined by a unit bridge: m = 7, each half has in 3, degree 7.
  const T = [e("a1", "a2", 1), e("a1", "a3", 1), e("a2", "a3", 1), e("b1", "b2", 1), e("b1", "b3", 1), e("b2", "b3", 1), e("a3", "b1", 1)];
  const HALVES = [["a1", "a2", "a3"], ["b1", "b2", "b3"]];

  it("matches hand-computed values", () => {
    expect(modularity(HALVES, T, 1)).toBeCloseTo(5 / 14, 12); // 2·(3/7 − (7/14)²)
    expect(modularity([["a1", "a2", "a3", "b1", "b2", "b3"]], T, 1)).toBe(0); // 7/7 − (14/14)²
    expect(modularity([["a1"], ["a2"], ["a3"], ["b1"], ["b2"], ["b3"]], T, 1)).toBeCloseTo(-34 / 196, 12);
    expect(modularity(HALVES, T, 2)).toBeCloseTo(-1 / 7, 12); // 2·(3/7 − 2·(1/2)²)
  });

  it("is 0 without edges and rejects an edge end outside every group", () => {
    expect(modularity([["a"], ["b"]], [], 1)).toBe(0);
    expect(() => modularity([["a"]], [e("a", "x", 1)], 1)).toThrow("has an end in no group");
  });

  it("agrees with check.mjs on the basic fixture (types ∈ db: Q = 0.5739)", () => {
    const graph = JSON.parse(readFileSync("test/fixtures/cluster/basic.graph.json", "utf8"));
    const ids: string[] = graph.nodes.map((n: { id: string }) => n.id);
    const groups = runLouvain(ids, normalizeHubs(graph.edges), OPTS);
    expect(modularity(groups, normalizeHubs(graph.edges), 1)).toBeCloseTo(0.5739, 4);
  });
});

describe("bestLouvain", () => {
  const hono = loadGraphFile("docs/validation/hono.graph.json");
  const ids = hono.nodes.map((n) => n.id);
  const edges = normalizeHubs(hono.edges);

  it("with one restart equals a single runLouvain", () => {
    expect(bestLouvain(NODES, EDGES, { ...OPTS, restarts: 1 })).toEqual(runLouvain(NODES, EDGES, OPTS));
  });

  it("returns the highest-modularity run among its seeds", () => {
    const runs = Array.from({ length: 5 }, (_, k) => runLouvain(ids, edges, { resolution: 1, seed: 7 + k }));
    const best = bestLouvain(ids, edges, { resolution: 1, seed: 7, restarts: 5 });
    const q = modularity(best, edges, 1);
    expect(runs).toContainEqual(best);
    for (const r of runs) expect(q).toBeGreaterThanOrEqual(modularity(r, edges, 1));
  });

  it("converges on Hono: non-overlapping seed windows give the same partition", () => {
    const { resolution, restarts } = DEFAULT_CLUSTER_PARAMS;
    const results = [1, 101, 201, 301, 401].map((seed) => bestLouvain(ids, edges, { resolution, seed, restarts }));
    for (const r of results) expect(r).toEqual(results[0]);
  });

  it("rejects restarts < 1", () => {
    expect(() => bestLouvain(NODES, EDGES, { ...OPTS, restarts: 0 })).toThrow("restarts must be at least 1");
  });
});
