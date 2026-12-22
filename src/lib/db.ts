import Dexie, { type Table } from 'dexie'
import type { Band } from '../content/growth'

/** logic：遊戲角的邏輯遊戲（T-152）；sticker：貼紙本的貼貼樂（T-187；T-201 取消，留著讓舊的作答紀錄照常顯示）。只是多一個值，IndexedDB 不用升版 */
export type StationId = 'english' | 'math' | 'mandarin' | 'draw' | 'park' | 'code' | 'logic' | 'sticker'

/**
 * 教學階段（PRD §5.8）：teach 教學卡／示範、guided 一起練、quiz 自己答。
 * explore：沒有對錯的純玩（遊戲角的新遊戲：T-185 推倒塔、T-186 挖化石），只記「玩了什麼、玩多久」；不更新熟練度、不算進 lib/concept.ts，家長區顯示「自己玩」。
 * 只有 quiz 會計入熟練度與難度。
 */
export type Phase = 'teach' | 'guided' | 'quiz' | 'explore'

/** 一題的完整作答紀錄：PRD §7 的資料模型 */
export interface Attempt {
  id: string
  ts: number
  date: string
  sessionId: string
  station: StationId
  game: string
  itemId: string
  skill: string
  /** 舊資料（v1）沒有這個欄位，一律視為 quiz；請用 phaseOf() 讀 */
  phase?: Phase
  level: number
  options: string[]
  answer: string
  /** 每一次點擊：選了什麼、距離題目出現幾毫秒 */
  taps: { pick: string; ms: number }[]
  firstTryCorrect: boolean
  attempts: number
  responseMs: number
  hintUsed: boolean
  /** 畫畫類的額外指標，例如偏離路徑的平均距離 */
  metrics?: Record<string, number>
  /**
   * 點下去（第一次作答）的那一刻，題目的關鍵字念完了沒（T-109，lib/heard.ts）。
   * false＝還沒聽完就點（用猜的）：不計入熟練、也不算錯。只有要聽懂才答得出來的題目有（英文課、數學課的選擇題、拿給波波）；
   * 其他題目和 T-109 之前的舊紀錄沒有這個欄位
   */
  heard?: boolean
  /** 主題式冒險的主題（content/themes.ts 的 id）；自由探索、舊資料沒有 */
  theme?: string
  synced: 0 | 1
}

export interface Session {
  id: string
  date: string
  start: number
  end: number
  activeSec: number
  activities: { game: string; station: StationId; done: boolean }[]
  synced: 0 | 1
}

export interface Skill {
  key: string
  box: number
  seen: number
  firstTry: number
  streak: number
  lastTs: number
  // ── 以下是第二批（學習引擎）新增的欄位，都不建索引，舊資料沒有也能讀 ──
  /** 到期複習的階段 0–4，對應隔 1、2、4、7、14 個「有玩的日子」；只有已熟（3 格以上）才有 */
  rev?: number
  /** 下一次該複習的「第幾個有玩的日子」；已熟卻沒有這個欄位（舊資料）視為今天到期 */
  due?: number
  /** 最近一次到期複習：第幾個有玩的日子、結果（ok／slow 答對但偏慢／no 答錯） */
  lastReview?: { day: number; ts: number; result: 'ok' | 'slow' | 'no' }
  /** 答對但明顯偏慢、所以沒有升格的次數 */
  slow?: number
  /**
   * 第一次穩固（已熟、通過 2 次到期複習）的時間（成長系統 §1.4，G-2）。已熟之後偶爾答錯一題，rev 會從頭算，
   * 但「隔 1 天、再隔 2 天都還記得」已經證明過了，所以穩固記在這裡；掉出已熟才拿掉。舊資料沒有，照 rev 判斷。
   * 只有支線與階梯在讀，T-76 第 3 層拿掉以後不再寫（舊資料留著）
   */
  firmAt?: number
  /**
   * 最近幾次「聽完才答」（T-109，lib/heard.ts 的 pushHeard）：答對記 +選項數、答錯記 −選項數。
   * 有這一欄的技能，熟練要再加上「最近 5 次聽完才答對 4 次以上」；T-109 之前的舊資料、不用聽的題目沒有，照盒子判斷
   */
  heard?: number[]
  /** 家長在「真的學會了嗎？」按「還不會」、這個技能已經退回練習的那一次（lib/parent-check.ts 的 Check.at） */
  checkedAt?: number
}

/** 程度校準（第一次玩的 2–3 題探測）的一題 */
export interface ProbeStep {
  level: number
  ok: boolean
  skill?: string
}

export interface GameLevel {
  key: string
  level: number
  up: number
  down: number
  plays: number
  lastTs: number
  /** 探測中：從哪一級開始、已經出了哪些題 */
  probe?: { from: number; start: number; steps: ProbeStep[] }
  /** 探測完成：從 from 級調到 to 級；skipped 表示原本的難度已經夠高，沒有探測 */
  placed?: { ts: number; from: number; to: number; steps: ProbeStep[]; skipped?: boolean }
}

