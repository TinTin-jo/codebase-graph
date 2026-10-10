import type { Graph, Params } from "./types.ts";
import type { LoadOptions } from "./load.ts";

export interface BuildOptions extends LoadOptions {
  params?: Partial<Params>;
}

/** Load the project, collect signals, and assemble a deterministic graph. */
export function buildGraph(tsconfigPath: string, options: BuildOptions = {}): Graph {
  throw new Error("not implemented");
}
