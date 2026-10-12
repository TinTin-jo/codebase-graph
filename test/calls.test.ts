import { Project, ts } from "ts-morph";
import { describe, expect, it } from "vitest";
import { collectCalls } from "../src/calls.ts";
import { loadProject } from "../src/load.ts";
import { expectedPairs, flatten, MINI_TSCONFIG, miniExpected } from "./helpers.ts";

describe("collectCalls on mini fixture", () => {
  const { root, files } = loadProject(MINI_TSCONFIG);
  const pairs = collectCalls(files, root);

  it("matches the hand-derived call counts", () => {
    expect(flatten(pairs, ["calls"])).toEqual(flatten(expectedPairs(miniExpected), ["calls"]));
  });

  it("only fills the calls field", () => {
    expect(flatten(pairs, ["imports", "typeImports"])).toEqual([]);
  });
});

describe("collectCalls on cases not in the fixture", () => {
  const project = new Project({
    useInMemoryFileSystem: true,
    compilerOptions: { jsx: ts.JsxEmit.Preserve, strict: true },
  });
  project.createSourceFile(
    "/jsx.d.ts",
    "declare namespace JSX { interface Element {} interface IntrinsicElements { [n: string]: unknown } }",
  );
  project.createSourceFile(
    "/lib.ts",
    [
      "export interface Greeter { greet(): string }",
      "export function helper(n: number): number { return n; }",
      "export const util = { run(): number { return 1; } };",
      "export const ns = { Comp: (): JSX.Element => ({}) };",
    ].join("\n"),
  );
  project.createSourceFile(
    "/impl.ts",
    ['import type { Greeter } from "./lib";', 'export class Impl implements Greeter { greet() { return "hi"; } }'].join(
      "\n",
    ),
  );
  project.createSourceFile(
    "/main.tsx",
    [
      'import { helper, ns, util, type Greeter } from "./lib";',
      'import { Impl } from "./impl";',
      "const g: Greeter = new Impl();", // impl.ts
      "g.greet();", // lib.ts: interface, not Impl (known limit)
      "const u: typeof util | undefined = util;",
      "u?.run();", // lib.ts: optional call
      "const el = <ns.Comp />;", // lib.ts: member JSX tag
      "[1, 2].map(helper);", // map is lib.d.ts; helper passed as value is not counted
    ].join("\n"),
  );
  const files = project.getSourceFiles().filter((sf) => !sf.isDeclarationFile());
  const pairs = collectCalls(files, "/");

  it("resolves optional calls, member JSX, and interface calls to the interface", () => {
    expect(flatten(pairs, ["calls"])).toEqual([
      ["main.tsx", "impl.ts", 1],
      ["main.tsx", "lib.ts", 3],
    ]);
  });
});
