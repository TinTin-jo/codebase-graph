/** Number of segments in a POSIX dir path relative to root ("" → 0). */
export function dirDepth(dir: string): number {
  return segments(dir).length;
}

/** d(a,b) = depth(a) + depth(b) − 2·depth(LCA). */
export function dirDistance(dirA: string, dirB: string): number {
  const a = segments(dirA);
  const b = segments(dirB);
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common++;
  return a.length + b.length - 2 * common;
}

function segments(dir: string): string[] {
  return dir === "" ? [] : dir.split("/");
}
