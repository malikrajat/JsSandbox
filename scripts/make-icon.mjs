import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import pngToIco from 'png-to-ico'

const svg = `<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="86" y1="24" x2="430" y2="492" gradientUnits="userSpaceOnUse">
      <stop stop-color="#57b6ff" />
      <stop offset="0.48" stop-color="#1e90ff" />
      <stop offset="1" stop-color="#0755c4" />
    </linearGradient>
    <linearGradient id="window" x1="256" y1="118" x2="256" y2="394" gradientUnits="userSpaceOnUse">
      <stop stop-color="#0d2138" />
      <stop offset="1" stop-color="#06101f" />
    </linearGradient>
    <linearGradient id="gloss" x1="256" y1="18" x2="256" y2="270" gradientUnits="userSpaceOnUse">
      <stop stop-color="#ffffff" stop-opacity="0.28" />
      <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
    </linearGradient>
    <linearGradient id="js" x1="188" y1="214" x2="332" y2="356" gradientUnits="userSpaceOnUse">
      <stop stop-color="#fff36b" />
      <stop offset="1" stop-color="#f7df1e" />
    </linearGradient>
    <filter id="shadow" x="-25%" y="-25%" width="150%" height="150%">
      <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#003b8f" flood-opacity="0.38" />
    </filter>
    <filter id="soft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="16" />
    </filter>
  </defs>

  <g filter="url(#shadow)">
    <rect x="20" y="20" width="472" height="472" rx="116" fill="url(#bg)" />
    <rect x="20" y="20" width="472" height="236" rx="116" fill="url(#gloss)" />
    <rect x="21.5" y="21.5" width="469" height="469" rx="114.5" fill="none" stroke="#ffffff" stroke-opacity="0.24" stroke-width="3" />
  </g>

  <g>
    <rect x="98" y="118" width="316" height="276" rx="46" fill="#021027" opacity="0.28" transform="translate(0 12)" />
    <rect x="98" y="118" width="316" height="276" rx="46" fill="url(#window)" stroke="#ffffff" stroke-opacity="0.22" stroke-width="4" />
    <path d="M98 180H414" stroke="#ffffff" stroke-opacity="0.14" stroke-width="3" />
    <circle cx="132" cy="149" r="8" fill="#57b6ff" />
    <circle cx="158" cy="149" r="8" fill="#ffffff" fill-opacity="0.55" />
    <circle cx="184" cy="149" r="8" fill="#f7df1e" />
    <path d="M374 139.5 392 149l-18 9.5v-19Z" fill="#57b6ff" />
  </g>

  <circle cx="256" cy="292" r="104" fill="#1e90ff" fill-opacity="0.2" filter="url(#soft)" />
  <text x="256" y="344" text-anchor="middle" font-family="'Arial Black','Segoe UI Black',Arial,sans-serif" font-size="168" font-weight="900" letter-spacing="-8" fill="url(#js)">JS</text>
</svg>`

await mkdir('build', { recursive: true })
await writeFile(join('build', 'icon.svg'), svg, 'utf8')
await sharp(Buffer.from(svg)).resize(512, 512).png().toFile(join('build', 'icon.png'))

const sizes = [16, 24, 32, 48, 64, 128, 256]
const pngs = []
for (const size of sizes) {
  const path = join('build', `icon-${size}.png`)
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(path)
  pngs.push(path)
}
await writeFile(join('build', 'icon.ico'), await pngToIco(pngs))

console.log('Wrote build/icon.png, build/icon.svg and build/icon.ico')
