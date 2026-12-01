import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runLouvain } from "../../src/cluster/partition.ts";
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
