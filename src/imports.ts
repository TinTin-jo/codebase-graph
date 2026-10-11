import { Node, SyntaxKind, type SourceFile } from "ts-morph";
import { addCount, FileIndex } from "./resolve.ts";
import type { PairCounts } from "./types.ts";

/**
 * Collect import relations (fills `imports` and `typeImports`).
 *
 * Named/default imports and `export { x } from` count 1 per symbol, resolved
 * through aliases (and barrels) to the declaring file. Forms without a named
 * symbol — namespace, side-effect, `export *`, dynamic `import()`,
 * `import x = require()` — count 1 against the module file itself.
 */
export function collectImports(files: SourceFile[], root: string): PairCounts {
  const index = new FileIndex(files, root);
  const pairs: PairCounts = new Map();

  for (const sf of files) {
    const from = index.id(sf)!;
    const add = (to: string | undefined, typeOnly: boolean) =>
      addCount(pairs, from, to, typeOnly ? "typeImports" : "imports");

    for (const decl of sf.getImportDeclarations()) {
      const typeOnly = decl.isTypeOnly();
      const defaultImport = decl.getDefaultImport();
      const named = decl.getNamedImports();
      if (defaultImport) add(index.declaringFile(defaultImport.getSymbol()), typeOnly);
      for (const spec of named) add(index.declaringFile(spec.getSymbol()), typeOnly || spec.isTypeOnly());
      if (decl.getNamespaceImport() || (!defaultImport && named.length === 0)) {
        add(index.moduleFile(decl.getModuleSpecifier()), typeOnly);
      }
    }

    for (const decl of sf.getExportDeclarations()) {
      const specifier = decl.getModuleSpecifier();
      if (!specifier) continue;
      const typeOnly = decl.isTypeOnly();
      const named = decl.getNamedExports();
      for (const spec of named) add(index.declaringFile(spec.getSymbol()), typeOnly || spec.isTypeOnly());
      if (named.length === 0) add(index.moduleFile(specifier), typeOnly);
    }

    for (const decl of sf.getDescendantsOfKind(SyntaxKind.ImportEqualsDeclaration)) {
      const ref = decl.getModuleReference();
      if (Node.isExternalModuleReference(ref)) {
        const expr = ref.getExpression();
        if (Node.isStringLiteral(expr)) add(index.moduleFile(expr), decl.isTypeOnly());
      }
    }

    for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      if (call.getExpression().getKind() !== SyntaxKind.ImportKeyword) continue;
      const [arg] = call.getArguments();
      if (arg && (Node.isStringLiteral(arg) || Node.isNoSubstitutionTemplateLiteral(arg))) {
        add(index.moduleFile(arg), false);
      }
    }
  }

  return pairs;
}
