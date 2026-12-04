import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// The network nodes are named by deployment.json at run time, so any TLS endpoint is allowed.
const CONTENT_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  // Charts position their marks with style attributes.
  "style-src 'self' 'unsafe-inline'",
  // Wallets hand their icons over as data URLs.
  "img-src 'self' data:",
  "connect-src 'self' https: wss: http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

// Added to the build only: the development server relies on an inline script.
const contentPolicy: Plugin = {
  name: "content-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_POLICY },
      injectTo: "head-prepend",
    },
  ],
};

export default defineConfig({
  plugins: [react(), tailwindcss(), contentPolicy],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // The views are driven by the browser journeys, which this report does not count.
    coverage: {
      include: ["src/**/*.{ts,tsx}", "scripts/ops/**/*.ts"],
      exclude: ["src/generated/**"],
      reporter: ["text", "text-summary"],
    },
  },
});
