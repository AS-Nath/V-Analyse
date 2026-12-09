import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@cohort/engine": fileURLToPath(new URL("../engine/src/index.ts", import.meta.url)) } },
  server: { port: 5173, proxy: { "/api": "http://localhost:4000" } },   // Origin header is preserved, so the CSRF guard passes
});