export interface Drawing {
  id: string
  ts: number
  date: string
  game: string
  title: string
  thumb: string
  strokes: string
  synced: 0 | 1
}

export interface Friend {
  id: string
  ts: number
}

/**
 * 成長時間軸的一筆（成長系統 §5.1）：換年段、完成一階、家長的調整……家長區「成長」分頁由新到舊列出。
 * 孩子端看不到；退回、回補的原因只寫在這裡（§1.4）。不放生日的值。
 */
export interface GrowthLogEntry {
  id: string
  ts: number
  date: string
  /** profile：家長設定或清除生日（不記生日本身） */
  kind: 'band' | 'rung' | 'reopen' | 'override' | 'lock' | 'story' | 'voice' | 'profile'
  track?: string
  strand?: string
  rung?: number
  data?: Record<string, unknown>
  synced: 0 | 1
}

/** 故事的一章（成長系統 §3、§5.1）；G-8 的故事播放器才開始寫入 */
export interface Chapter {
  id: string
  date: string
  part: number
  arc: string
  chapter: number
  kind: 'epic' | 'classic' | 'evergreen'
  faith?: string
  band: Band
  picks: { words: string[]; friends: string[]; stickers: string[]; drawings: string[] }
  choices: Record<string, string>
  done: boolean
  synced: 0 | 1
}

export interface KV {
  key: string
  value: unknown
}

class AppDB extends Dexie {
  attempts!: Table<Attempt, string>
  sessions!: Table<Session, string>
  skills!: Table<Skill, string>
  levels!: Table<GameLevel, string>
  drawings!: Table<Drawing, string>
  friends!: Table<Friend, string>
  kv!: Table<KV, string>
  growthLog!: Table<GrowthLogEntry, string>
  chapters!: Table<Chapter, string>

  constructor() {
    super('dodo-adventure')
    this.version(1).stores({
      attempts: 'id, ts, date, station, game, skill, synced',
      sessions: 'id, date, start, synced',
      skills: 'key',
      levels: 'key',
      drawings: 'id, ts, synced',
      friends: 'id, ts',
      kv: 'key',
    })
    // v2：作答紀錄加上教學階段。舊紀錄都是當時的一般題目，補上 quiz
    this.version(2)
      .stores({ attempts: 'id, ts, date, station, game, skill, phase, synced' })
      .upgrade((tx) =>
        tx
          .table('attempts')
          .toCollection()
          .modify((a: Attempt) => {
            if (!a.phase) a.phase = 'quiz'
          }),
      )
    // v3：成長系統（docs/成長系統設計.md §5.1）。只新增表、不動舊資料；
    // kv 另外多了 profile（生日年月）、growth（年段覆寫、跨段放寬），沒有就是預設，不必在這裡補
    this.version(3).stores({
      growthLog: 'id, ts, kind, synced',
      chapters: 'id, date, arc, synced',
    })
  }
}

export const phaseOf = (a: Pick<Attempt, 'phase'>): Phase => a.phase ?? 'quiz'
export const isQuiz = (a: Pick<Attempt, 'phase'>) => phaseOf(a) === 'quiz'

/**
 * 手帶著做的（T-111，盲測 a35cd5e：英文找大 S／小 s 答對的 12 次有 5 次是手指著答案時點的）：
 * 一起練（guided）、手先示範過這一題（metrics.shown）、第一次點的時候手正指著答案（metrics.led）。
 * 答案是看手的，分不出懂不懂：不計入熟練度、下一步準備度、家長區的「聽完才答」和「真的學會了嗎？」。
 */
export const isLed = (a: Pick<Attempt, 'phase' | 'metrics'>) => phaseOf(a) === 'guided' || !!a.metrics?.shown || !!a.metrics?.led

export const db = new AppDB()

export async function getKV<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key)
  return row ? (row.value as T) : fallback
}

export const setKV = (key: string, value: unknown) => db.kv.put({ key, value })

/**
 * 讀平板上最新的那一份、改、寫回去，三步在同一個交易裡（T-207）：兩個分頁同時存，後寫的看得到先寫的。
 * 整份存的資料（achieve、pals）用這個（lib/tab-keep.ts），不要用 setKV 蓋過去。fn 只收得到最新的值，不能等別的東西（沒有存過是 undefined）；
 * mark 是最近一次重置的記號（RESET_MARK）。回傳 undefined 就不寫
 */
export async function updateKV(key: string, fn: (disk: unknown, mark: unknown) => unknown) {
  await db.transaction('rw', db.kv, async () => {
    const [row, mark] = await Promise.all([db.kv.get(key), db.kv.get(RESET_MARK)])
    const value = fn(row?.value, mark?.value)
    if (value !== undefined) await db.kv.put({ key, value })
  })
}

/**
 * 重置學習進度的記號（T-207）：每重置一次換一個新的（lib/reset.ts 的 wipeLocal），沒重置過就沒有。只在這台平板，不上傳。
 * 還開著的舊分頁靠它知道自己手上的是重置以前的資料（lib/tab-keep.ts）
 */
export const RESET_MARK = 'reset.mark'

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

export function today(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
