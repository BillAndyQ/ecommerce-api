import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    fileParallelism: false, // Los ficheros comparten la base de pruebas
    projects: [
      // Reglas con dobles: sin SQL Server ni Redis
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        extends: true,
        test: {
          name: "api",
          include: ["tests/*.test.ts"],
          globalSetup: "./tests/globalSetup.ts",
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
