import path from "node:path";
import { Project, ts, type SourceFile } from "ts-morph";

export interface LoadOptions {
  includeTests?: boolean;
}

export interface LoadedProject {
  project: Project;
  /** Absolute path of the project root (directory containing tsconfig). */
  root: string;
  /** Project's own source files, after filtering, sorted by id. */
  files: SourceFile[];
}

const TEST_FILE = /\.(test|spec)\.tsx?$/;

export function loadProject(tsconfigPath: string, options: LoadOptions = {}): LoadedProject {
  const tsconfig = path.resolve(tsconfigPath);
  const root = path.dirname(tsconfig);
  const project = new Project({ tsConfigFilePath: tsconfig });

  const files = project
    .getSourceFiles()
    .filter((sf) => isOwnSource(sf, root) && (options.includeTests || !isTestFile(fileId(sf, root))))
    .sort((a, b) => compareIds(fileId(a, root), fileId(b, root)));

  if (files.length === 0) throw new Error(noSourcesMessage(tsconfig));
  return { project, root, files };
}

/** Explain an empty file set; solution-style tsconfigs (`files: []` + references) are the common cause. */
function noSourcesMessage(tsconfig: string): string {
  const shown = path.relative(process.cwd(), tsconfig);
  const references: { path: string }[] = ts.readConfigFile(tsconfig, ts.sys.readFile).config?.references ?? [];
  if (references.length === 0) {
    return `No TypeScript source files found for ${shown}; check its include/exclude.`;
  }
  const candidates = references.map(({ path: ref }) => {
    const resolved = path.resolve(path.dirname(tsconfig), ref);
    return "  " + path.relative(process.cwd(), ref.endsWith(".json") ? resolved : path.join(resolved, "tsconfig.json"));
  });
  return [
    `No TypeScript source files found for ${shown}.`,
    "It is a solution-style tsconfig (project references are not followed); pass one of its references instead:",
    ...candidates,
  ].join("\n");
}

/** POSIX path of `sf` relative to `root`. */
export function fileId(sf: SourceFile, root: string): string {
  return path.relative(root, sf.getFilePath()).split(path.sep).join("/");
}

/** Plain code-unit comparison; locale-independent so output is reproducible. */
export function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isOwnSource(sf: SourceFile, root: string): boolean {
  const id = fileId(sf, root);
  return (
    !id.startsWith("../") &&
    !path.isAbsolute(id) &&
    !sf.isInNodeModules() &&
    !sf.isDeclarationFile() &&
    /\.tsx?$/.test(id)
  );
}

function isTestFile(id: string): boolean {
  return TEST_FILE.test(id) || id.split("/").includes("__tests__");
}
