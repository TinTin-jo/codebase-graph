import { describe, expect, it } from "vitest";
import { selectClusters, shares } from "../../src/cluster/select.ts";

const PARAMS = { minShare: 0.5, minSize: 2 };
const e = (source: string, target: string, weight: number) => ({ source, target, weight });

describe("shares", () => {
  it("is in-group weight over total weight; 0 for a node without edges", () => {
    const s = shares([["a", "b", "z"], ["c"]], [e("a", "b", 3), e("a", "c", 1)]);
    expect(Object.fromEntries(s)).toEqual({ a: 0.75, b: 1, z: 0, c: 0 });
  });

  it("rejects a node in two groups and an edge end in no group", () => {
    expect(() => shares([["a"], ["a", "b"]], [])).toThrow('node "a" is in more than one group');
    expect(() => shares([["a"]], [e("a", "x", 1)])).toThrow('edge end "x" is in no group');
  });
});

describe("selectClusters", () => {
  it("keeps share exactly minShare, drops just below", () => {
    // m: inside 1, outside 1 → 0.5 keep.  n: inside 1, outside 1.5 → 0.4 drop.
    const groups = [
      ["k", "m"],
      ["p", "n"],
      ["x"],
      ["y"],
    ];
    const edges = [e("k", "m", 1), e("m", "x", 1), e("n", "p", 1), e("n", "y", 1.5)];
    expect(Object.fromEntries(shares(groups, edges))).toMatchObject({ m: 0.5, n: 0.4 });
    expect(selectClusters(groups, edges, PARAMS)).toEqual([["k", "m"]]);
  });

  it("dissolves a group left below minSize, keeps one of exactly minSize", () => {
    // Group 1: c leans outside → a, b left → size 2 = minSize, kept.
    // Group 2: q and r lean outside → only p left → dissolved.
    const groups = [
      ["a", "b", "c"],
      ["p", "q", "r"],
      ["o"],
    ];
    const edges = [
      e("a", "b", 4),
      e("a", "c", 1),
      e("c", "o", 3),
      e("p", "q", 1),
      e("p", "r", 1),
      e("q", "o", 3),
      e("o", "r", 3),
    ];
    // a: 5/5, b: 1, c: 1/4 → drop; p: 1, q: 1/4, r: 1/4 → p alone → dissolved; o alone → never a cluster
    expect(selectClusters(groups, edges, PARAMS)).toEqual([["a", "b"]]);
  });

  it("drops an edgeless file inside a group and never returns singleton groups", () => {
    const groups = [["a", "b", "z"], ["solo"]];
    expect(selectClusters(groups, [e("a", "b", 1)], PARAMS)).toEqual([["a", "b"]]);
  });

  it("computes shares on the original groups only (one pass, no iteration)", () => {
    // x: inside 1 (w), outside 3 (o) → 0.25 drop.  w: inside 1 (x) + 1 (v) = 2, outside 1.5 → 0.571 keep.
    // Recomputed without x, w would be 1 / 3.5 ≈ 0.29 and the group would dissolve; one pass keeps it.
    const groups = [["v", "w", "x"], ["o"]];
    const edges = [e("v", "w", 1), e("w", "x", 1), e("x", "o", 3), e("w", "o", 1.5)];
    expect(selectClusters(groups, edges, PARAMS)).toEqual([["v", "w"]]);
  });

  it("orders clusters by size descending, ties by smallest member id; members sorted", () => {
    const groups = [
      ["d2", "d1"],
      ["b2", "b1"],
      ["c3", "c1", "c2"],
    ];
    const edges = [e("d1", "d2", 1), e("b1", "b2", 1), e("c1", "c2", 1), e("c2", "c3", 1), e("c1", "c3", 1)];
    expect(selectClusters(groups, edges, PARAMS)).toEqual([
      ["c1", "c2", "c3"],
      ["b1", "b2"],
      ["d1", "d2"],
    ]);
  });

  it("honors non-default minSize and minShare", () => {
    const groups = [["a", "b"], ["c", "d", "f"]];
    const edges = [e("a", "b", 1), e("c", "d", 1), e("d", "f", 1), e("c", "f", 1), e("b", "c", 1)];
    // b: 1/2, c: 2/3 — both kept at minShare 0.5
    expect(selectClusters(groups, edges, { minShare: 0.5, minSize: 3 })).toEqual([["c", "d", "f"]]);
    expect(selectClusters(groups, edges, { minShare: 0.7, minSize: 2 })).toEqual([["d", "f"]]);
  });
});
