import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { demeterMock } from "./mock/plugin";

export default defineConfig({
  plugins: [react(), demeterMock()],
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
