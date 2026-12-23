// 「拿給波波」那一段的三種玩法（T-127 B 案）：學習目標一樣（一對一對應、拿出 N 個），外觀和操作每天換一種。
// ① give：拿給波波（Give.tsx）；② train：小火車，一節車廂載一個（Train.tsx）；③ plant：種花，一個洞種一朵（Plant.tsx）。
// 哪一天用哪一種由 lib/variety.ts 挑（連續兩天不一樣）。三種都記成 skill `give:N`、選項欄位一樣，countReady 的熟練判斷才一致；
// game 各自不同（m-give、m-train、m-plant），家長區看得出是哪一種玩法。
import { db, type Attempt } from '../../lib/db'
import { pickVariety, type Picker } from '../../lib/variety'
import { range } from './plan'

// T-174 A2（設計稿第五節「做出來」）：再加 ④ stack：積木蓋 N 層（MakeCount.tsx）⑤ hop：賽跑棋走 N 步（MakeCount.tsx），五種輪流
export const GIVE_PLAYS = ['give', 'train', 'plant', 'stack', 'hop'] as const
export type GivePlay = (typeof GIVE_PLAYS)[number]
/** lib/variety.ts 裡這一段的名字 */
export const GIVE_VARIETY = 'math.give'

/** 作答紀錄的 game */
export const PLAY_GAME: Record<GivePlay, string> = { give: 'm-give', train: 'm-train', plant: 'm-plant', stack: 'm-stack', hop: 'm-hop' }

/** 今天的玩法（同一天再進來沿用；讀不到資料庫也會回傳一種） */
export const pickGivePlay = (date?: Date, pick: Picker = pickVariety) => pick<GivePlay>(GIVE_VARIETY, GIVE_PLAYS, date)

/**
 * 作答紀錄的選項欄位：跟拿給波波一樣，能交出去的數量 0～supply 個（supply 比要的多 2、最多 7）。
 * 小火車、種花畫面上不一定有 supply 個東西，但選項要記成一樣，熟練判斷（3 選 1 以上才算）才不會因為玩法不同而不同。
 */
export const giveOptions = (n: number) => range(0, Math.min(7, n + 2)).map(String)

// ── 要不要先示範（T-172）──────────────────────────────────
// 以前：數量看 isNew（只算自己答的）、玩法看「自己一次就做對 2 次」。可是示範的那一回合記成一起做（guided），
// 兩個都不會往前走，所以每次都示範、每次都記成一起做（死循環，2026-12-14 匯出資料：2～5 拿了 18 次全是 guided，6 永遠不開）。
// 現在：這個數量、這種玩法出現過（示範過、一起做過、自己做過都算）就不再示範，換他自己做；做不好照舊有提示和手幫忙（記成一起做）。

/** 判斷示範用到的作答欄位 */
export type GiveRecord = Pick<Attempt, 'skill' | 'game'>

/** 已經示範過、做過的數量和玩法（game） */
export interface GiveSeen {
  counts: Set<number>
  games: Set<string>
}

export function giveSeenFrom(atts: readonly GiveRecord[]): GiveSeen {
  const counts = new Set<number>()
  const games = new Set<string>()
  for (const a of atts) {
    const m = /^give:(\d+)$/.exec(a.skill)
    if (!m) continue
    counts.add(Number(m[1]))
    games.add(a.game)
  }
  return { counts, games }
}

/** 這一回合（玩法 play、拿 n 個）要不要先看手做一次：這個數量、這種玩法（拿給波波以外）第一次出現才示範 */
export function giveDemo(seen: GiveSeen, play: GivePlay, n: number): boolean {
  return !seen.counts.has(n) || (play !== 'give' && !seen.games.has(PLAY_GAME[play]))
}

let seen: GiveSeen | null = null

/** 每堂課上課前讀一次（家長區重置過也跟著變；讀不到就當作都還沒看過，照樣示範） */
export async function loadPlays() {
  try {
    seen = giveSeenFrom(await db.attempts.where('skill').anyOf(range(1, 10).map((n) => `give:${n}`)).toArray())
  } catch {
    seen = { counts: new Set(), games: new Set() }
  }
}

/** 這一回合要不要示範（loadPlays 以後讀） */
export const needsGiveDemo = (play: GivePlay, n: number) => giveDemo(seen ?? { counts: new Set(), games: new Set() }, play, n)

/** 這一回合做完了（不管示範、一起做、自己做）：記住這個數量和玩法出現過 */
export function noteGive(play: GivePlay, n: number) {
  seen ??= { counts: new Set(), games: new Set() }
  seen.counts.add(n)
  seen.games.add(PLAY_GAME[play])
}
