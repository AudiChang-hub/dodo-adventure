// 會動的特別貼紙（T-191，T-181 設計稿 5-3 S2）：敲蛋時偶爾（約 1/8 的蛋）有一張，收下時存檔多記 fx: 1。
// 這裡只決定「怎麼動」：照主角的類型（sticker-art.ts 的 cat），畫在 stickerSvg 的主角那一層，動畫在 ui/sticker-fx.css。
//
// - 外觀（外框、底色、花紋、主角擺法）照舊只由 (主角, 種子) 決定，lookOf 完全不碰；沒有 fx 的貼紙畫出來跟以前一模一樣。
// - 只動 transform 和 opacity，動的東西都在貼紙的格子裡：大小、位置、可以點的範圍都不變。
// - 減少動態（prefers-reduced-motion）時全部不動，煙不出現（sticker-fx.css）。
// - 不說、不集：畫面上沒有任何標示說哪一張特別、有幾張。
import { EMOJI } from '../art/emoji.generated'
import { artOf, type ArtCat } from './sticker-art'

export type FxKind = 'blink' | 'stomp' | 'smoke' | 'float' | 'hop' | 'swim' | 'twinkle' | 'flutter' | 'wiggle'

/**
 * 恐龍眨眼：Fluent Emoji 的眼睛是一塊單獨的深色（#1c1c1c）圖形，蓋在身體上面。
 * 2026-12-16 量過 9 隻恐龍類的主角，每一隻都剛好一塊，而且都是眼睛（暴龍、恐龍、龍、龍頭、長毛象、鱷魚、蜥蜴、烏龜、蛇）。
 * 眨眼就是把那一塊上下壓扁（transform-box: fill-box，以它自己的中心），底下露出來的就是皮膚的顏色，不用另外畫眼皮。
 * 以後加的恐龍如果找不到剛好一塊，改成上下踩踩（stomp）。
 */
export const EYE_TAG = '<path fill="#1c1c1c"'
const eyeCount = (art: string) => (EMOJI[art]?.b.split(EYE_TAG).length ?? 1) - 1
export const hasEye = (art: string) => eyeCount(art) === 1

/**
 * 車子冒煙：煙從哪裡冒（emoji 的 32×32 座標）、往哪裡飄。
 * 2026-12-16 看過 16 個交通工具的圖：路上的車都朝左，煙從右後方的保險桿冒；火車、拖拉機從煙囪往上；火箭從尾巴的火往後。
 * 不會冒煙的（飛機、直升機、船、腳踏車）改成輕輕飄（float）。
 * 煙畫在主角那一層裡，跟著主角一起旋轉、左右翻轉，翻過來的車子煙也在車尾。
 */
export type SmokeDir = 'back' | 'up' | 'down'
export const SMOKE: Record<string, [x: number, y: number, dir: SmokeDir]> = {
  'fire-engine': [30, 24, 'back'],
  'police-car': [30, 24, 'back'],
  ambulance: [30, 23, 'back'],
  bus: [30, 23, 'back'],
  'racing-car': [30, 26, 'back'],
  taxi: [30, 24, 'back'],
  'delivery-truck': [30, 24, 'back'],
  'articulated-lorry': [30, 24, 'back'],
  motorcycle: [29, 25, 'back'],
  tractor: [9, 13, 'up'],
  locomotive: [11, 3, 'up'],
  rocket: [5, 27, 'down'],
}

const BY_CAT: Record<ArtCat, FxKind> = {
  dino: 'blink',
  car: 'smoke',
  animal: 'hop',
  sea: 'swim',
  sky: 'twinkle',
  bug: 'flutter',
  fruit: 'wiggle',
  treat: 'wiggle',
  toy: 'wiggle',
}

/** 這個主角的特別貼紙怎麼動 */
export function fxKindOf(art: string): FxKind {
  const cat = artOf(art)?.cat
  if (!cat) return 'wiggle'
  const k = BY_CAT[cat]
  if (k === 'blink') return hasEye(art) ? 'blink' : 'stomp'
  if (k === 'smoke') return SMOKE[art] ? 'smoke' : 'float'
  return k
}

/** 一輪多久（動一下、停下來；ui/sticker-fx.css 的 --fx-dur 要一樣） */
export const FX_CYCLE_MS = 3600

/** 每一張從不同的地方開始，好幾張一起動的時候不會整齊劃一 */
export const fxDelay = (seed: number) => -(seed % FX_CYCLE_MS)

/** 煙：3 朵小煙一朵接一朵，畫在主角座標裡 */
export function smokePuffs(art: string): string {
  const s = SMOKE[art]
  if (!s) return ''
  const [x, y, dir] = s
  return [0, 1, 2]
    .map((i) => `<circle class="fx-puff fx-puff-${dir}" style="--i:${i}" cx="${x}" cy="${y - i * 0.4}" r="${1.3 + i * 0.25}" fill="#C9C3B8" stroke="#FFFDF8" stroke-width=".5"/>`)
    .join('')
}

/** 主角的圖：眨眼的把眼睛那一塊加上 class，冒煙的多 3 朵煙 */
export function fxBody(art: string, kind: FxKind): string {
  const b = EMOJI[art].b
  if (kind === 'blink') return b.replace(EYE_TAG, `<path class="fx-eye" fill="#1c1c1c"`)
  if (kind === 'smoke') return b + smokePuffs(art)
  return b
}
