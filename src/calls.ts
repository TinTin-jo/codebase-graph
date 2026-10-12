import { Node, SyntaxKind, type SourceFile } from "ts-morph";
import { addCount, FileIndex } from "./resolve.ts";
import type { PairCounts } from "./types.ts";

/**
 * Collect cross-file call sites (fills `calls`).
 *
 * Counts each `f()`, `new C()` and JSX element whose callee resolves (through
 * aliases) to a declaration in another analyzed file. Known limits: calls via
 * an interface resolve to the interface; functions passed as values are not counted.
 */
export function collectCalls(files: SourceFile[], root: string): PairCounts {
  const index = new FileIndex(files, root);
  const pairs: PairCounts = new Map();

  for (const sf of files) {
    const from = index.id(sf)!;
    sf.forEachDescendant((node) => {
      const callee = calleeName(node);
      if (callee) addCount(pairs, from, index.declaringFile(callee.getSymbol()), "calls");
    });
  }

  return pairs;
}

/** The node naming what a call site invokes, or undefined if `node` is not a call site. */
function calleeName(node: Node): Node | undefined {
  if (Node.isCallExpression(node) || Node.isNewExpression(node)) {
    const expr = node.getExpression();
    return expr.getKind() === SyntaxKind.ImportKeyword ? undefined : memberName(expr);
  }
  if (Node.isJsxOpeningElement(node) || Node.isJsxSelfClosingElement(node)) {
    return memberName(node.getTagNameNode());
  }
  return undefined;
}

/** `a.b.c` → `c`; anything else unchanged. */
function memberName(expr: Node): Node {
  return Node.isPropertyAccessExpression(expr) ? expr.getNameNode() : expr;
}
