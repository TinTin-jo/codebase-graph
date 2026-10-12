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

describe("loadProject on an empty file set", () => {
  it("rejects a solution-style tsconfig and lists its references", () => {
    expect(() => loadProject("test/fixtures/solution/tsconfig.json")).toThrow(
      /solution-style[\s\S]*test\/fixtures\/mini\/tsconfig\.json/,
    );
  });
});
