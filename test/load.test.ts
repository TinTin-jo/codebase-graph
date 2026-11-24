import { describe, expect, it } from "vitest";
import { fileId, loadProject } from "../src/load.ts";

const TSCONFIG = "test/fixtures/mini/tsconfig.json";

const MINI_IDS = [
  "src/index.ts",
  "src/lazy.ts",
  "src/models/index.ts",
  "src/models/order.ts",
  "src/models/user.ts",
  "src/services/orderService.ts",
  "src/services/userService.ts",
  "src/ui/App.tsx",
  "src/ui/UserCard.tsx",
  "src/utils/format.ts",
];

describe("loadProject", () => {
  it("returns the project's own sources, sorted, excluding .d.ts and tests", () => {
    const { root, files } = loadProject(TSCONFIG);
    expect(files.map((f) => fileId(f, root))).toEqual(MINI_IDS);
  });

  it("includes test files when includeTests is set", () => {
    const { root, files } = loadProject(TSCONFIG, { includeTests: true });
    const ids = files.map((f) => fileId(f, root));
    expect(ids).toEqual([...MINI_IDS, "src/utils/format.test.ts"].sort());
  });

  it("never includes declaration files or node_modules", () => {
    const { root, files } = loadProject(TSCONFIG, { includeTests: true });
    for (const id of files.map((f) => fileId(f, root))) {
      expect(id).not.toMatch(/\.d\.ts$/);
      expect(id).not.toContain("node_modules");
    }
  });
});

describe("loadProject following project references", () => {
  const MULTI = "test/fixtures/multi";
  const owners = (opts = {}) => Object.fromEntries(loadProject(MULTI, opts).tsconfigOf);

  it("merges all configs; each file is owned by the first config that includes it", () => {
    // src/* is in both app and spec; app comes first. The entry tsconfig.json owns nothing.
    expect(owners()).toEqual({
      "scripts/build.ts": "tsconfig.node.json",
      "src/lib/greet.ts": "tsconfig.app.json",
      "src/main.ts": "tsconfig.app.json",
      "vite.config.ts": "tsconfig.node.json",
    });
  });

  it("assigns test files to the config that includes them when includeTests is set", () => {
    expect(owners({ includeTests: true })["src/lib/greet.test.ts"]).toBe("tsconfig.spec.json");
  });

  it("lists every visited config in reference order, including unused ones", () => {
    const { root, units } = loadProject(MULTI);
    expect(units.map((u) => [u.tsconfig.slice(root.length + 1), u.files.length, u.total])).toEqual([
      ["tsconfig.json", 0, 0],
      ["tsconfig.app.json", 2, 2],
      ["tsconfig.node.json", 2, 2],
      ["tsconfig.spec.json", 0, 2],
    ]);
  });

  it("accepts a directory or its tsconfig.json interchangeably", () => {
    const fromDir = loadProject(MULTI);
    const fromFile = loadProject(`${MULTI}/tsconfig.json`);
    expect(fromDir.entry).toBe(fromFile.entry);
    expect(Object.fromEntries(fromDir.tsconfigOf)).toEqual(Object.fromEntries(fromFile.tsconfigOf));
  });
});

describe("loadProject on an empty file set", () => {
  it("rejects configs whose files all lie outside root and lists what was searched", () => {
    // solution/ references ../mini: followed, but mini's files are outside solution/.
    expect(() => loadProject("test/fixtures/solution")).toThrow(
      /No TypeScript source files[\s\S]*solution\/tsconfig\.json[\s\S]*mini\/tsconfig\.json/,
    );
  });

  it("reports a missing tsconfig", () => {
    expect(() => loadProject("test/fixtures/does-not-exist")).toThrow(/tsconfig not found/);
  });
});
