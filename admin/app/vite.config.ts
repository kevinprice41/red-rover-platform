import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.ADMIN_WEB_PORT || 5173),
    proxy: {
      "/api": { target: process.env.ADMIN_API_ORIGIN || "http://127.0.0.1:8787", changeOrigin: true },
    },
  },
});
