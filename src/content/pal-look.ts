// 朋友長大的樣子（T-206 養成設計 1-1、1-7）：三個階段的大小、寶寶的蛋殼、大朋友的配件。
// 全部疊在現有的貼紙上：外框、底色、花紋照舊由 lookOf 決定，這裡一個字都不碰。
import { EMOJI } from '../art/emoji.generated'
import type { Stage } from '../lib/pals'

/** 主角的大小：寶寶、小朋友、大朋友（大朋友＝原本的大小） */
export const STAGE_K: Record<Stage, number> = { 0: 0.62, 1: 0.8, 2: 1 }

/** 大朋友挑一個配件（Fluent Emoji 的圖示） */
export const ACCS = ['rescue-workers-helmet', 'top-hat', 'crown', 'ribbon', 'billed-cap', 'womans-hat'] as const
export type AccId = (typeof ACCS)[number]
export const isAcc = (x: unknown): x is AccId => typeof x === 'string' && (ACCS as readonly string[]).includes(x)

/** 給 scripts/build-emoji.ts：配件、夥伴和照顧的圖示 */
export const PAL_ICONS = [...ACCS, 'backpack', 'bubbles', 'soap', 'shower', 'bowl-with-spoon', 'bed', 'waving-hand', 'smiling-face-with-heart-eyes', 'squinting-face-with-tongue', 'face-savoring-food', 'fire', 'racing-car', 'soccer-ball', 'teddy-bear', 'yo-yo']

/** 長大的樣子：給 sticker-look.ts 的 stickerSvg。沒有給（或大朋友沒有配件）畫出來跟原本的貼紙一模一樣 */
export interface PalLook {
  stage: Stage
  acc?: string
}
export const palKey = (p?: PalLook) => (!p || (p.stage === 2 && !isAcc(p.acc)) ? '' : `:p${p.stage}${p.stage === 2 && isAcc(p.acc) ? p.acc : ''}`)

const f1 = (x: number) => Math.round(x * 10) / 10

/** 半個蛋殼（貼紙的 120×120 座標）：鋸齒邊、米白色、幾個淡斑點，畫在寶寶的下半身前面 */
export function eggShell(dy = 0): string {
  const x0 = 32
  const w = 56
  const teeth = 7
  const step = w / teeth
  let top = `M${x0} ${f1(70 + dy)}`
  for (let i = 0; i < teeth; i++) top += `L${f1(x0 + step * (i + 0.5))} ${f1(62 + dy + (i % 2) * 2)}L${f1(x0 + step * (i + 1))} ${f1(70 + dy)}`
  const d = `${top}C${x0 + w} ${f1(90 + dy)} ${x0 + w - 10} ${f1(101 + dy)} 60 ${f1(101 + dy)}C${x0 + 10} ${f1(101 + dy)} ${x0} ${f1(90 + dy)} ${x0} ${f1(70 + dy)}Z`
  const dots = [
    [44, 80, 3.4],
    [58, 91, 2.6],
    [70, 78, 3],
    [78, 88, 2.2],
  ]
  return (
    `<g class="pal-shell"><path d="${d}" transform="translate(0 1.6)" fill="rgba(46,42,37,.14)"/><path d="${d}" fill="#FBF3E2" stroke="#D9C8A6" stroke-width="1.8" stroke-linejoin="round"/>` +
    dots.map(([x, y, r]) => `<circle cx="${x}" cy="${f1(y + dy)}" r="${r}" fill="#EAD9B8"/>`).join('') +
    `</g>`
  )
}

/** 配件的 32×32 座標：哪一點坐在頭上（底邊中間）、多寬、從哪裡以下不畫（消防頭盔的帽帶會蓋到臉） */
const FIT: Record<AccId, { x: number; y: number; w: number; cut?: number }> = {
  'rescue-workers-helmet': { x: 16, y: 18.6, w: 25, cut: 20 },
  'top-hat': { x: 16, y: 27, w: 28 },
  crown: { x: 16, y: 27.5, w: 23 },
  ribbon: { x: 16, y: 19, w: 28, cut: 21 },
  'billed-cap': { x: 18, y: 20.5, w: 26 },
  'womans-hat': { x: 16, y: 24, w: 30 },
}

/**
 * 恐龍類的頭頂（emoji 的 32×32 座標：中間 x、頭頂 y、頭多寬、帽子歪幾度）。
 * 2026-12-22 把 9 隻都畫在格線上量過。其他主角（車子、水果…）沒有「頭」，配件放在右上角的小徽章。
 */
export const HEADS: Record<string, [x: number, y: number, w: number, rot: number]> = {
  't-rex': [8.6, 5, 12, 0],
  sauropod: [5.8, 2.9, 7.5, 0],
  dragon: [11.5, 6.6, 9, 0],
  'dragon-face': [15.5, 9.4, 14, 0],
  mammoth: [13, 5.4, 11, -12],
  crocodile: [14.4, 24.6, 8, 0],
  lizard: [11.5, 3, 7.5, 0],
  turtle: [4.2, 20.4, 6.5, -6],
  snake: [23.5, 2.8, 11, 0],
}

function accBody(acc: AccId, id: string): string {
  const cut = FIT[acc].cut
  return cut ? `<clipPath id="${id}h"><rect width="32" height="${cut}"/></clipPath><g clip-path="url(#${id}h)">${EMOJI[acc].b}</g>` : EMOJI[acc].b
}

/** 戴在頭上：畫在主角那一層裡（跟著主角轉、翻、動） */
export function hatOn(art: string, acc: AccId, id: string): string {
  const h = HEADS[art]
  if (!h) return ''
  const [x, y, w, rot] = h
  const F = FIT[acc]
  const k = (w * 1.12) / F.w
  return `<g class="pal-hat" transform="translate(${x} ${y}) rotate(${rot}) scale(${f1(k * 10) / 10}) translate(${-F.x} ${-F.y})">${accBody(acc, id)}</g>`
}

/** 右上角的小徽章（貼紙的 120×120 座標） */
export function accBadge(acc: AccId, id: string): string {
  return `<g class="pal-badge"><circle cx="97" cy="24" r="17.5" fill="#FFFDF8" stroke="rgba(46,42,37,.16)" stroke-width="1.4"/><g transform="translate(97 24) scale(.82) translate(-16 ${FIT[acc].cut ? -11.5 : -16})">${accBody(acc, id)}</g></g>`
}
