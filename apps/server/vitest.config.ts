import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/tests/**/*.test.ts"],
    exclude: ["dist/**", "node_modules/**"],
    pool: "threads",
    isolate: false,
    fileParallelism: false,
    setupFiles: ["./src/tests/setup-env.ts"],
  },
});
