import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/v2": "http://localhost:3000",
      "/health": "http://localhost:3000",
      "/version": "http://localhost:3000",
    },
  },
});
