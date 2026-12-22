// 長大合照（T-206 第五節 #9）：長大的那一刻存一張到作品（家長區的作品集，跟畫畫、積木自由蓋同一個地方）。
import type { OwnedSticker } from '../../lib/achievements'
import { STAGE_ZH, type Pal } from '../../lib/pals'
import { stickerSvg } from '../../content/sticker-look'
import { saveDrawing, svgThumb } from '../../games/draw/save'

export async function saveGrowPhoto(s: OwnedSticker, p: Pal) {
  // 早期的圓形貼紙是 HTML 畫的，轉不成圖：不存照片
  if (s.def.art == null || s.def.seed == null) return
  const inner = stickerSvg(s.def.art, s.def.seed, false, false, { stage: p.shownStage, ...(p.acc ? { acc: p.acc } : {}) }).replace('width="100%" height="100%"', 'x="120" y="24" width="240" height="240"')
  const doc = new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320"><rect width="480" height="320" fill="#F7EFDD"/><rect x="14" y="14" width="452" height="292" rx="18" fill="none" stroke="#E6D3AC" stroke-width="6"/><ellipse cx="240" cy="276" rx="96" ry="12" fill="rgba(46,42,37,.08)"/>${inner}</svg>`,
    'image/svg+xml',
  )
  const thumb = await svgThumb(doc.documentElement as unknown as SVGSVGElement)
  await saveDrawing('friend-grow', `${s.def.zh}長大了（${STAGE_ZH[p.shownStage]}）`, thumb, [])
}
