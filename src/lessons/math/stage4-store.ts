// 數學 4 歲內容的存取（./stage4.ts 是純函式）：進課時讀作答紀錄、更新門、算這一堂出什麼。
// 讀不到、壞掉都當作門關著（照 3 歲的上），不擋住上課。
import { db, getKV, setKV, today } from '../../lib/db'
import { pickVariety, type Picker } from '../../lib/variety'
import { compareAsks, range, type CompareAsk } from './plan'
import { BASE_SET_IDS, BASE_VARIETY, GAME_SET_IDS, GAME_VARIETY, NO_STAGE4, PAUSE_KEY, STAGE4_KEY, advance, planToday, type BaseSet, type GameSet, type MathToday, type Stage4Kv } from './stage4'

/** 門要看的作答：1～5 的有幾個（count:、give:）、找數字（num:）、一眼看出（sub:） */
const SKILLS = range(1, 5).flatMap((n) => [`count:${n}`, `give:${n}`, `num:${n}`, `sub:${n}`])

let kv: Stage4Kv = {}

/** 進課時算一次：開門、升降級、存回去，回傳這一堂的 4 歲內容。firm：plan.ts 存著的 1～5 熟練過了 */
export async function loadStage4(firm: boolean): Promise<MathToday> {
  try {
    const [saved, paused, attempts] = await Promise.all([
      getKV<Stage4Kv>(STAGE4_KEY, {}),
      getKV<boolean | null>(PAUSE_KEY, null).then((v) => v === true),
      db.attempts.where('skill').anyOf(SKILLS).toArray(),
    ])
    const old = saved && typeof saved === 'object' ? saved : {}
    const d = today()
    kv = advance(old, attempts, d, { paused, firm, now: Date.now() })
    if (kv !== old) void setKV(STAGE4_KEY, kv).catch(() => {})
    return planToday(kv, attempts, d, paused)
  } catch {
    return NO_STAGE4
  }
}

/** 一眼看出的第一題手示範過了：之後不再示範 */
export function noteSubDemo() {
  if (!kv.sub || kv.sub.demoed) return
  kv = { ...kv, sub: { ...kv.sub, demoed: true } }
  void setKV(STAGE4_KEY, kv).catch(() => {})
}

/** 小遊戲今天出哪一組（三種輪流，連續兩天不一樣；測試可以用 localStorage 的 dodo:variety:math.game 固定一組） */
export const pickGameSet = (): Promise<GameSet> => pickVariety<GameSet>(GAME_VARIETY, GAME_SET_IDS)

/** 3 歲的小遊戲今天出哪一組（船、氣球、數一數三種輪兩種，連續兩天不一樣，T-172；測試可以用 localStorage 的 dodo:variety:math.game3 固定一組） */
export const pickBaseSet = (): Promise<BaseSet> => pickVariety<BaseSet>(BASE_VARIETY, BASE_SET_IDS)

/** 小遊戲的比多少今天問什麼（T-172）：「多」熟了以後多、少、一樣多輪流（連續兩天不一樣）；還沒熟一律問多。測試可以用 localStorage 的 dodo:variety:math.cmp 固定 */
export const CMP_VARIETY = 'math.cmp'
export const pickCompareAsk = (pick: Picker = pickVariety): Promise<CompareAsk> => pick<CompareAsk>(CMP_VARIETY, compareAsks())

/**
 * 首頁入口的課（T-210）「玩一玩」的數字那一題：找數字、數一數（一眼看出的門開了再加它）每次換一種。
 * 每天的課輪的是「哪兩題一組」，不同組裡數字那一題可能一樣，連進兩次會重複。
 */
export const NUM_VARIETY = 'math.num'
export async function pickNumGame(sub: boolean, pick: Picker): Promise<{ set: GameSet | null; base: BaseSet }> {
  const k = await pick(NUM_VARIETY, sub ? (['find', 'howmany', 'sub'] as const) : (['find', 'howmany'] as const))
  return { set: k === 'sub' ? 'boat+dots' : null, base: k === 'howmany' ? 'boat+count' : 'boat+balloon' }
}
