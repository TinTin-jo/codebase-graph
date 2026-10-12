import type { DirectedCounts, Graph, Params } from "./types.ts";

/** w = (α·I + β·ln(1 + C)) · (λ + (1−λ)·e^(−d/τ)) */
export function edgeWeight(
  forward: DirectedCounts,
  backward: DirectedCounts,
  dirDistance: number,
  params: Params,
): number {
  const { alpha, beta, lambda, tau, typeImportFactor } = params;
  const imports =
    forward.imports + backward.imports + typeImportFactor * (forward.typeImports + backward.typeImports);
  const calls = forward.calls + backward.calls;
  const proximity = lambda + (1 - lambda) * Math.exp(-dirDistance / tau);
  return (alpha * imports + beta * Math.log1p(calls)) * proximity;
}

/** Recompute edge weights from raw counts under new params; no re-parsing needed. */
export function reweight(graph: Graph, params: Params): Graph {
  return {
    ...graph,
    params,
    edges: graph.edges.map((e) => ({
      ...e,
      weight: roundWeight(edgeWeight(e.forward, e.backward, e.dirDistance, params)),
    })),
  };
}

/** Round to 4 decimals for output. */
export function roundWeight(w: number): number {
  return Math.round(w * 1e4) / 1e4;
}
