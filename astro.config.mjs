// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";

// Hosted on GitHub Pages as a project site: https://skadizz.github.io/profile/
export default defineConfig({
  site: "https://skadizz.github.io",
  base: "/profile",
  trailingSlash: "ignore",
  integrations: [react(), sitemap()],
  vite: {
    // one copy of React and three, even when the dev dependency cache is stale
    resolve: { dedupe: ["react", "react-dom", "three", "@react-three/fiber"] },
    optimizeDeps: {
      // list every dependency the 3D island imports, so Vite never discovers one
      // mid-session (a late re-optimisation loads React/three twice: black screen)
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "three",
        "three/examples/jsm/utils/SkeletonUtils.js",
        "three/examples/jsm/loaders/KTX2Loader.js",
        "@react-three/fiber",
        "@react-three/drei",
        "@react-three/postprocessing",
        "postprocessing",
      ],
    },
  },
});
