import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { ts } from "ts-morph";

export interface DiscoverOptions {
  includeTests?: boolean;
}

/** One tsconfig reached from the entry, with the files it owns. */
export interface ConfigUnit {
  /** Absolute path. */
  tsconfig: string;
  /** Absolute paths of the files analyzed under this config (first-wins ownership), sorted. */
  files: string[];
  /** Own source files this config includes, before ownership dedup. */
  total: number;
}

const TEST_FILE = /\.(test|spec)\.tsx?$/;

/** A directory means `<dir>/tsconfig.json`. Throws if the config does not exist. */
export function resolveEntry(arg: string): string {
  const abs = path.resolve(arg);
  const entry = existsSync(abs) && statSync(abs).isDirectory() ? path.join(abs, "tsconfig.json") : abs;
  if (!existsSync(entry)) throw new Error(`tsconfig not found: ${path.relative(process.cwd(), entry) || entry}`);
  return entry;
}

/**
 * Visit the entry and its project references depth-first in declaration order.
 * A file included by several configs is owned by the first one that includes it.
 */
export function discoverConfigs(entry: string, root: string, options: DiscoverOptions = {}): ConfigUnit[] {
  const host: ts.ParseConfigFileHost = { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} };
  const visited = new Set<string>();
  const claimed = new Set<string>();
  const units: ConfigUnit[] = [];

  const visit = (config: string) => {
    if (visited.has(config)) return;
    visited.add(config);
    if (!existsSync(config)) {
      console.warn(`warning: referenced tsconfig not found: ${path.relative(process.cwd(), config)}`);
      return;
    }
    const parsed = ts.getParsedCommandLineOfConfigFile(config, {}, host);
    if (!parsed) return;

    const own = parsed.fileNames
      .map((f) => path.resolve(f))
      .filter((f) => isOwnSource(f, root) && (options.includeTests || !isTestFile(posixRelative(root, f))));
    const files = own.filter((f) => !claimed.has(f));
    for (const f of files) claimed.add(f);
    units.push({ tsconfig: config, files: files.sort(), total: own.length });

    for (const ref of parsed.projectReferences ?? []) {
      visit(ref.path.endsWith(".json") ? ref.path : path.join(ref.path, "tsconfig.json"));
    }
  };

  visit(entry);
  return units;
}

export function posixRelative(root: string, file: string): string {
  return path.relative(root, file).split(path.sep).join("/");
}

function isOwnSource(file: string, root: string): boolean {
  const id = posixRelative(root, file);
  return (
    !id.startsWith("../") &&
    !path.isAbsolute(id) &&
    !id.split("/").includes("node_modules") &&
    !id.endsWith(".d.ts") &&
    /\.tsx?$/.test(id)
  );
}

function isTestFile(id: string): boolean {
  return TEST_FILE.test(id) || id.split("/").includes("__tests__");
}
