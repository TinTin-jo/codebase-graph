import { compareIds, type ClusterParams, type WeightedEdge } from "./types.ts";

type Groups = readonly (readonly string[])[];

/**
 * share(v) = weight of v's edges into its own group ÷ weight of all v's edges (0 when v has no edges).
 * Every grouped node gets an entry. Throws if a node is in two groups or an edge end is in none.
 */
export function shares(groups: Groups, edges: readonly WeightedEdge[]): Map<string, number> {
  const groupOf = new Map<string, number>();
  groups.forEach((members, i) => {
    for (const id of members) {
      if (groupOf.has(id)) throw new Error(`node ${JSON.stringify(id)} is in more than one group`);
      groupOf.set(id, i);
    }
  });

  const inside = new Map<string, number>();
  const total = new Map<string, number>();
  for (const id of groupOf.keys()) {
    inside.set(id, 0);
    total.set(id, 0);
  }
  for (const { source, target, weight } of edges) {
    for (const end of [source, target]) {
      if (!groupOf.has(end)) throw new Error(`edge end ${JSON.stringify(end)} is in no group`);
    }
    const same = groupOf.get(source) === groupOf.get(target);
    for (const end of [source, target]) {
      total.set(end, total.get(end)! + weight);
      if (same) inside.set(end, inside.get(end)! + weight);
    }
  }

  const result = new Map<string, number>();
  for (const [id, t] of total) result.set(id, t === 0 ? 0 : inside.get(id)! / t);
  return result;
}

/**
 * Best-effort selection on a partition, iterated to a fixed point: recompute every share against the
 * current members, drop all files with share < minShare at once, repeat until nothing is dropped;
 * then dissolve groups with fewer than minSize members. Every kept file thus has share ≥ minShare
 * against its final cluster (dissolving a group does not change any other group's shares).
 * Returns kept clusters with members sorted by `compareIds`, ordered by size descending, ties by
 * smallest member id; the i-th cluster becomes `c{i+1}`.
 */
export function selectClusters(
  groups: Groups,
  edges: readonly WeightedEdge[],
  { minShare, minSize }: Pick<ClusterParams, "minShare" | "minSize">,
): string[][] {
  let current = groups.map((members) => [...members]);
  const dropped: string[] = [];
  for (;;) {
    // Dropped files sit in singleton groups so that every edge end still belongs to a group.
    const share = shares([...current, ...dropped.map((id) => [id])], edges);
    const next = current.map((members) => members.filter((id) => share.get(id)! >= minShare));
    const removed = current.flatMap((members) => members.filter((id) => share.get(id)! < minShare));
    if (removed.length === 0) break;
    dropped.push(...removed);
    current = next;
  }
  return current
    .filter((members) => members.length >= minSize && members.length > 0)
    .map((members) => members.sort(compareIds))
    .sort((a, b) => b.length - a.length || compareIds(a[0]!, b[0]!));
}
