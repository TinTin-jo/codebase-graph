/** Number of segments in a POSIX dir path relative to root ("" → 0). */
export function dirDepth(dir: string): number {
  throw new Error("not implemented");
}

/** d(a,b) = depth(a) + depth(b) − 2·depth(LCA). */
export function dirDistance(dirA: string, dirB: string): number {
  throw new Error("not implemented");
}
