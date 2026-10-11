import { ts, type NoSubstitutionTemplateLiteral, type SourceFile, type StringLiteral, type Symbol } from "ts-morph";
import { fileId } from "./load.ts";
import type { DirectedCounts, PairCounts } from "./types.ts";

type StringLiteralLike = StringLiteral | NoSubstitutionTemplateLiteral;

/** Maps symbols and module specifiers back to node ids of the analyzed file set. */
export class FileIndex {
  private readonly ids: Map<string, string>;

  constructor(files: SourceFile[], root: string) {
    this.ids = new Map(files.map((sf) => [sf.getFilePath(), fileId(sf, root)]));
  }

  id(sf: SourceFile): string | undefined {
    return this.ids.get(sf.getFilePath());
  }

  /** File declaring `symbol` after following aliases; undefined if outside the file set. */
  declaringFile(symbol: Symbol | undefined): string | undefined {
    const target = symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol;
    const decl = target?.getDeclarations()[0];
    return decl && this.id(decl.getSourceFile());
  }

  /**
   * File a module specifier string literal resolves to. Uses module resolution
   * rather than the module symbol, so script files (no import/export) resolve too.
   */
  moduleFile(specifier: StringLiteralLike): string | undefined {
    const sf = specifier.getSourceFile();
    const project = sf.getProject();
    const options = project.getCompilerOptions();
    const mode = ts.getModeForUsageLocation(sf.compilerNode, specifier.compilerNode, options);
    const resolved = ts.resolveModuleName(
      specifier.getLiteralText(),
      sf.getFilePath(),
      options,
      project.getModuleResolutionHost(),
      undefined,
      undefined,
      mode,
    ).resolvedModule;
    return resolved && this.ids.get(resolved.resolvedFileName);
  }
}

export function addCount(
  pairs: PairCounts,
  from: string,
  to: string | undefined,
  field: keyof DirectedCounts,
): void {
  if (to === undefined || to === from) return;
  let row = pairs.get(from);
  if (!row) pairs.set(from, (row = new Map()));
  let counts = row.get(to);
  if (!counts) row.set(to, (counts = { imports: 0, typeImports: 0, calls: 0 }));
  counts[field]++;
}
