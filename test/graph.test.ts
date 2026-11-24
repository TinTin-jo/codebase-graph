import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildGraph, serializeGraph } from "../src/build.ts";
import { DEFAULT_PARAMS } from "../src/types.ts";
import { reweight } from "../src/weight.ts";
import { MINI_TSCONFIG } from "./helpers.ts";

const EXPECTED_TEXT = readFileSync("test/fixtures/mini.expected.json", "utf8");
const MULTI_EXPECTED_TEXT = readFileSync("test/fixtures/multi.expected.json", "utf8");

describe("buildGraph on fixtures/mini", () => {
  const graph = buildGraph(MINI_TSCONFIG);

  it("matches the hand-written expected graph.json byte for byte", () => {
    expect(serializeGraph({ ...graph, root: "<root>" })).toBe(EXPECTED_TEXT);
  });

  it("produces byte-identical output across runs", () => {
    expect(serializeGraph(buildGraph(MINI_TSCONFIG))).toBe(serializeGraph(graph));
  });
});

describe("buildGraph on fixtures/multi (project references)", () => {
  it("matches the hand-written expected graph.json byte for byte", () => {
    const graph = buildGraph("test/fixtures/multi");
    expect(serializeGraph({ ...graph, root: "<root>" })).toBe(MULTI_EXPECTED_TEXT);
  });
});

describe("reweight", () => {
  const graph = buildGraph(MINI_TSCONFIG);

  it("is a no-op under the same params", () => {
    expect(reweight(graph, DEFAULT_PARAMS)).toEqual(graph);
  });

  it("changes only params and weights", () => {
    const params = { ...DEFAULT_PARAMS, lambda: 1 };
    const re = reweight(graph, params);
    expect(re.params).toEqual(params);
    expect(re.edges.map(({ weight, ...rest }) => rest)).toEqual(graph.edges.map(({ weight, ...rest }) => rest));
    expect(re.edges.map((e) => e.weight)).not.toEqual(graph.edges.map((e) => e.weight));
  });
});
