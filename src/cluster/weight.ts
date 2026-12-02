import type { WeightedEdge } from "./types.ts";

/**
 * Damp hub files: w' = w / √(deg(a)·deg(b)), deg = number of neighbors within `edges`.
 * Keeps input order, does not mutate, does not round; extra fields on the input edges are dropped.
 */
export function normalizeHubs(edges: readonly WeightedEdge[]): WeightedEdge[] {
  const degree = new Map<string, number>();
  for (const { source, target } of edges) {
    degree.set(source, (degree.get(source) ?? 0) + 1);
    degree.set(target, (degree.get(target) ?? 0) + 1);
  }
  return edges.map(({ source, target, weight }) => ({
    source,
    target,
    weight: weight / Math.sqrt(degree.get(source)! * degree.get(target)!),
  }));
}
