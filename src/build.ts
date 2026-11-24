import path from "node:path";
import { collectCalls } from "./calls.ts";
import { posixRelative } from "./discover.ts";
import { dirDepth, dirDistance } from "./distance.ts";
import { collectImports } from "./imports.ts";
import { compareIds, fileId, loadProject, type LoadedProject, type LoadOptions } from "./load.ts";
import { DEFAULT_PARAMS, type Graph, type GraphEdge, type GraphNode, type PairCounts, type Params } from "./types.ts";
import { reweight } from "./weight.ts";

export interface BuildOptions extends LoadOptions {
  params?: Partial<Params>;
}

/** Load the project (tsconfig or directory), collect signals, and assemble a deterministic graph. */
export function buildGraph(entryPath: string, options: BuildOptions = {}): Graph {
  return assembleGraph(loadProject(entryPath, options), options.params);
}

/** Assemble a graph from an already loaded project. */
export function assembleGraph(loaded: LoadedProject, paramOverrides: Partial<Params> = {}): Graph {
  const params: Params = { ...DEFAULT_PARAMS, ...paramOverrides };
  const { root, entry, files, tsconfigOf } = loaded;

  const nodes: GraphNode[] = files.map((sf) => {
    const id = fileId(sf, root);
    const dir = parentDir(id);
    return { id, dir, depth: dirDepth(dir), loc: countLoc(sf.getFullText()), tsconfig: tsconfigOf.get(id)! };
  });
  const dirOf = new Map(nodes.map((n) => [n.id, n.dir]));

  const directed = mergePairs(collectImports(files, root), collectCalls(files, root));
  const edges = new Map<string, GraphEdge>();
  for (const [from, row] of directed) {
    for (const [to, counts] of row) {
      const [source, target] = compareIds(from, to) < 0 ? [from, to] : [to, from];
      const key = `${source}\0${target}`;
      let edge = edges.get(key);
      if (!edge) {
        edge = {
          source,
          target,
          forward: { imports: 0, typeImports: 0, calls: 0 },
          backward: { imports: 0, typeImports: 0, calls: 0 },
          dirDistance: dirDistance(dirOf.get(source)!, dirOf.get(target)!),
          weight: 0,
        };
        edges.set(key, edge);
      }
      Object.assign(from === source ? edge.forward : edge.backward, counts);
    }
  }

  const graph: Graph = {
    schemaVersion: 2,
    root,
    tsconfig: posixRelative(root, entry),
    params,
    nodes,
    edges: [...edges.values()].sort((a, b) => compareIds(a.source, b.source) || compareIds(a.target, b.target)),
  };
  return reweight(graph, params);
}

/** Canonical on-disk form of a graph. */
export function serializeGraph(graph: Graph): string {
  return JSON.stringify(graph, null, 2) + "\n";
}

function parentDir(id: string): string {
  const dir = path.posix.dirname(id);
  return dir === "." ? "" : dir;
}

/** Non-blank lines. */
function countLoc(text: string): number {
  return text.split(/\r?\n/).filter((line) => line.trim() !== "").length;
}

/** Sum several directed count tables into a new one. */
function mergePairs(...tables: PairCounts[]): PairCounts {
  const merged: PairCounts = new Map();
  for (const table of tables) {
    for (const [from, row] of table) {
      let out = merged.get(from);
      if (!out) merged.set(from, (out = new Map()));
      for (const [to, c] of row) {
        const acc = out.get(to) ?? { imports: 0, typeImports: 0, calls: 0 };
        out.set(to, {
          imports: acc.imports + c.imports,
          typeImports: acc.typeImports + c.typeImports,
          calls: acc.calls + c.calls,
        });
      }
    }
  }
  return merged;
}
