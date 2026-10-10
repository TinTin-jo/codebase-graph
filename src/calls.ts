import type { SourceFile } from "ts-morph";
import type { PairCounts } from "./types.ts";

/** Collect cross-file call sites (fills `calls`). */
export function collectCalls(files: SourceFile[], root: string): PairCounts {
  throw new Error("not implemented");
}
