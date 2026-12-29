// Draws every icon and splash screen from the logo in lib/brand/logo.ts.
// Run after changing the logo or the colors below, and commit the results:
//
//   npx tsx scripts/generate-icons.ts
//
// Phones keep these files for a long time. When they change, also raise
// CACHE_VERSION in public/sw.js and the ?v= number on the splash screens in
// app/layout.tsx.

import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { MARK, MARK_SMALL, type Mark } from '../lib/brand/logo';

const ROOT = path.resolve(__dirname, '..');
const LIGHT = { background: '#f6f6f7', ink: '#1e1c1f', accent: '#2e6b45' };
const DARK = { background: '#0d0d10', ink: '#f7f6f9', accent: '#86d3a0' };

// iPhone screens in portrait, in physical pixels. app/layout.tsx lists the same sizes.
const SCREENS = [
  [750, 1334], [1242, 2208], [1125, 2436], [828, 1792], [1242, 2688], [1170, 2532],
  [1284, 2778], [1179, 2556], [1290, 2796], [1206, 2622], [1320, 2868],
];

const paths = (mark: Mark, ink: string, accent: string) =>
  `<path fill="${accent}" d="${mark.ring}"/><path fill="${ink}" d="${mark.body}"/><path fill="${ink}" fill-rule="evenodd" d="${mark.head}"/>`;

/** The mark centered on a canvas. `share` is how much of the width it takes. */
function draw(
  mark: Mark,
  colors: { background?: string; ink: string; accent: string },
  { width, height = width, share, radius = 0 }: { width: number; height?: number; share: number; radius?: number }
) {
  const size = width * share;
  const background = colors.background
    ? `<rect width="${width}" height="${height}" rx="${radius}" fill="${colors.background}"/>`
    : '';
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${background}` +
      `<svg x="${(width - size) / 2}" y="${(height - size) / 2}" width="${size}" height="${size}" viewBox="${mark.viewBox}">` +
      `${paths(mark, colors.ink, colors.accent)}</svg></svg>`
  );
}

const png = (svg: Buffer) => sharp(svg).png({ compressionLevel: 9 }).toBuffer();

/** A .ico file is a short table followed by the PNG files it lists. */
function ico(images: { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size, at);
    header.writeUInt8(size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.data)]);
}

async function main() {
  const write = (file: string, data: Buffer | string) => {
    const target = path.join(ROOT, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
    console.log(file);
  };

  for (const size of [192, 512]) {
    write(`public/icons/icon-${size}x${size}.png`, await png(draw(MARK, LIGHT, { width: size, share: 0.68, radius: size * 0.22 })));
    // Android crops maskable icons to its own shape and only promises to keep the middle.
    write(`public/icons/icon-maskable-${size}x${size}.png`, await png(draw(MARK, LIGHT, { width: size, share: 0.54 })));
  }
  // Android draws the notification badge from its outline alone, so it needs a clear background.
  write('public/icons/badge-96x96.png', await png(draw(MARK_SMALL, { ink: '#fff', accent: '#fff' }, { width: 96, share: 0.9 })));
  // iPhones round the corners themselves.
  write('app/apple-icon.png', await png(draw(MARK, LIGHT, { width: 180, share: 0.66 })));

  // Browser tabs: a drawing that follows light and dark, and a tile for browsers without SVG icons.
  write(
    'app/icon.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_SMALL.viewBox}"><style>.i{fill:${LIGHT.ink}}.a{fill:${LIGHT.accent}}@media(prefers-color-scheme:dark){.i{fill:${DARK.ink}}.a{fill:${DARK.accent}}}</style>` +
      `<path class="a" d="${MARK_SMALL.ring}"/><path class="i" d="${MARK_SMALL.body}"/><path class="i" fill-rule="evenodd" d="${MARK_SMALL.head}"/></svg>\n`
  );
  const tiles = [16, 32, 48].map(async (size) => ({
    size,
    data: await png(draw(MARK_SMALL, LIGHT, { width: size, share: 0.84, radius: size * 0.2 })),
  }));
  write('app/favicon.ico', ico(await Promise.all(tiles)));

  await Promise.all(
    SCREENS.flatMap(([width, height]) =>
      ([['light', LIGHT], ['dark', DARK]] as const).map(async ([name, colors]) =>
        write(`public/splash/splash-${name}-${width}x${height}.png`, await png(draw(MARK, colors, { width, height, share: 0.3 })))
      )
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
