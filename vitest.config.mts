/**
 * Configuration Vitest — outillage de développement uniquement.
 * Ce fichier n'est PAS copié dans le projet principal.
 */

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
