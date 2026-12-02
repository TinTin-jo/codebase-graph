import type { Graph, GraphNode } from "../types.ts";

/** Tunable parameters of single-level, best-effort clustering. */
export interface ClusterParams {
  /** Seed for Louvain's rng; same seed + same input → same output. */
  seed: number;
  /** Louvain runs with seeds seed … seed+restarts−1; the highest-modularity partition is kept. */
  restarts: number;
  /** Louvain resolution γ; higher gives more, smaller groups. */
  resolution: number;
  /** Divide each edge weight by √(deg(a)·deg(b)) before clustering, to damp hub files. */
  hubNormalization: boolean;
  /** A file stays in its group only if at least this share of its edge weight stays inside the group. */
  minShare: number;
  /** Groups with fewer remaining members than this are dissolved. */
  minSize: number;
}

export const DEFAULT_CLUSTER_PARAMS: ClusterParams = {
  seed: 42,
  restarts: 20,
  resolution: 1,
  hubNormalization: true,
  minShare: 0.5,
  minSize: 2,
};

/** Edge as clustering sees it; a fact-layer GraphEdge is assignable to it. */
export interface WeightedEdge {
  source: string;
  target: string;
  weight: number;
}

/** A group of files that belong together functionally (the parent node of its members). */
export interface ClusterNode {
  kind: "cluster";
  /** "c1", "c2", …: ordered by member count descending, ties by smallest member id. */
  id: string;
  /** Number of member files. */
  size: number;
  /** Sum of member `loc`. */
  loc: number;
}

/** Fact-layer file node plus the cluster it belongs to; null when it fits no cluster. */
export interface ClusteredFileNode extends GraphNode {
  kind: "file";
  parent: string | null;
}

/** Fact-layer graph plus one level of clusters; facts are carried over unchanged. */
export interface ClusteredGraph extends Omit<Graph, "nodes"> {
  clusterSchemaVersion: 1;
  clusterParams: ClusterParams;
  /** Cluster nodes first (by id number), then file nodes (`compareIds`). */
  nodes: (ClusterNode | ClusteredFileNode)[];
}

/**
 * Code-unit order for ids, same rule as the fact layer.
 * Duplicated on purpose: the fact layer's copy lives in a module that loads ts-morph.
 */
export function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
