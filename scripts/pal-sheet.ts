// 朋友三個階段的樣張（T-206）：每個主角一排，看縮小、蛋殼、配件有沒有畫歪。
// 執行：npx tsx scripts/pal-sheet.ts 輸出.png [主角 id,…]
import sharp from 'sharp'
import { STICKER_ART } from '../src/content/sticker-art'
import { stickerSvg } from '../src/content/sticker-look'
import { ACCS, HEADS } from '../src/content/pal-look'

const [out, only] = process.argv.slice(2)
const arts = only ? only.split(',') : [...Object.keys(HEADS), 'fire-engine', 'automobile', 'cat-face', 'penguin', 'fish', 'red-apple', 'rainbow', 'balloon']
for (const a of arts) if (!STICKER_ART.some((x) => x.id === a)) throw new Error(`沒有這個主角：${a}`)
const C = 128
const cols = [{ stage: 0 as const }, { stage: 1 as const }, { stage: 2 as const }, ...ACCS.map((acc) => ({ stage: 2 as const, acc }))]
const half = Math.ceil(arts.length / 2)
const parts = arts.flatMap((a, r) => cols.map((p, c) => ({ svg: stickerSvg(a, 1234567 + r * 7919, false, false, p), x: (c + (r >= half ? cols.length : 0)) * C + 4, y: (r % half) * C + 4 })))
const body = parts.map((p) => `<g transform="translate(${p.x} ${p.y})">${p.svg.replace('width="100%" height="100%"', 'width="120" height="120"')}</g>`).join('')
const W = cols.length * C * 2
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${half * C}"><rect width="100%" height="100%" fill="#F4EEE3"/>${body}</svg>`)).png().toFile(out)
console.log(`${arts.length} 個主角 × ${cols.length}`)
