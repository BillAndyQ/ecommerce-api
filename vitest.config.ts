import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: "./tests/globalSetup.ts",
    fileParallelism: false, // Los ficheros comparten la base de pruebas
    hookTimeout: 60_000,
  },
});
