// Render stills kunci PiramidaShort (§8) di GitHub Actions — SATU bundle, renderStill per frame.
// Dipakai mode "stills" di .github/workflows/render-piramida-giza.yml. Frame kunci §8:
//   100  S1b low-angle wide (regu + piramida)      400  S3b ECU tulis (Herodotus + quill + gulungan)
//   720  S5a bakery wide (toko + ROTI + api oven)  800  S5b bakery medium (pengulen + adonan)
//   1180 S7a bone wide (meja tulang + gerbang)     1350 S8a meal wide (meja makan + piramida)
// Usage: node scripts/piramida-giza-stills-actions.mjs [outDir] [frame,frame,...]
//   default outDir = out/demo/stills-s8, default frames = 100,400,720,800,1180,1350.
// CHROME_EXECUTABLE env harus menunjuk chrome-headless-shell (workflow sudah melokasinya).
import fs from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";

const remTmp = process.env.REMOTION_TMP || "/tmp/remotion-tmp";
fs.mkdirSync(remTmp, { recursive: true });
process.env.TEMP = process.env.TMP = process.env.REMOTION_TMP = remTmp;

const outDir = path.resolve(process.argv[2] || "out/demo/stills-s8");
const frames = (process.argv[3] || "100,400,720,800,1180,1350").split(",").map(Number);
fs.mkdirSync(outDir, { recursive: true });

const browserExecutable = (() => {
  if (process.env.CHROME_EXECUTABLE) return process.env.CHROME_EXECUTABLE;
  const cands = [
    ...fs.globSync("node_modules/.remotion/chrome-headless-shell/**/chrome-headless-shell"),
    ...fs.globSync(`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell`),
    ...fs.globSync(`${process.env.HOME}/.cache/ms-playwright/chromium-*/chrome-linux64/chrome`),
  ];
  const hit = cands.find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } });
  if (hit) { console.log(`chrome-headless-shell (glob): ${hit}`); return hit; }
  console.error("chrome-headless-shell TIDAK ditemukan: jalankan `npx remotion browser ensure` atau set CHROME_EXECUTABLE");
  process.exit(1);
})();
const chromiumOptions = { gl: "swangle", flags: { "enable-unsafe-swiftshader": true } };

console.log(`Bundling...`);
const serveUrl = await bundle({
  entryPoint: path.resolve("src/index.ts"),
  publicDir: path.resolve("public"),
});
console.log(`Selecting composition PiramidaShort...`);
const composition = await selectComposition({
  serveUrl, id: "PiramidaShort", browserExecutable, chromiumOptions, inputProps: {},
});
console.log(`Composition: ${composition.width}x${composition.height}, ${composition.durationInFrames} frames, ${composition.fps} fps`);

const t0 = Date.now();
for (const f of frames) {
  const out = path.join(outDir, `frame-${String(f).padStart(4, "0")}.jpg`);
  const s = Date.now();
  await renderStill({
    composition, serveUrl, frame: f, output: out,
    imageFormat: "jpeg", jpegQuality: 85,
    browserExecutable, chromiumOptions, inputProps: {},
    timeoutInMilliseconds: 600000,
  });
  console.log(`frame ${f} -> ${out} (${((Date.now() - s) / 1000).toFixed(1)}s)`);
}
console.log(`Stills done in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${outDir}`);
