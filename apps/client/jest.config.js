/** @type {import('ts-jest').JestConfigWithTsJest} */
export default {
  preset: "ts-jest",
  testEnvironment: "node",
  testPathIgnorePatterns: [
    "<rootDir>/.next/",
    "<rootDir>/node_modules/",
    "<rootDir>/src/e2e/",
  ],
  moduleNameMapper: {
    "^@ai/(.*)$": "<rootDir>/src/$1",
  },
};
