import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Exercise bundled worker/assets, not only Vite's development module graph.
export default defineConfig({
  ...base,
  testMatch: ["reading-library.spec.ts", "export.spec.ts", "mermaid.spec.ts", "workspace-search.spec.ts", "p0-completion.spec.ts", "math.spec.ts", "document-tabs.spec.ts", "appearance.spec.ts", "code-copy-feedback.spec.ts", "code-block-surfaces.spec.ts", "context-menus.spec.ts", "expressive-ui.spec.ts", "workbench-ui.spec.ts", "compact-toolbar.spec.ts"],
  use: { ...base.use, baseURL: "http://localhost:14720" },
  webServer: {
    command: "npm run preview -- --port 14720 --strictPort",
    url: "http://localhost:14720",
    reuseExistingServer: false,
  },
});
