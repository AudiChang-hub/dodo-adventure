// 首頁三個入口的課（T-210）：挑這一次的內容、記下上過什麼。規則在 ./rules.ts（純函式）。
// 只寫兩個新的 kv，每天的課（lesson.english、lesson:math、zhLesson:course、lesson.log、variety）都不動：
// - lesson.free：每一科這一輪上過的、玩法輪到哪裡
// - lesson.free.log：從入口上的每一堂（家長區看）。跟 lesson.log 分開，今天的朋友、遊戲角（只看 lesson.log）不會當成上完了，退回舊版也一樣
// 兩個都不在 reset.ts 的保留名單，重置學習進度時一起清掉。
import { getKV, today } from '../../lib/db'
import { todayFriend } from '../../lib/friend-dex'
import { sameReset, updateSame } from '../../lib/tab-keep'
import { WORLDS, getTodayWorld, setLessonWorld, worldById, worldOn, type World } from '../../lib/today-world'
import { VARIETY_KV, forcedKind, type Picker } from '../../lib/variety'
import { currentRoute, type Route } from '../../lib/nav'
import type { LessonRun } from '../../lib/readiness'
import type { FreeMode, Subject } from '../types'
import { ORDER } from '../english/data'
import { loadProgress } from '../english/plan'
import { mathSaved } from '../math/plan'
import { FREE_KEY, FREE_LOG_KEY, freeMathLesson, nextInRound, nextText, openNumbers, otherWorlds, varyEach, type Round, type Vary, type ZhRound } from './rules'

const LOG_KEEP = 300

interface Free {
  english?: Round<string>
  math?: Round<number>
  /** 入口上過的最大數字（選項只用教過的） */
  top?: number
  /** 6～10 開過了就一直開著 */
  firm?: true
  chinese?: ZhRound
  vary?: Vary
  /** 字母迷宮的大小：入口自己記，不動每天的課的 */
  mz?: number
}

/** 從入口上的一堂：what 是字母、數字、課文第幾篇 */
export interface FreeRun extends LessonRun {
  what: string
  free: 1
}

/** 存不進去的時候（資料庫壞掉）：這次打開 App 期間照樣每次換 */
let mem: Free = {}
const clean = (v: unknown): Free => (v && typeof v === 'object' ? (v as Free) : {})

/** 讀最新的、改、寫回去（同一個交易；兩個分頁不互蓋） */
async function change<T>(fn: (s: Free) => { out: T; next: Free }): Promise<T> {
  let r: { out: T; next: Free } | undefined
  try {
    // 別的分頁重置過了（正在重新載入）：不會把舊的寫回去
    await updateSame(FREE_KEY, (disk) => {
      r = fn(clean(disk))
      return r.next
    })
  } catch {
    r = undefined
  }
  r ??= fn(mem)
  mem = r.next
  return r.out
}

const loadFree = () => getKV<unknown>(FREE_KEY, {}).then(clean, () => mem)

/** 這一段這一次的玩法：每進來一次換一種（跟 pickVariety 同一種用法；測試用的 dodo:variety:<課> 照樣有效） */
export const pickEach: Picker = async (part, kinds) => {
  const forced = forcedKind(part, kinds)
  if (forced) return forced
  const daily = await getKV<Record<string, { recent?: string[] }>>(VARIETY_KV, {}).catch(() => null)
  const before = daily?.[part]?.recent
  return change((s) => {
    const { kind, vary } = varyEach(s.vary ?? {}, part, kinds, Array.isArray(before) ? before : [])
    return { out: kind, next: { ...s, vary } }
  })
}

/** 這一次的世界（背景、數的東西）：第一次跟今天的世界不一樣，之後每次換 */
async function nextWorld(): Promise<World | null> {
  // 關掉、或測試固定了一個世界：照它
  if (getTodayWorld() !== worldOn(new Date())) return null
  const id = await change((s) => {
    const recent = s.vary?.world ?? [worldOn(new Date()).id]
    const { kind, vary } = varyEach(s.vary ?? {}, 'world', otherWorlds(WORLDS, recent[0]), recent)
    return { out: kind, next: { ...s, vary } }
  })
  return worldById(id)
}

