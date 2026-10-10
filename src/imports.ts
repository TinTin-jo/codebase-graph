import type { SourceFile } from "ts-morph";
import type { PairCounts } from "./types.ts";

/** Collect import relations (fills `imports` and `typeImports`). */
export function collectImports(files: SourceFile[], root: string): PairCounts {
  throw new Error("not implemented");
}
