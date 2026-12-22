import { fnv1a } from '../lib/hash'

/**
 * 朋友（貼紙）格子（T-132，T-203 起在首頁）的排法、點貼紙的反應：純函式，單元測試在 scripts/test-sticker-book.ts。
 * T-141、T-143 的亮光、星星盒（nextToShow、trayOf）T-187 拿掉，T-201 跟著貼紙格子一起放回來（家長 2026-12-22：他喜歡舊版）。
 */

/**
 * 新拿到的（T-201）：拿到的時間比「上一次打開貼紙本時看到的最新那一張」晚的。
 * seen 是 null（第一次打開、記錄讀不到）：全部當成看過，一張都不亮。
 */
export function freshSince<T extends { key: string; ts: number }>(list: readonly T[], seen: number | null): Set<string> {
  if (seen == null || !Number.isFinite(seen)) return new Set()
  return new Set(list.filter((s) => s.ts > seen).map((s) => s.key))
}

/** 最新的在最前面：照拿到的時間由新到舊；同一個時間的（舊資料補發的）照原本的先後倒過來 */
export function newestFirst<T extends { ts: number }>(list: readonly T[]): T[] {
  return list
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.ts - a.s.ts || b.i - a.i)
    .map((x) => x.s)
}

/** 每張貼紙固定歪一點點（依它自己的 key，每次打開都一樣），像手貼的：-5° ～ 5° */
export function tiltOf(key: string): number {
  const h = parseInt(fnv1a(key), 36)
  return ((h % 11) - 5) * 1
}

// ── 點貼紙的反應（T-139：AI 小男生盲測，點 8～9 張就說「一直點都一樣」「好多都在講話，我聽不懂」）──
// 不同種類的貼紙各有自己的小動作；同一張再點，換一個反應（三下一輪）：
//   第 1 下：自己那一類的動作＋念名字（有中文音檔的詞念單字三明治）
//   第 2 下：轉一圈＋那一類的狀聲詞（Vroom, vroom!，content/lines-stickers.ts 的 ACT_LINE）
//   第 3 下：不說話，只有亮晶晶和叮叮聲（少一點講話）

/** 貼紙的種類（content/sticker-art.ts 的 ArtCat；這裡不 import，保持純函式） */
export type Cat = 'dino' | 'car' | 'animal' | 'sea' | 'bug' | 'fruit' | 'treat' | 'sky' | 'toy'
export type Move = 'stomp' | 'drive' | 'hop' | 'swim' | 'flutter' | 'squish' | 'float' | 'wobble' | 'bounce' | 'twirl' | 'sparkle' | 'nod' | 'wave' | 'dance'

/** 每一類自己的動作：恐龍踩踩、車子往前開、動物跳跳、海裡游游、蟲蟲拍翅膀、吃的東西軟 Q、天上的飄起來、玩具搖搖 */
export const CAT_MOVE: Record<Cat, Move> = {
  dino: 'stomp',
  car: 'drive',
  animal: 'hop',
  sea: 'swim',
  bug: 'flutter',
  fruit: 'squish',
  treat: 'squish',
  sky: 'float',
  toy: 'wobble',
}

export interface Reaction {
  move: Move
  /** name：念名字；act：那一類的狀聲詞；none：不說話；長大的反應（T-206）：squeak 寶寶叫、call 招牌叫聲、hi 打招呼、color 喜歡的顏色 */
  voice: 'name' | 'act' | 'none' | 'squeak' | 'call' | 'hi' | 'color'
}

/** 同一張貼紙點第 n 下（從 0 起）的反應。cat 是 undefined：v1 的舊貼紙（沒有種類），動作用通用的、第 2 下不說話 */
export function reactionOf(cat: Cat | undefined, n: number): Reaction {
  const r = ((n % 3) + 3) % 3
  if (r === 0) return { move: cat ? CAT_MOVE[cat] : 'bounce', voice: 'name' }
  if (r === 1) return { move: 'twirl', voice: cat ? 'act' : 'none' }
  return { move: 'sparkle', voice: 'none' }
}

/**
 * 長大以後反應越來越多（T-206 養成設計第五節 #4）：寶寶 2 種、小朋友 4 種、大朋友 6 種，一輪一輪換。
 * 小朋友、大朋友的前三下就是原本的 reactionOf，後面接：招牌叫聲；大朋友再加打招呼、跳舞（說喜歡的顏色）。
 */
export function palReactionOf(cat: Cat | undefined, n: number, stage: 0 | 1 | 2): Reaction {
  const of = [2, 4, 6][stage]
  const r = ((n % of) + of) % of
  if (stage === 0) return r === 0 ? { move: 'wobble', voice: 'name' } : { move: 'nod', voice: 'squeak' }
  if (r < 3) return reactionOf(cat, r)
  if (r === 3) return { move: 'nod', voice: cat ? 'call' : 'none' }
  return r === 4 ? { move: 'wave', voice: 'hi' } : { move: 'dance', voice: 'color' }
}

// ── 點下去有累積（T-141：AI 小男生盲測 c9bb003，第一張發光他點了別張；後來「點了好多次都一樣」就走了）──
// 這一趟點過的貼紙記在畫面上（不寫資料）；亮光、示範的手指跟著「下一張還沒點過的」走。
// T-143（盲測 9231aa6：點了 10 下說「一直點都不知道要幹嘛」）：每點一張新的，星星盒亮一格，滿了慶祝、清空再來一輪。

/** 星星盒一輪幾格 */
export const TRAY = 5

/**
 * 星星盒現在的樣子：seen 是這一趟點過幾張、total 是貼紙本有幾張、cleared 是上一次清空時點過幾張（還沒清空過是 -1）。
 * 一輪 TRAY 格；最後一輪剩幾張就幾格（點完全部剛好滿）。滿了先留著慶祝，清空（cleared = seen）後換下一輪空的。
 */
export function trayOf(seen: number, total: number, cleared = -1): { round: number; size: number; filled: number; full: boolean } {
  if (total <= 0) return { round: 0, size: 0, filled: 0, full: false }
  let round = seen > 0 ? Math.floor((seen - 1) / TRAY) : 0
  let filled = seen - round * TRAY
  if (filled === Math.min(TRAY, total - round * TRAY) && seen === cleared && seen < total) {
    round++
    filled = 0
  }
  const size = Math.min(TRAY, total - round * TRAY)
  return { round, size, filled, full: seen > 0 && filled === size }
}

/** 下一張要亮的貼紙：照畫面上的順序（最新的在前），第一張還沒點過的；都點過了是 null */
export function nextToShow<T extends { key: string }>(list: readonly T[], seen: ReadonlySet<string>): string | null {
  return list.find((s) => !seen.has(s.key))?.key ?? null
}
