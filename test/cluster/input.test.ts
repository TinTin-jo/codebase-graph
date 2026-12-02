import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadGraphFile, readGraph } from "../../src/cluster/input.ts";

const MINI = "test/fixtures/mini.expected.json";
const HONO = "docs/validation/hono.graph.json";

function miniJson(): any {
  return JSON.parse(readFileSync(MINI, "utf8"));
}

/** Apply `mutate` to a fresh copy of the mini graph and return readGraph's error message. */
function errorOf(mutate: (g: any) => void): string {
  const g = miniJson();
  mutate(g);
  try {
    readGraph(g);
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error("expected readGraph to throw");
}

describe("readGraph accepts fact-layer output", () => {
  it.each([MINI, "test/fixtures/multi.expected.json", HONO])("%s round-trips unchanged", (file) => {
    const json = JSON.parse(readFileSync(file, "utf8"));
    const graph = readGraph(json);
    expect(JSON.stringify(graph)).toBe(JSON.stringify(json));
  });

  it("drops unknown fields", () => {
    const g = miniJson();
    g.extra = 1;
    g.nodes[0].note = "x";
    g.edges[0].forward.other = 2;
    expect(readGraph(g)).toEqual(readGraph(miniJson()));
  });
});

describe("readGraph rejects invalid input with the JSON path", () => {
  it.each<[string, (g: any) => void, string]>([
    ["schema version", (g) => (g.schemaVersion = 1), "at schemaVersion: expected 2, got 1"],
    ["missing nodes", (g) => delete g.nodes, "at nodes: expected an array"],
    ["non-string root", (g) => (g.root = 3), "at root: expected a string"],
    ["bad param", (g) => (g.params.tau = "2"), "at params.tau: expected a finite number"],
    ["empty node id", (g) => (g.nodes[1].id = ""), "at nodes[1].id: must not be empty"],
    ["fractional loc", (g) => (g.nodes[2].loc = 1.5), "at nodes[2].loc: expected a non-negative integer"],
    ["duplicate node", (g) => g.nodes.push({ ...g.nodes[0] }), "duplicate node id"],
    ["unknown edge end", (g) => (g.edges[0].target = "nope.ts"), 'at edges[0].target: unknown node "nope.ts"'],
    [
      "unordered edge",
      (g) => ([g.edges[0].source, g.edges[0].target] = [g.edges[0].target, g.edges[0].source]),
      "at edges[0]: source must sort before target",
    ],
    ["duplicate edge", (g) => g.edges.push(structuredClone(g.edges[0])), "duplicate edge"],
    ["negative weight", (g) => (g.edges[0].weight = -1), "at edges[0].weight: must not be negative"],
    ["missing counts", (g) => delete g.edges[0].backward, "at edges[0].backward: expected an object"],
  ])("%s", (_name, mutate, message) => {
    expect(errorOf(mutate)).toContain(message);
  });

  it("rejects non-object input", () => {
    expect(() => readGraph([])).toThrow("at graph: expected an object");
  });
});

describe("loadGraphFile", () => {
  it("reads a file", () => {
    expect(loadGraphFile(HONO).nodes).toHaveLength(188);
  });

  it("names the file on read, parse and validation errors", () => {
    expect(() => loadGraphFile("test/fixtures/does-not-exist.json")).toThrow("Cannot read test/fixtures/does-not-exist.json");
    expect(() => loadGraphFile(path.join("test", "fixtures", "mini", "src", "index.ts"))).toThrow("is not valid JSON");
    expect(() => loadGraphFile("package.json")).toThrow("package.json: invalid graph.json at schemaVersion");
  });
});
