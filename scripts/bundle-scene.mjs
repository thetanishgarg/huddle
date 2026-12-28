#!/usr/bin/env node
// Bundles the landing page's 3D island (scene/island.js) with the parts of three.js it
// uses into sites/huddle/js/island.bundle.js, minified. Run it after changing the scene:
//
//   npm install --no-save three@0.188.0 esbuild@0.24.0
//   node scripts/bundle-scene.mjs
//
// The bundle is committed, so the site needs no npm packages to build or serve.
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
await build({
  entryPoints: [path.join(ROOT, "scene", "island.js")],
  bundle: true,
  format: "esm",
  minify: true,
  target: "es2020",
  outfile: path.join(ROOT, "sites", "huddle", "js", "island.bundle.js"),
  banner: { js: "// Huddle's 3D Lantern Isle (scene/island.js), bundled with three.js r188.\n// three.js: Copyright 2010-2026 three.js authors, MIT License, https://threejs.org" },
  legalComments: "none",
});
console.log("Wrote sites/huddle/js/island.bundle.js");
