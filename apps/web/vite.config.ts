import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: {
    port: 5178,
    // 127.0.0.1, bukan localhost: API hanya mendengarkan di IPv4
    proxy: { "/api": { target: loadEnv(mode, import.meta.dirname, "").API_PROXY_TARGET || "http://127.0.0.1:3110", ws: true, rewrite: (p) => p.replace(/^\/api/, "") } },
  },
}));
