import { Project, ts } from "ts-morph";
import { describe, expect, it } from "vitest";
import { collectImports } from "../src/imports.ts";
import { loadProject } from "../src/load.ts";
import { expectedPairs, flatten, MINI_TSCONFIG, miniExpected } from "./helpers.ts";

describe("collectImports on mini fixture", () => {
  const { root, files } = loadProject(MINI_TSCONFIG);
  const pairs = collectImports(files, root);

  it("matches the hand-derived import counts", () => {
    const fields = ["imports", "typeImports"] as const;
    expect(flatten(pairs, [...fields])).toEqual(flatten(expectedPairs(miniExpected), [...fields]));
  });

  it("only fills import fields", () => {
    expect(flatten(pairs, ["calls"])).toEqual([]);
  });

  it("resolves through the barrel instead of stopping at models/index.ts", () => {
    for (const row of pairs.values()) expect(row.has("src/models/index.ts")).toBe(false);
  });
});

describe("collectImports on forms not in the fixture", () => {
  const project = new Project({
    useInMemoryFileSystem: true,
    compilerOptions: { module: ts.ModuleKind.Preserve, moduleResolution: ts.ModuleResolutionKind.Bundler },
  });
  project.createSourceFile("/a.ts", "export const a = 1; export type T = number;");
  project.createSourceFile("/side.ts", "globalThis.x = 1;");
  project.createSourceFile(
    "/main.ts",
    [
      'import "./side";',
      'import a = require("./a");',
      'export * as ns from "./a";',
      'export type { T } from "./a";',
      'import { a as renamed, type T as U } from "./a";',
    ].join("\n"),
  );
  const pairs = collectImports(project.getSourceFiles(), "/");

  it("counts side-effect, require, namespace re-export, renamed and type specifiers", () => {
    expect(flatten(pairs, ["imports", "typeImports"])).toEqual([
      ["main.ts", "a.ts", 3, 2], // require + export * as ns + renamed; export type T + type U
      ["main.ts", "side.ts", 1, 0],
    ]);
  });
});
