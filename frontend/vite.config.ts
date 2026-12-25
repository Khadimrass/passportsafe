import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Un fichier par drapeau, jamais dans le JavaScript : le navigateur ne charge que ceux qu'il affiche
  build: { assetsInlineLimit: 0 },
  server: {
    proxy: { "/api": "http://localhost:8000" },
  },
});
