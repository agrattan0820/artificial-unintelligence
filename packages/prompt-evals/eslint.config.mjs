import { config } from "eslint-config-custom/library";

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...config,
  {
    rules: {
      // Offline CLI reads provider keys that production turbo tasks never use.
      "turbo/no-undeclared-env-vars": "off",
    },
  },
  {
    files: ["**/*.test.ts"],
    rules: {
      // node:test describe/test return promises that the runner owns.
      "@typescript-eslint/no-floating-promises": "off",
    },
  },
];
