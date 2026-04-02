#!/usr/bin/env node

import axios from "axios";
import sharp from "sharp";
import { existsSync, mkdirSync } from "fs";

const args = process.argv.slice(2);

function getArg(flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index !== -1) {
    return args[index + 1];
  }
}

function hasFlag(flag: string) {
  return args.includes(flag);
}

function fail(message: string): never {
  console.log(`❌ ${message}`);
  console.log(`Run with --help to see usage.`);
  process.exit(1);
}

if (hasFlag("-h") || hasFlag("--help")) {
  console.log(`
🦭 seal-fetch — generate emotionally supportive seals

Usage:
  seal-fetch [count] [options]

Options:
  -h, --help               Show this help
  --output <folder>        Output directory (default: seals)
  --size <WxH>             Target size (default: 1280x720)
  --size-type <type>       loose | hard (default: loose)
  --format <type>          jpeg | png (default: jpeg)

Examples:
  seal-fetch 10
  seal-fetch 20 --output my_seals
  seal-fetch 5 --size 1920x1080 --size-type hard
  seal-fetch 10 --format png
`);
  process.exit(0);
}

const countRaw = args[0];
const count = countRaw ? Number(countRaw) : 5;

if (countRaw && (isNaN(count) || count <= 0)) {
  fail(`Invalid count "${countRaw}". Must be a positive number.`);
}

const outputDir = getArg("--output") ?? "seals";

const sizeArg = getArg("--size") ?? "1280x720";
if (!/^\d+x\d+$/.test(sizeArg)) {
  fail(`Invalid --size "${sizeArg}". Use format WIDTHxHEIGHT (e.g. 1280x720).`);
}

const [targetWidth, targetHeight] = sizeArg.split("x").map(Number) as [number, number];

if (
    targetHeight === null ||
    targetWidth === null
) {
    fail(`Invalid --size "${sizeArg}". Width and height must be positive numbers.`)
}

if (
  isNaN(targetWidth) ||
  isNaN(targetHeight) ||
  targetWidth <= 0 ||
  targetHeight <= 0
) {
  fail(`Invalid --size "${sizeArg}". Width and height must be positive numbers.`);
}

if (targetWidth < 16 || targetHeight < 16) {
  fail(`--size is too small. Minimum is 16x16.`);
}

if (targetWidth > 8000 || targetHeight > 8000) {
  fail(`--size is too large. Max supported is 8000x8000.`);
}

const sizeTypeRaw = getArg("--size-type") ?? "loose";
if (!["loose", "hard"].includes(sizeTypeRaw)) {
  fail(`Invalid --size-type "${sizeTypeRaw}". Use "loose" or "hard".`);
}
const sizeType = sizeTypeRaw as "loose" | "hard";

const formatRaw = getArg("--format") ?? "jpeg";
if (!["jpeg", "png"].includes(formatRaw)) {
  fail(`Invalid --format "${formatRaw}". Use "jpeg" or "png".`);
}
const format = formatRaw as "jpeg" | "png";

if (!existsSync(outputDir)) {
  mkdirSync(outputDir);
}

const targetRatio = targetWidth / targetHeight;

if (targetRatio < 0.2 || targetRatio > 5) {
  fail(`--size aspect ratio is unrealistic.`);
}

async function fetchSealUrls(n: number): Promise<string[]> {
  const response = await axios.get("https://problematic.webm.club/api/seal-media?amount=25");
  const images = response.data.images;
  const urls: string[] = [];
  for (let i = 0; i < Math.min(images.length, n); i++) {
    urls.push(images[i].large);
  }
  while (urls.length < n) {
    const response = await axios.get("https://problematic.webm.club/api/seal-media?amount=25");
    const images = response.data.images;
    for (const img of images) {
      urls.push(img.large);
      if (urls.length >= n) break;
    }
  }
  return urls.slice(0, n);
}

async function processImage(url: string, index: number) {
  try {
    const res = await axios.get(url, { 
      responseType: "arraybuffer",
      timeout: 10000,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' }
    });
    let image = sharp(res.data);

    if (sizeType === "hard") {
      image = image.resize(targetWidth, targetHeight, {
        fit: "cover"
      });
    } else {
      const metadata = await image.metadata();
      const width = metadata.width!;
      const height = metadata.height!;
      const currentRatio = width / height;

      if (Math.abs(currentRatio - targetRatio) > 0.05) {
        if (currentRatio > targetRatio) {
          const newWidth = Math.floor(height * targetRatio);
          const offset = Math.floor((width - newWidth) / 2);
          image = image.extract({
            left: offset,
            top: 0,
            width: newWidth,
            height
          });
        } else {
          const newHeight = Math.floor(width / targetRatio);
          const offset = Math.floor((height - newHeight) / 2);
          image = image.extract({
            left: 0,
            top: offset,
            width,
            height: newHeight
          });
        }
      }

      image = image.resize(targetWidth, targetHeight);
    }

    const ext = format === "png" ? "png" : "jpg";
    const path = `${outputDir}/seal_${index + 1}.${ext}`;

    if (format === "png") {
      await image.png().toFile(path);
    } else {
      await image.jpeg().toFile(path);
    }

    console.log(`✔ Saved seal_${index}.${ext}`);
  } catch {
    console.log(`✖ Failed seal_${index}`);
  }
}

async function runWithLimit(tasks: (() => Promise<void>)[], limit: number) {
  const executing: Promise<void>[] = [];

  for (const task of tasks) {
    const p = task().then(() => {
      executing.splice(executing.indexOf(p), 1);
    });

    executing.push(p);

    if (executing.length >= limit) {
      await Promise.race(executing);
    }
  }

  await Promise.all(executing);
}

async function main() {
  console.log(`🦭 Fetching ${count} certified silly seals...`);
  console.log(`⚙️  ${targetWidth}x${targetHeight} | ${sizeType} | ${format}`);

  const urls = await fetchSealUrls(count);
  const tasks = urls.map((url, i) => () => processImage(url, i));

  await runWithLimit(tasks, 5);

  console.log(`🎉 Done. Generated ${count} emotionally supportive seals.`);
  console.log(`📷 Photos provided by Pexels: https://www.pexels.com`);
}

main();