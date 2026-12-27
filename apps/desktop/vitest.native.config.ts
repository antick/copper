import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["electron/**/*.test.ts"],
    globals: false,
    // Its files import each other in a way that Node cannot follow.
    server: { deps: { inline: ["rrule"] } },
  },
});
