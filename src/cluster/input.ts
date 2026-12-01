import { readFileSync } from "node:fs";
import type { DirectedCounts, Graph, GraphEdge, GraphNode, Params } from "../types.ts";
import { compareIds } from "./types.ts";

/** Read and validate a fact-layer graph.json file. */
export function loadGraphFile(file: string): Graph {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (err) {
    throw new Error(`Cannot read ${file}: ${(err as Error).message}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new Error(`${file} is not valid JSON: ${(err as Error).message}`);
  }
  try {
    return readGraph(json);
  } catch (err) {
    throw new Error(`${file}: ${(err as Error).message}`);
  }
}

/**
 * Validate parsed JSON as a schema v2 graph and return a copy holding only known fields,
 * in canonical key order. Throws on the first problem, naming its JSON path.
 */
export function readGraph(json: unknown): Graph {
  const g = object(json, "graph");
  if (g.schemaVersion !== 2) {
    throw invalid(
      "schemaVersion",
      `expected 2, got ${JSON.stringify(g.schemaVersion)} (re-run \`codemap analyze\` to regenerate graph.json)`,
    );
  }

  const nodes = array(g.nodes, "nodes").map((n, i) => readNode(n, `nodes[${i}]`));
  const ids = new Set<string>();
  nodes.forEach((n, i) => {
    if (ids.has(n.id)) throw invalid(`nodes[${i}].id`, `duplicate node id ${JSON.stringify(n.id)}`);
    ids.add(n.id);
  });

  const pairs = new Set<string>();
  const edges = array(g.edges, "edges").map((e, i) => {
    const at = `edges[${i}]`;
    const edge = readEdge(e, at);
    for (const end of ["source", "target"] as const) {
      if (!ids.has(edge[end])) throw invalid(`${at}.${end}`, `unknown node ${JSON.stringify(edge[end])}`);
    }
    if (compareIds(edge.source, edge.target) >= 0) throw invalid(at, "source must sort before target");
    const key = `${edge.source}\0${edge.target}`;
    if (pairs.has(key)) throw invalid(at, `duplicate edge ${edge.source} — ${edge.target}`);
    pairs.add(key);
    return edge;
  });

  return {
    schemaVersion: 2,
    root: string(g.root, "root"),
    tsconfig: string(g.tsconfig, "tsconfig"),
    params: readParams(g.params, "params"),
    nodes,
    edges,
  };
}

function readParams(value: unknown, at: string): Params {
  const p = object(value, at);
  return {
    alpha: finite(p.alpha, `${at}.alpha`),
    beta: finite(p.beta, `${at}.beta`),
    lambda: finite(p.lambda, `${at}.lambda`),
    tau: finite(p.tau, `${at}.tau`),
    typeImportFactor: finite(p.typeImportFactor, `${at}.typeImportFactor`),
  };
}

function readNode(value: unknown, at: string): GraphNode {
  const n = object(value, at);
  return {
    id: nonEmpty(n.id, `${at}.id`),
    dir: string(n.dir, `${at}.dir`),
    depth: count(n.depth, `${at}.depth`),
    loc: count(n.loc, `${at}.loc`),
    tsconfig: string(n.tsconfig, `${at}.tsconfig`),
  };
}

function readEdge(value: unknown, at: string): GraphEdge {
  const e = object(value, at);
  const weight = finite(e.weight, `${at}.weight`);
  if (weight < 0) throw invalid(`${at}.weight`, "must not be negative");
  return {
    source: nonEmpty(e.source, `${at}.source`),
    target: nonEmpty(e.target, `${at}.target`),
    forward: readCounts(e.forward, `${at}.forward`),
    backward: readCounts(e.backward, `${at}.backward`),
    dirDistance: count(e.dirDistance, `${at}.dirDistance`),
    weight,
  };
}

function readCounts(value: unknown, at: string): DirectedCounts {
  const c = object(value, at);
  return {
    imports: count(c.imports, `${at}.imports`),
    typeImports: count(c.typeImports, `${at}.typeImports`),
    calls: count(c.calls, `${at}.calls`),
  };
}

function object(value: unknown, at: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw invalid(at, "expected an object");
  return value as Record<string, unknown>;
}

function array(value: unknown, at: string): unknown[] {
  if (!Array.isArray(value)) throw invalid(at, "expected an array");
  return value;
}

function string(value: unknown, at: string): string {
  if (typeof value !== "string") throw invalid(at, "expected a string");
  return value;
}

function nonEmpty(value: unknown, at: string): string {
  const s = string(value, at);
  if (s === "") throw invalid(at, "must not be empty");
  return s;
}

function finite(value: unknown, at: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw invalid(at, "expected a finite number");
  return value;
}

/** Non-negative integer. */
function count(value: unknown, at: string): number {
  const n = finite(value, at);
  if (!Number.isInteger(n) || n < 0) throw invalid(at, "expected a non-negative integer");
  return n;
}

function invalid(at: string, message: string): Error {
  return new Error(`invalid graph.json at ${at}: ${message}`);
}
