import { defineConfig } from "@trigger.dev/sdk/v3";

// The only Trigger.dev config of the repo (apps/frontend had an older copy
// without the @napi-rs/canvas fix). Run from the repo root:
// `pnpm trigger:dev`, `pnpm trigger:deploy`.
export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF || "proj_lhpldvpiqdnqtlssnzgm",
  runtime: "node",
  logLevel: "info",
  // Default duration for tasks; overridable per-task
  maxDuration: 300,
  retries: {
    enabledInDev: false,
    default: { maxAttempts: 2, factor: 2, minTimeoutInMs: 2_000 },
  },
  dirs: ["./packages/frontend/backend/dashboard/src/trigger"],
  // Build dependencies into the worker bundle.
  // pdf-parse and pdfjs-dist sometimes trip over Trigger.dev's bundler;
  // mark them external so the runtime resolves them from node_modules.
  build: {
    // `@napi-rs/canvas` ships a native `.node` binary and must not be bundled;
    // it supplies the `DOMMatrix`/`ImageData`/`Path2D` globals that
    // `pdf-parse` (pdfjs-dist) needs at runtime.
    external: ["pdf-parse", "tesseract.js", "@napi-rs/canvas"],
  },
});
