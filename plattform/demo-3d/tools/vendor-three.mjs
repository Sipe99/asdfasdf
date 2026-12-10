// Baut vendor/three/three.bundle.min.js (three.js r187 + GLTFLoader, OrbitControls, RoomEnvironment, SkeletonUtils.clone).
// Aufruf in einem Ordner mit node_modules (three@0.187.0, esbuild@0.28.2):  node <pfad>/tools/vendor-three.mjs <node_modules-Ordner>
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url));
const nm = path.resolve(process.argv[2] || "node_modules");
const require = createRequire(path.join(nm, "x.js"));
const esbuild = require("esbuild");
await esbuild.build({
  entryPoints: [path.join(here, "three-entry.js")], bundle: true, minify: true, format: "esm", target: "es2020",
  outfile: path.join(here, "../vendor/three/three.bundle.min.js"), nodePaths: [nm], legalComments: "eof",
  banner: { js: "/* three.js r187 (MIT, https://threejs.org) mit GLTFLoader, OrbitControls, RoomEnvironment, SkeletonUtils – gebündelt für die 3D-Demo */" },
});
console.log("vendor/three/three.bundle.min.js gebaut");
