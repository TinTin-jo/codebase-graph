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

  it("keeps a group of exactly minSize; a lone survivor is dropped (share 0)", () => {
    // Group 1: c leans outside → a, b left → size 2 = minSize, kept.
    // Group 2: q and r lean outside → p is left with no in-group edge → dropped next round.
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
    // round 1: c, q, r = 1/4 → drop.  round 2: a = 4/5, b = 1 keep; p = 0/2 → drop.  o alone → never a cluster
    expect(selectClusters(groups, edges, PARAMS)).toEqual([["a", "b"]]);
  });

  it("drops an edgeless file inside a group and never returns singleton groups", () => {
    const groups = [["a", "b", "z"], ["solo"]];
    expect(selectClusters(groups, [e("a", "b", 1)], PARAMS)).toEqual([["a", "b"]]);
  });

  // v – w – x chain inside one group; x and w also lean on outsider o.
  const CHAIN = [e("v", "w", 1), e("w", "x", 1), e("x", "o", 3), e("w", "o", 1.5)];

  it("re-computes shares after each drop until nothing changes (cascade)", () => {
    // round 1: x = 1/4 → drop (w = 2/3.5 ≈ 0.57 keeps for now)
    // round 2: w = 1/3.5 ≈ 0.29 → drop      round 3: v = 0/1 → drop      → nothing left
    expect(selectClusters([["v", "w", "x"], ["o"]], CHAIN, PARAMS)).toEqual([]);
  });

  it("stops at a stable core; kept files clear minShare against the final cluster", () => {
    // u–v strong: round 1 drops x, round 2 drops w, round 3: u = 1, v = 2/3 → stable
    const edges = [...CHAIN, e("u", "v", 2)];
    expect(selectClusters([["u", "v", "w", "x"], ["o"]], edges, PARAMS)).toEqual([["u", "v"]]);
    const final = shares([["u", "v"], ["w"], ["x"], ["o"]], edges);
    expect(final.get("u")).toBe(1);
    expect(final.get("v")).toBeCloseTo(2 / 3, 12);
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
    const edges = [e("a", "b", 1), e("c", "d", 1), e("d", "f", 3), e("c", "f", 1), e("b", "c", 1)];
    // b = 1/2, c = 2/3: both pass 0.5, but {a, b} has 2 < minSize 3 members → dissolved
    // at 0.7: round 1 drops b, c; round 2 drops a (0/1); d = f = 3/4 stay
    expect(selectClusters(groups, edges, { minShare: 0.5, minSize: 3 })).toEqual([["c", "d", "f"]]);
    expect(selectClusters(groups, edges, { minShare: 0.7, minSize: 2 })).toEqual([["d", "f"]]);
  });
});
