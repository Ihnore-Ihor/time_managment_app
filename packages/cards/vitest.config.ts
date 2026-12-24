import { defineConfig } from "vitest/config";
// e2e/ запускає node --test: там справжній браузер.
export default defineConfig({ test: { include: ["test/**/*.test.{ts,tsx}"] } });