/** 這一次上什麼（點進去就算用掉一個，先記下來） */
async function choose(subject: Subject): Promise<{ what: string; mode: FreeMode }> {
  const pick = pickEach
  if (subject === 'english') {
    const [t, p] = await Promise.all([todayFriend().catch(() => null), loadProgress().catch(() => null)])
    const { L, mz } = await change((s) => {
      const r = nextInRound([...ORDER], s.english, t?.L)
      return { out: { L: r.pick, mz: s.mz }, next: { ...s, english: r.round } }
    })
    return { what: L, mode: { pick, english: { L, mz: mz ?? p?.mz ?? 0, saveMz: saveMaze } } }
  }
  if (subject === 'math') {
    const m = await mathSaved()
    const { n, top, firm } = await change((s) => {
      const firm = !!s.firm || m.firm
      const r = nextInRound(openNumbers(firm, m.taught, s.top ?? 0), s.math, m.today ?? undefined)
      const top = Math.max(r.pick, s.top ?? 0)
      return { out: { n: r.pick, top, firm }, next: { ...s, math: r.round, top, ...(firm ? { firm: true as const } : {}) } }
    })
    return { what: String(n), mode: { pick, math: { lesson: freeMathLesson(n, Math.max(top, m.taught)), firm } } }
  }
  // 課文的資料很大：點了中文才載入
  const { zhContext, zhLessonOf, ZH_ORDER } = await import('../chinese/free')
  const c = await zhContext()
  const r = await change((s) => {
    const x = nextText(ZH_ORDER, s.chinese, c.done, c.start, c.pick, today())
    return { out: x, next: { ...s, chinese: x.z } }
  })
  return { what: String(r.day), mode: { pick, chinese: { ...(await zhLessonOf(r.day, r.z.fin ?? [])), saveDone: () => zhDone(r.day) } } }
}

const saveMaze = (mz: number) => change((s) => ({ out: undefined, next: { ...s, mz } }))

/** 中文這一篇上完：記到「上過的篇」（家長區、選圖的干擾選項看它）和入口的順序；每天的排課不動 */
async function zhDone(day: number) {
  const { markRead } = await import('../chinese/progress')
  await markRead(day)
  await change((s) => ({ out: undefined, next: { ...s, chinese: { ...(s.chinese ?? { seen: [] }), fin: [...(s.chinese?.fin ?? []), day].slice(-400) } } }))
}

/** 家長區：中文下一次進去是哪一篇（只看，不算用掉） */
export async function zhNext(): Promise<{ day: number; picked: boolean }> {
  const { zhContext, ZH_ORDER } = await import('../chinese/free')
  const [c, s] = await Promise.all([zhContext(), loadFree()])
  return nextText(ZH_ORDER, s.chinese, c.done, c.start, c.pick, today())
}

export const freeRuns = () => getKV<FreeRun[]>(FREE_LOG_KEY, [])

export interface Opened {
  mode: FreeMode
  /** 上完了（從入口進來的才記；朋友卡的「一起讀」記在 lesson.log） */
  finish: () => Promise<void>
}

const opened = new WeakMap<Route, Promise<Opened>>()

/**
 * 打開這一堂（每一次換到這個畫面只挑一次：同一個路由叫幾次都是同一堂，開發模式 effect 跑兩次也不會用掉兩個）。
 * log：從首頁入口進來的，記進 lesson.free.log。
 */
export function openFree(route: Route, subject: Subject, log: boolean): Promise<Opened> {
  const had = opened.get(route)
  if (had) return had
  const p = (async () => {
    // 重置以前就開著的分頁：正在重新載入，這一堂不開（LessonScreen 回首頁），上課中會寫的也就不會寫（T-211）。讀不到照樣上課
    if (!(await sameReset().catch(() => true))) throw new Error('學習進度重置過了')
    const start = Date.now()
    const [{ what, mode }, world] = await Promise.all([choose(subject), nextWorld()])
    if (world) setLessonWorld(() => (currentRoute() === route ? world : null))
    if (log)
      await updateSame(FREE_LOG_KEY, (disk) => [...(Array.isArray(disk) ? (disk as FreeRun[]) : []), { subject, date: today(), start, what, free: 1 } satisfies FreeRun].slice(-LOG_KEEP)).catch(() => {})
    const finish = async () => {
      if (!log) return
      await updateSame(FREE_LOG_KEY, (disk) =>
        Array.isArray(disk) && (disk as FreeRun[]).some((r) => r.start === start && !r.done)
          ? (disk as FreeRun[]).map((r) => (r.start === start && !r.done ? { ...r, done: Date.now() } : r))
          : undefined,
      ).catch(() => {})
    }
    return { mode, finish }
  })()
  opened.set(route, p)
  return p
}
