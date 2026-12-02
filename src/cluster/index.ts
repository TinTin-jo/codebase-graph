import type { Graph } from "../types.ts";
import { bestLouvain } from "./partition.ts";
import { selectClusters } from "./select.ts";
import {
  compareIds,
  DEFAULT_CLUSTER_PARAMS,
  type ClusteredFileNode,
  type ClusteredGraph,
  type ClusterNode,
  type ClusterParams,
  type WeightedEdge,
} from "./types.ts";
import { normalizeHubs } from "./weight.ts";

/**
 * Validated graph.json → graph with one level of clusters. Facts are carried over unchanged;
 * the input is not mutated. Same input and params → same output.
 */
export function clusterGraph(graph: Graph, overrides: Partial<ClusterParams> = {}): ClusteredGraph {
  const params = checkParams({ ...DEFAULT_CLUSTER_PARAMS, ...overrides });

  const raw: WeightedEdge[] = graph.edges.map(({ source, target, weight }) => ({ source, target, weight }));
  const edges = params.hubNormalization ? normalizeHubs(raw) : raw;
  const groups = bestLouvain(
    graph.nodes.map((n) => n.id),
    edges,
    { resolution: params.resolution, seed: params.seed, restarts: params.restarts },
  );
  const kept = selectClusters(groups, edges, params);

  const locOf = new Map(graph.nodes.map((n) => [n.id, n.loc]));
  const parentOf = new Map<string, string>();
  const clusters: ClusterNode[] = kept.map((members, i) => {
    const id = `c${i + 1}`;
    for (const m of members) parentOf.set(m, id);
    return { kind: "cluster", id, size: members.length, loc: members.reduce((sum, m) => sum + locOf.get(m)!, 0) };
  });
  const files: ClusteredFileNode[] = [...graph.nodes]
    .sort((a, b) => compareIds(a.id, b.id))
    .map((n) => ({
      kind: "file",
      id: n.id,
      dir: n.dir,
      depth: n.depth,
      loc: n.loc,
      tsconfig: n.tsconfig,
      parent: parentOf.get(n.id) ?? null,
    }));

  return {
    schemaVersion: graph.schemaVersion,
    root: graph.root,
    tsconfig: graph.tsconfig,
    params: graph.params,
    clusterSchemaVersion: 1,
    clusterParams: {
      seed: params.seed,
      restarts: params.restarts,
      resolution: params.resolution,
      hubNormalization: params.hubNormalization,
      minShare: params.minShare,
      minSize: params.minSize,
    },
    nodes: [...clusters, ...files],
    edges: graph.edges,
  };
}

/**
 * Canonical on-disk form: 2-space indent + trailing newline.
 * Same as the fact layer's serializeGraph, kept separate because src/cluster must not import build.ts.
 */
export function serializeClustered(clustered: ClusteredGraph): string {
  return JSON.stringify(clustered, null, 2) + "\n";
}

function checkParams(p: ClusterParams): ClusterParams {
  const fail = (field: keyof ClusterParams, expected: string) => {
    throw new Error(`invalid cluster param ${field}: expected ${expected}, got ${JSON.stringify(p[field])}`);
  };
  if (!Number.isSafeInteger(p.seed)) fail("seed", "an integer");
  if (!(Number.isInteger(p.restarts) && p.restarts >= 1)) fail("restarts", "an integer ≥ 1");
  if (!(Number.isFinite(p.resolution) && p.resolution > 0)) fail("resolution", "a positive number");
  if (typeof p.hubNormalization !== "boolean") fail("hubNormalization", "a boolean");
  if (!(Number.isFinite(p.minShare) && p.minShare >= 0 && p.minShare <= 1)) fail("minShare", "a number in [0, 1]");
  if (!(Number.isInteger(p.minSize) && p.minSize >= 1)) fail("minSize", "an integer ≥ 1");
  return p;
}
