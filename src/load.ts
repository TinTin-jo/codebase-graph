import type { Project, SourceFile } from "ts-morph";

export interface LoadOptions {
  includeTests?: boolean;
}

export interface LoadedProject {
  project: Project;
  /** Absolute path of the project root (directory containing tsconfig). */
  root: string;
  /** Project's own source files, after filtering. */
  files: SourceFile[];
}

export function loadProject(tsconfigPath: string, options: LoadOptions = {}): LoadedProject {
  throw new Error("not implemented");
}
