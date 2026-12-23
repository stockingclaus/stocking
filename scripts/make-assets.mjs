#!/usr/bin/env node
// Brand files, scene illustrations, favicon set and share image.
//   node scripts/make-assets.mjs --from <brand folder> --web <web folder>
//        converts the original artwork (never edited) into public/brand/*.webp and public/scene/**/*.webp, then does the rest.
//        brand folder: STOCKING_PNG.png (transparent), STOCKING.png (square tile), STOCKING_BANNER.jpg
//        web folder:   backgrounds/*.webp, icons/*.png, flight/santa-sleigh.webp
//   node scripts/make-assets.mjs
//        only rebuilds the favicon set and the share image from public/, and prints OG_V for src/config/assets.ts
import sharp from "sharp";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const p = (x) => fileURLToPath(new URL(`../${x}`, import.meta.url));
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : null;
};
mkdirSync(p("public/brand"), { recursive: true });
mkdirSync(p("public/scene/icons"), { recursive: true });

const from = arg("--from");
if (from) {
  await sharp(`${from}/STOCKING_PNG.png`).ensureAlpha().trim({ threshold: 1 }).resize(512, 512, { fit: "inside" }).webp({ quality: 90, alphaQuality: 100 }).toFile(p("public/brand/stocking-mark.webp"));
  await sharp(`${from}/STOCKING.png`).resize(1024, 1024).webp({ quality: 90 }).toFile(p("public/brand/stocking-logo.webp"));
  await sharp(`${from}/STOCKING_BANNER.jpg`).resize(1500, 500).webp({ quality: 88 }).toFile(p("public/brand/stocking-banner.webp"));
}
if (from) {
  // The white wordmark on transparency, lifted from the lettering area of the banner.
  const { data, info } = await sharp(`${from}/STOCKING_BANNER.jpg`).extract({ left: 380, top: 130, width: 665, height: 240 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4, 255);
  for (let i = 0; i < info.width * info.height; i++) out[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, (data[i * 3] - 40) / 190)) * 255);
  await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).trim({ threshold: 1 }).webp({ quality: 95, alphaQuality: 100 }).toFile(p("public/brand/stocking-wordmark.webp"));
}
const web = arg("--web");
if (web) {
  for (const [src, out] of [["01-entry", "entry"], ["01-entry-mobile", "entry-mobile"], ["02-valley", "valley"], ["02-valley-mobile", "valley-mobile"]]) copyFileSync(`${web}/backgrounds/${src}.webp`, p(`public/scene/${out}.webp`));
  for (const i of ["100", "500", "1000", "custom"]) await sharp(`${web}/icons/${i}.png`).webp({ quality: 92, alphaQuality: 100 }).toFile(p(`public/scene/icons/${i}.webp`));
  copyFileSync(`${web}/flight/santa-sleigh.webp`, p("public/scene/santa-sleigh.webp"));
}

// Tab and home-screen icons: the whole square logo at every size, never cropped.
const logo = readFileSync(p("public/brand/stocking-logo.webp"));
await sharp(logo).resize(192, 192).png().toFile(p("src/app/icon.png"));
await sharp(logo).resize(180, 180).png().toFile(p("src/app/apple-icon.png"));
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => sharp(logo).resize(s, s, { kernel: "lanczos3" }).ensureAlpha().png().toBuffer()));
const dir = Buffer.alloc(6 + 16 * sizes.length);
dir.writeUInt16LE(1, 2);
dir.writeUInt16LE(sizes.length, 4);
let offset = dir.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  dir.writeUInt8(s, o);
  dir.writeUInt8(s, o + 1);
  dir.writeUInt16LE(1, o + 4);
  dir.writeUInt16LE(32, o + 6);
  dir.writeUInt32LE(pngs[i].length, o + 8);
  dir.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([dir, ...pngs]));

// Share image 1200x630: the valley, the mark, the wordmark and the promise in plain words. No numbers.
const serif = `font-family="Times New Roman, Times, serif" text-anchor="middle" fill="#FFF5E4" font-size="46" letter-spacing="-1.2"`;
const text = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <text x="600" y="346" ${serif}>Keep what you spend.</text>
  <text x="600" y="394" ${serif}>Stock the rest.</text>
  <text x="600" y="436" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" text-anchor="middle" font-size="22" fill="#FFF5E4">One signed rule for USDG on Robinhood Chain</text>
</svg>`);
const mark = await sharp(p("public/brand/stocking-mark.webp")).resize({ height: 126 }).png().toBuffer({ resolveWithObject: true });
const word = await sharp(p("public/brand/stocking-wordmark.webp")).resize({ width: 400 }).png().toBuffer({ resolveWithObject: true });
const og = await sharp(p("public/scene/valley.webp"))
  .resize(1200, 630, { fit: "cover" })
  .composite([
    { input: mark.data, left: Math.round(600 - mark.info.width / 2), top: 26 },
    { input: word.data, left: Math.round(600 - word.info.width / 2), top: Math.round(226 - word.info.height / 2) },
    { input: text, left: 0, top: 0 },
  ])
  .jpeg({ quality: 88 })
  .toBuffer();
writeFileSync(p("src/app/opengraph-image.jpg"), og);
console.log(`assets written; OG_V = "${createHash("sha256").update(og).digest("hex").slice(0, 8)}"`);
