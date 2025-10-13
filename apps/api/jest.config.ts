import type { Config } from "jest";

const config: Config = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/tests"],
  // IMPORTANT: use setupFilesAfterEnv so afterAll/afterEach/etc. exist
  setupFilesAfterEnv: ["<rootDir>/tests/setup.ts"],
  moduleFileExtensions: ["ts", "js", "json"],
  // Optional but handy for debugging
  verbose: true,
};

export default config;
