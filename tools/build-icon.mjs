// Run from the repository root with node tools/build-icon.mjs.
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'

const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge' } : {})
try {
  const page = await browser.newPage()
  const frames = []
  for (const size of [...sizes, 512]) {
    const source = size <= 24 ? 'tools/asa-small.svg' : 'frontend/public/asa-manager.svg'
    const svg = readFileSync(source, 'utf8').replace('<svg ', '<svg width="' + size + '" height="' + size + '" ')
    await page.setViewportSize({ width: size, height: size })
    await page.setContent('<style>body{margin:0}svg{display:block}</style>' + svg)
    const png = await page.screenshot({ omitBackground: true })
    if (png[25] !== 6) throw Error('Expected RGBA PNG')
    if (size === 24) writeFileSync('src-tauri/icons/tray.png', png)
    if (size === 512) {
      writeFileSync('src-tauri/icons/icon.png', png)
      writeFileSync('docs/icon.png', png)
    } else frames.push(png)
  }
  // ICONDIR and one ICONDIRENTRY per transparent PNG. Zero denotes 256px.
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  frames.forEach((png, i) => {
    const pos = 6 + 16 * i
    header[pos] = header[pos + 1] = sizes[i] % 256
    header.writeUInt16LE(1, pos + 4)
    header.writeUInt16LE(32, pos + 6)
    header.writeUInt32LE(png.length, pos + 8)
    header.writeUInt32LE(offset, pos + 12)
    offset += png.length
  })
  writeFileSync('src-tauri/icons/icon.ico', Buffer.concat([header, ...frames]))
} finally {
  await browser.close()
}
