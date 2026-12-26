import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

/** Один файл, що відкривається подвійним клацанням: шрифти, стилі й код усередині. */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), viteSingleFile()],
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 1e8, chunkSizeWarningLimit: 4000 },
});
