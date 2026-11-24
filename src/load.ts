import path from "node:path";
import { Project, type SourceFile } from "ts-morph";
import { discoverConfigs, posixRelative, resolveEntry, type ConfigUnit, type DiscoverOptions } from "./discover.ts";

export type LoadOptions = DiscoverOptions;

export interface LoadedProject {
  /** Absolute path of the project root (directory containing the entry tsconfig). */
  root: string;
  /** Absolute path of the entry tsconfig. */
  entry: string;
  /** Every config reached from the entry, in visit order (including ones that own no files). */
  units: ConfigUnit[];
  /** Own source files across all configs, sorted by id. */
  files: SourceFile[];
  /** Node id → owning tsconfig, relative to root. */
  tsconfigOf: Map<string, string>;
}

/**
 * Load the project at `entryPath` (a tsconfig or a directory containing one),
 * following project references. Each file comes from the Project of the config
 * that owns it, so it is resolved with that config's compiler options.
 */
export function loadProject(entryPath: string, options: LoadOptions = {}): LoadedProject {
  const entry = resolveEntry(entryPath);
  const root = path.dirname(entry);
  const units = discoverConfigs(entry, root, options);

  const files: SourceFile[] = [];
  const tsconfigOf = new Map<string, string>();
  for (const unit of units) {
    if (unit.files.length === 0) continue;
    const project = new Project({ tsConfigFilePath: unit.tsconfig });
    const config = posixRelative(root, unit.tsconfig);
    for (const file of unit.files) {
      const sf = project.getSourceFileOrThrow(file);
      files.push(sf);
      tsconfigOf.set(fileId(sf, root), config);
    }
  }
  files.sort((a, b) => compareIds(fileId(a, root), fileId(b, root)));

  if (files.length === 0) throw new Error(noSourcesMessage(root, units));
  return { root, entry, units, files, tsconfigOf };
}

function noSourcesMessage(root: string, units: ConfigUnit[]): string {
  const shown = path.relative(process.cwd(), root) || ".";
  return [
    `No TypeScript source files found under ${shown}. Searched ${units.length} tsconfig(s):`,
    ...units.map((u) => `  ${path.relative(process.cwd(), u.tsconfig)} (${u.total} files under root)`),
    "Check their include/exclude, or pass a tsconfig/directory that contains the sources.",
  ].join("\n");
}

/** POSIX path of `sf` relative to `root`. */
export function fileId(sf: SourceFile, root: string): string {
  return posixRelative(root, sf.getFilePath());
}

/** Plain code-unit comparison; locale-independent so output is reproducible. */
export function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
