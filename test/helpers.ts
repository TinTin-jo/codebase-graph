import { readFileSync } from "node:fs";
import type { DirectedCounts, Graph, PairCounts } from "../src/types.ts";

export const MINI_TSCONFIG = "test/fixtures/mini/tsconfig.json";

export const miniExpected: Graph = JSON.parse(readFileSync("test/fixtures/mini.expected.json", "utf8"));

type Row = [from: string, to: string, ...counts: number[]];

/** Flatten directed counts to sorted rows of the selected fields, dropping all-zero rows. */
export function flatten(pairs: PairCounts, fields: (keyof DirectedCounts)[]): Row[] {
  const rows: Row[] = [];
  for (const [from, row] of pairs) {
    for (const [to, counts] of row) {
      const values = fields.map((f) => counts[f]);
      if (values.some((v) => v > 0)) rows.push([from, to, ...values]);
    }
  }
  return rows.sort((a, b) => (a[0] + "\0" + a[1] < b[0] + "\0" + b[1] ? -1 : 1));
}

/** Directed counts implied by the expected graph's undirected edges. */
export function expectedPairs(graph: Graph): PairCounts {
  const pairs: PairCounts = new Map();
  const set = (from: string, to: string, counts: DirectedCounts) => {
    if (!pairs.has(from)) pairs.set(from, new Map());
    pairs.get(from)!.set(to, counts);
  };
  for (const e of graph.edges) {
    set(e.source, e.target, e.forward);
    set(e.target, e.source, e.backward);
  }
  return pairs;
}
