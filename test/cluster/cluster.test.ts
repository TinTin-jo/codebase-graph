import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clusterGraph, serializeClustered } from "../../src/cluster/index.ts";
import { readGraph } from "../../src/cluster/input.ts";
import { shares } from "../../src/cluster/select.ts";
import {
  DEFAULT_CLUSTER_PARAMS,
  type ClusteredFileNode,
  type ClusteredGraph,
  type ClusterNode,
  type ClusterParams,
} from "../../src/cluster/types.ts";
import { normalizeHubs } from "../../src/cluster/weight.ts";
import type { Graph } from "../../src/types.ts";

const BASIC = "test/fixtures/cluster/basic.graph.json";
const BASIC_EXPECTED = "test/fixtures/cluster/basic.expected.json";
const HONO = "docs/validation/hono.graph.json";

const load = (file: string): Graph => readGraph(JSON.parse(readFileSync(file, "utf8")));
const clustersOf = (g: ClusteredGraph) => g.nodes.filter((n): n is ClusterNode => n.kind === "cluster");
const filesOf = (g: ClusteredGraph) => g.nodes.filter((n): n is ClusteredFileNode => n.kind === "file");

/** Structural invariants every clustered graph must satisfy. */
function expectInvariants(input: Graph, out: ClusteredGraph): void {
  const params = out.clusterParams;
  const clusters = clustersOf(out);
  const files = filesOf(out);

  // clusters first, then files
  expect(out.nodes.slice(0, clusters.length)).toEqual(clusters);
  // ids c1..cN, sizes non-increasing
  expect(clusters.map((c) => c.id)).toEqual(clusters.map((_, i) => `c${i + 1}`));
  for (let i = 1; i < clusters.length; i++) expect(clusters[i]!.size).toBeLessThanOrEqual(clusters[i - 1]!.size);

  // size / loc agree with members; size ≥ minSize; parent refers to an existing cluster
  const ids = new Set(clusters.map((c) => c.id));
  for (const f of files) if (f.parent !== null) expect(ids.has(f.parent)).toBe(true);
  for (const c of clusters) {
    const members = files.filter((f) => f.parent === c.id);
    expect(c.size).toBe(members.length);
    expect(c.loc).toBe(members.reduce((s, f) => s + f.loc, 0));
    expect(c.size).toBeGreaterThanOrEqual(params.minSize);
  }

  // every clustered file keeps at least minShare of its weight inside its cluster
  const raw = input.edges.map(({ source, target, weight }) => ({ source, target, weight }));
  const edges = params.hubNormalization ? normalizeHubs(raw) : raw;
  const groups = [...ids].map((id) => files.filter((f) => f.parent === id).map((f) => f.id));
  groups.push(...files.filter((f) => f.parent === null).map((f) => [f.id]));
  const share = shares(groups, edges);
  for (const f of files) if (f.parent !== null) expect(share.get(f.id)!).toBeGreaterThanOrEqual(params.minShare);
}

/** Facts are carried over unchanged. */
function expectFactsKept(input: Graph, out: ClusteredGraph): void {
  const { schemaVersion, root, tsconfig, params, edges } = out;
  expect({ schemaVersion, root, tsconfig, params }).toEqual({
    schemaVersion: input.schemaVersion,
    root: input.root,
    tsconfig: input.tsconfig,
    params: input.params,
  });
  expect(edges).toEqual(input.edges);
  expect(filesOf(out).map(({ kind: _k, parent: _p, ...rest }) => rest)).toEqual(input.nodes);
}

describe("clusterGraph on the basic fixture", () => {
  it("matches basic.expected.json byte for byte", () => {
    expect(serializeClustered(clusterGraph(load(BASIC)))).toBe(readFileSync(BASIC_EXPECTED, "utf8"));
  });

  it("keeps facts and does not mutate its input", () => {
    const input = load(BASIC);
    const before = JSON.stringify(input);
    const out = clusterGraph(input);
    expect(JSON.stringify(input)).toBe(before);
    expectFactsKept(input, out);
    expectInvariants(input, out);
  });
});

describe("clusterGraph on Hono", () => {
  const input = load(HONO);
  const out = clusterGraph(input);

  it("is byte-for-byte deterministic", () => {
    expect(serializeClustered(clusterGraph(load(HONO)))).toBe(serializeClustered(out));
  });

  it("keeps facts and satisfies the invariants", () => {
    expectFactsKept(input, out);
    expectInvariants(input, out);
    expect(clustersOf(out).length).toBeGreaterThan(1);
  });

  it.each<[string, Partial<ClusterParams>]>([
    ["without hub normalization", { hubNormalization: false }],
    ["at resolution 2", { resolution: 2 }],
    ["with a different seed", { seed: 7 }],
    ["with a single restart", { restarts: 1 }],
  ])("records params and satisfies the invariants %s", (_name, overrides) => {
    const variant = clusterGraph(input, overrides);
    expect(variant.clusterParams).toEqual({ ...DEFAULT_CLUSTER_PARAMS, ...overrides });
    expectFactsKept(input, variant);
    expectInvariants(input, variant);
  });
});

describe("clusterGraph params", () => {
  const input = load(BASIC);

  it.each<[Partial<ClusterParams>, string]>([
    [{ seed: 1.5 }, "invalid cluster param seed: expected an integer, got 1.5"],
    [{ restarts: 0 }, "invalid cluster param restarts: expected an integer ≥ 1, got 0"],
    [{ resolution: 0 }, "invalid cluster param resolution: expected a positive number, got 0"],
    [{ minShare: 1.2 }, "invalid cluster param minShare: expected a number in [0, 1], got 1.2"],
    [{ minSize: 0 }, "invalid cluster param minSize: expected an integer ≥ 1, got 0"],
  ])("rejects %j", (overrides, message) => {
    expect(() => clusterGraph(input, overrides)).toThrow(message);
  });
});
