import type { DirectedCounts, Params } from "./types.ts";

/** w = (α·I + β·ln(1 + C)) · (λ + (1−λ)·e^(−d/τ)) */
export function edgeWeight(
  forward: DirectedCounts,
  backward: DirectedCounts,
  dirDistance: number,
  params: Params,
): number {
  throw new Error("not implemented");
}
