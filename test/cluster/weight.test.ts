import { describe, expect, it } from "vitest";
import { normalizeHubs } from "../../src/cluster/weight.ts";

describe("normalizeHubs", () => {
  // deg: a=2, b=1, c=2, d=1
  const edges = [
    { source: "a", target: "b", weight: 4 },
    { source: "a", target: "c", weight: 3 },
    { source: "c", target: "d", weight: 2 },
  ];

  it("divides each weight by √(deg(a)·deg(b))", () => {
    const out = normalizeHubs(edges);
    expect(out.map((e) => [e.source, e.target])).toEqual([
      ["a", "b"],
      ["a", "c"],
      ["c", "d"],
    ]);
    expect(out[0]!.weight).toBeCloseTo(2.8284271247, 10); // 4 / √2
    expect(out[1]!.weight).toBe(1.5); // 3 / √4
    expect(out[2]!.weight).toBeCloseTo(1.4142135624, 10); // 2 / √2
  });

  it("does not mutate its input and drops extra fields", () => {
    const factEdge = {
      source: "a",
      target: "b",
      forward: { imports: 1, typeImports: 0, calls: 0 },
      backward: { imports: 0, typeImports: 0, calls: 0 },
      dirDistance: 0,
      weight: 1,
    };
    const input = [factEdge];
    const out = normalizeHubs(input);
    expect(out).toEqual([{ source: "a", target: "b", weight: 1 }]);
    expect(input[0]).toBe(factEdge);
    expect(factEdge.weight).toBe(1);
  });

  it("returns an empty list for no edges", () => {
    expect(normalizeHubs([])).toEqual([]);
  });
});
