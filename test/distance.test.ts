import { describe, expect, it } from "vitest";
import { dirDepth, dirDistance } from "../src/distance.ts";

describe("dirDepth", () => {
  it("counts path segments", () => {
    expect(dirDepth("")).toBe(0);
    expect(dirDepth("src")).toBe(1);
    expect(dirDepth("src/models")).toBe(2);
  });
});

describe("dirDistance", () => {
  it.each([
    ["src/models", "src/models", 0],
    ["src", "src/ui", 1],
    ["src/models", "src/services", 2],
    ["", "src/a", 2],
    ["src/ab", "src/a", 2],
    ["a/b/c", "a/x/y/z", 5],
  ])("d(%j, %j) = %i", (a, b, d) => {
    expect(dirDistance(a, b)).toBe(d);
    expect(dirDistance(b, a)).toBe(d);
  });
});
