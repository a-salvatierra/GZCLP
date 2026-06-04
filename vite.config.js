import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Standard Vite build for GitHub Pages.
//   - base "./"  -> relative asset URLs, so it works at any project subpath
//                   (https://<user>.github.io/<repo>/).
//   - Normal external, hashed .js/.css assets with a deferred <script type="module">.
//     (The previous single-file + classic-script approach inlined the whole app
//     into one >1MB inline <script>; that non-standard setup is exactly what can
//     fail to execute when served, producing a blank page with no error.)
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    target: ["es2019", "safari12", "chrome70", "firefox68", "edge79"],
    chunkSizeWarningLimit: 5000,
  },
});
