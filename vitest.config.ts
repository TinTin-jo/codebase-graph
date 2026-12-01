import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Fixture projects contain their own *.test.ts files as analysis input.
    include: ["test/*.test.ts", "test/cluster/*.test.ts"],
  },
});
