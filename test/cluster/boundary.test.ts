import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The clustering stage depends on the fact layer only through the graph.json format.
 * src/cluster/** may import: files inside src/cluster, `import type` from ../types.ts,
 * graphology packages, and node built-ins. Fact-layer files (except cli.ts) must not import src/cluster.
 */

interface ImportRef {
  specifier: string;
  typeOnly: boolean;
}

const IMPORT_RE = /\b(?:import|export)\s+(type\s+)?(?:[^'";]*?\s+from\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

function importsOf(source: string): ImportRef[] {
  return [...source.matchAll(IMPORT_RE)].map((m) => ({
    specifier: m[2] ?? m[3]!,
    typeOnly: m[1] !== undefined,
  }));
}

/** Why an import from a file in src/cluster is not allowed; null when it is fine. */
function clusterViolation(fileDir: string, { specifier, typeOnly }: ImportRef): string | null {
  if (specifier.startsWith("node:")) return null;
  if (specifier === "graphology" || specifier.startsWith("graphology-")) return null;
  if (specifier.startsWith(".")) {
    const resolved = path.resolve(fileDir, specifier);
    if (resolved === path.resolve("src/types.ts")) return typeOnly ? null : "../types.ts must be `import type`";
    const rel = path.relative(path.resolve("src/cluster"), resolved);
    if (!rel.startsWith("..") && !path.isAbsolute(rel)) return null;
  }
  return "not allowed in src/cluster";
}

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(".ts"))
    .map((e) => path.join(e.parentPath, e.name))
    .sort();
}

describe("import scanner", () => {
  it("finds static, type-only, side-effect, re-export, multi-line and dynamic imports", () => {
    const src = [
      `import { a } from "./a.ts";`,
      `import type { B } from "../types.ts";`,
      `import "./side.ts";`,
      `export * from "./re.ts";`,
      `import {\n  c,\n  d,\n} from "ts-morph";`,
      `const m = await import("./lazy.ts");`,
    ].join("\n");
    expect(importsOf(src)).toEqual([
      { specifier: "./a.ts", typeOnly: false },
      { specifier: "../types.ts", typeOnly: true },
      { specifier: "./side.ts", typeOnly: false },
      { specifier: "./re.ts", typeOnly: false },
      { specifier: "ts-morph", typeOnly: false },
      { specifier: "./lazy.ts", typeOnly: false },
    ]);
  });

  it("flags fact-layer imports from src/cluster", () => {
    const dir = path.resolve("src/cluster");
    expect(clusterViolation(dir, { specifier: "ts-morph", typeOnly: false })).not.toBeNull();
    expect(clusterViolation(dir, { specifier: "../load.ts", typeOnly: false })).not.toBeNull();
    expect(clusterViolation(dir, { specifier: "../types.ts", typeOnly: false })).not.toBeNull();
    expect(clusterViolation(dir, { specifier: "../types.ts", typeOnly: true })).toBeNull();
    expect(clusterViolation(dir, { specifier: "./types.ts", typeOnly: false })).toBeNull();
    expect(clusterViolation(dir, { specifier: "graphology-communities-louvain", typeOnly: false })).toBeNull();
  });
});

describe("module boundary", () => {
  it("src/cluster imports only its own files, type-only ../types.ts, graphology and node built-ins", () => {
    const violations: string[] = [];
    for (const file of tsFiles("src/cluster")) {
      for (const ref of importsOf(readFileSync(file, "utf8"))) {
        const why = clusterViolation(path.resolve(path.dirname(file)), ref);
        if (why) violations.push(`${file}: "${ref.specifier}" — ${why}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("fact-layer files do not import src/cluster (cli.ts excepted)", () => {
    const clusterDir = path.resolve("src/cluster");
    const violations: string[] = [];
    for (const file of tsFiles("src")) {
      if (file.startsWith(path.join("src", "cluster")) || file === path.join("src", "cli.ts")) continue;
      for (const { specifier } of importsOf(readFileSync(file, "utf8"))) {
        const resolved = path.resolve(path.dirname(file), specifier);
        if (specifier.startsWith(".") && !path.relative(clusterDir, resolved).startsWith("..")) {
          violations.push(`${file}: "${specifier}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
