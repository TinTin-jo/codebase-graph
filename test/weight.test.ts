import { describe, expect, it } from "vitest";
import { DEFAULT_PARAMS, type DirectedCounts } from "../src/types.ts";
import { edgeWeight, roundWeight } from "../src/weight.ts";

const c = (imports: number, typeImports: number, calls: number): DirectedCounts => ({ imports, typeImports, calls });
const Z = c(0, 0, 0);
const w = (fwd: DirectedCounts, bwd: DirectedCounts, d: number) => roundWeight(edgeWeight(fwd, bwd, d, DEFAULT_PARAMS));

describe("edgeWeight", () => {
  // Values hand-computed in test/fixtures/mini.expected.md
  it("matches mini fixture edges", () => {
    expect(w(c(1, 0, 1), c(1, 0, 1), 0)).toBe(3.0986); // orderService ↔ userService cycle
    expect(w(Z, c(0, 1, 0), 2)).toBe(0.2788); // type-only, sibling dirs
    expect(w(c(1, 0, 0), Z, 0)).toBe(1); // barrel re-export
    expect(w(c(1, 0, 1), Z, 1)).toBe(1.2268); // index → App, parent/child dirs
    expect(w(Z, c(1, 1, 2), 2)).toBe(1.4488);
  });

  it("is symmetric in direction", () => {
    expect(edgeWeight(c(2, 1, 3), Z, 2, DEFAULT_PARAMS)).toBe(edgeWeight(Z, c(2, 1, 3), 2, DEFAULT_PARAMS));
  });

  it("is zero without any signal", () => {
    expect(edgeWeight(Z, Z, 0, DEFAULT_PARAMS)).toBe(0);
  });

  it("proximity factor approaches lambda at large distance", () => {
    expect(edgeWeight(c(1, 0, 0), Z, 100, DEFAULT_PARAMS)).toBeCloseTo(DEFAULT_PARAMS.lambda, 10);
  });

  it("respects params", () => {
    const params = { ...DEFAULT_PARAMS, alpha: 2, beta: 0, typeImportFactor: 1 };
    expect(edgeWeight(c(1, 1, 5), Z, 0, params)).toBe(4);
  });
});

describe("roundWeight", () => {
  it("rounds to 4 decimals", () => {
    expect(roundWeight(1.69314718)).toBe(1.6931);
    expect(roundWeight(0.94395598)).toBe(0.944);
  });
});
