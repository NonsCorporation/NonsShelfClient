// Generates the PWA / home-screen icons from public/shelf.svg (the Shelf mark — the same icon as the favicon):
//   public/icons/icon-192.png, icon-512.png   — "any" icons (transparent corners)
//   public/icons/maskable-512.png             — full-bleed, logo inside the 80% safe zone
//   public/icons/apple-touch-icon.png         — 180×180, opaque (iOS fills transparency with black)
// Run: node scripts/generate-pwa-icons.mjs
import sharp from 'sharp'
import { mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'public/shelf.svg')
const out = join(root, 'public/icons')
mkdirSync(out, { recursive: true })

// Rasterise the SVG at the target size (high density so edges stay crisp).
const render = (size) => sharp(src, { density: 384 }).resize(size, size).png().toBuffer()

const BLACK = { r: 0, g: 0, b: 0, alpha: 1 }

// A solid square with the logo centred at `ratio` of its side.
async function padded(size, ratio, file) {
  const inner = Math.round(size * ratio)
  const logo = await render(inner)
  await sharp({ create: { width: size, height: size, channels: 4, background: BLACK } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(join(out, file))
}

await sharp(await render(192)).toFile(join(out, 'icon-192.png'))
await sharp(await render(512)).toFile(join(out, 'icon-512.png'))
await padded(512, 0.8, 'maskable-512.png')
await padded(180, 0.9, 'apple-touch-icon.png')
console.log('PWA icons written to public/icons')
