import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, "..");
const distDir = path.join(pkgRoot, "dist");
const iconsDir = path.join(distDir, "icons");

// Pure-Node PNG generator so manifest icons exist at exact pixel sizes with zero native deps.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

function createMusicIconPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter: None

    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      // Rounded square mask
      const cx = Math.max(radius, Math.min(size - radius, x + 0.5));
      const cy = Math.max(radius, Math.min(size - radius, y + 0.5));
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);

      if (dist > radius) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Coral-red to pink Apple-Music-inspired gradient background
      const r = Math.round(250 - ny * 18);
      const g = Math.round(35 + nx * 38);
      const b = Math.round(68 + ny * 52);

      // Simple minimalist white musical note silhouette
      const inLeftHead = Math.hypot((nx - 0.35) / 0.11, (ny - 0.72) / 0.085) <= 1;
      const inRightHead = Math.hypot((nx - 0.65) / 0.11, (ny - 0.65) / 0.085) <= 1;
      const inLeftStem = nx >= 0.41 && nx <= 0.47 && ny >= 0.28 && ny <= 0.72;
      const inRightStem = nx >= 0.71 && nx <= 0.77 && ny >= 0.22 && ny <= 0.65;
      const beamTop = 0.28 - (nx - 0.41) * 0.18;
      const inBeam = nx >= 0.41 && nx <= 0.77 && ny >= beamTop && ny <= beamTop + 0.11;

      if (inLeftHead || inRightHead || inLeftStem || inRightStem || inBeam) {
        raw[px] = 255;
        raw[px + 1] = 255;
        raw[px + 2] = 255;
        raw[px + 3] = 255;
      } else {
        raw[px] = r;
        raw[px + 1] = g;
        raw[px + 2] = b;
        raw[px + 3] = 255;
      }
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function run() {
  await mkdir(iconsDir, { recursive: true });

  await build({
    entryPoints: [
      path.join(pkgRoot, "src/background.ts"),
      path.join(pkgRoot, "src/popup.ts"),
    ],
    outdir: distDir,
    bundle: true,
    format: "esm",
    target: "chrome120",
    sourcemap: false,
  });

  await copyFile(path.join(pkgRoot, "manifest.json"), path.join(distDir, "manifest.json"));
  await copyFile(path.join(pkgRoot, "rules.json"), path.join(distDir, "rules.json"));
  await copyFile(path.join(pkgRoot, "src/popup.html"), path.join(distDir, "popup.html"));
  await copyFile(path.join(pkgRoot, "src/popup.css"), path.join(distDir, "popup.css"));

  for (const size of [16, 48, 128]) {
    await writeFile(path.join(iconsDir, `icon-${size}.png`), createMusicIconPng(size));
  }

  console.log(`Built Chrome extension to ${distDir}`);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
