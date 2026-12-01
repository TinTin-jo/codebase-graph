import { UndirectedGraph } from "graphology";
import louvainModule from "graphology-communities-louvain";
import { compareIds, type WeightedEdge } from "./types.ts";

// CommonJS package (`module.exports = fn`) whose .d.ts says `export default`: under NodeNext the
// default import is the function itself at runtime, but TypeScript types it as the module namespace.
const louvain = louvainModule as unknown as typeof louvainModule.default;

export interface LouvainOptions {
  resolution: number;
  seed: number;
}

/**
 * Partition all nodes with Louvain. Returns canonical groups: members sorted by `compareIds`,
 * groups sorted by first member; isolated nodes come back as singleton groups.
 * Nodes and edges are inserted in sorted order, so the result does not depend on input order.
 */
export function runLouvain(
  nodeIds: readonly string[],
  edges: readonly WeightedEdge[],
  { resolution, seed }: LouvainOptions,
): string[][] {
  const nodes = [...nodeIds].sort(compareIds);
  if (edges.length === 0) return nodes.map((id) => [id]);

  const graph = new UndirectedGraph();
  for (const id of nodes) graph.addNode(id);
  const sorted = edges
    .map(({ source, target, weight }) => (compareIds(source, target) <= 0 ? { source, target, weight } : { source: target, target: source, weight }))
    .sort((a, b) => compareIds(a.source, b.source) || compareIds(a.target, b.target));
  for (const { source, target, weight } of sorted) graph.addEdge(source, target, { weight });

  const community = louvain(graph, { getEdgeWeight: "weight", resolution, rng: mulberry32(seed) });

  const groups = new Map<number, string[]>();
  for (const id of nodes) {
    const c = community[id]!;
    let members = groups.get(c);
    if (!members) groups.set(c, (members = []));
    members.push(id); // nodes are already sorted, so members are too
  }
  return [...groups.values()].sort((a, b) => compareIds(a[0]!, b[0]!));
}

/** Small seeded PRNG (uniform in [0, 1)); same seed → same sequence. */
function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
