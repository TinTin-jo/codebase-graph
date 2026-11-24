/** Tunable parameters of the weight formula. */
export interface Params {
  alpha: number;
  beta: number;
  lambda: number;
  tau: number;
  typeImportFactor: number;
}

export const DEFAULT_PARAMS: Params = {
  alpha: 1,
  beta: 1,
  lambda: 0.3,
  tau: 2,
  typeImportFactor: 0.5,
};

/** Raw counts for one direction of a file pair. */
export interface DirectedCounts {
  /** Imported symbols (value imports). */
  imports: number;
  /** Imported symbols via `import type` / type-only specifiers. */
  typeImports: number;
  /** Static call sites (calls, `new`, JSX elements). */
  calls: number;
}

export interface GraphNode {
  /** POSIX path relative to project root. */
  id: string;
  /** Directory of the file, relative to project root ("" for root). */
  dir: string;
  /** Number of segments in `dir`. */
  depth: number;
  /** Lines of code. */
  loc: number;
  /** tsconfig that owns this file (analyzed with its options), relative to root. */
  tsconfig: string;
}

/** Undirected edge; `source < target` lexicographically. */
export interface GraphEdge {
  source: string;
  target: string;
  /** source → target */
  forward: DirectedCounts;
  /** target → source */
  backward: DirectedCounts;
  dirDistance: number;
  weight: number;
}

export interface Graph {
  schemaVersion: 2;
  root: string;
  /** Entry tsconfig, relative to root. */
  tsconfig: string;
  params: Params;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** Directed counts keyed by `from` file id, then `to` file id. */
export type PairCounts = Map<string, Map<string, DirectedCounts>>;
