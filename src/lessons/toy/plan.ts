// 去拿你的恐龍來（T-194，主 repo docs/T-193/方向.md 第四節 T-193A；家長 2026-12-16 選方向二「一起玩」）：
// 每天第一堂課（英文或數學，不管他先點哪一科）開場，恐龍請他去拿一個真的玩具來（恐龍、車子、動物每天輪），
// 他回來點「拿來了」（或點「用畫面上的恐龍」）；那一堂的「練」有一段用真玩具做：
//   - 數學：把今天的數字那麼多個玩具排在平板前面，排一個點一格，App 跟著數（./ToyLine.tsx）。
//   - 英文：恐龍先拿畫面上的玩具在空中畫一次今天的大寫字母，再請他拿著自己的玩具在空中畫（./ToyDraw.tsx）。
//   - 中文：App 照舊不出聲，只在陪玩小字建議大人讓他拿玩具把課文演出來（chinese/Lesson.tsx）。
// 規則：
//   - 一天只請一次：第一堂從頭開始上的英文或數學課請；同一天再進來（不管哪一科）不再請。
//     請過的那一堂中途離開、同一天回來接著上：不再請，但還沒做的那一段用玩具的照樣做（照他當時選的；沒選就用畫面上的恐龍）。
//   - 這一段算「練」，不取代「考」；有這一段的那一堂「玩一玩」少一題（數學 2 → 1），一堂不變長。
//     英文照舊 2 題（T-198）：T-197 已經從 3 題縮成 2 題，兩次縮短不疊加（只剩 1 題時答錯一題，隔天就重上同一個字母）。
//   - 作答紀錄 phase 記 explore（./record.ts），不算熟練、不影響明天上什麼。
// 純函式在上面（scripts/test-toy.ts 直接測），讀寫 kv 的在最下面。存在 kv `lesson.toy`（只存在平板本機，跟其他進度一樣會備份）。
import { getKV, setKV, today } from '../../lib/db'

/** 今天要拿的那一類玩具 */
export type ToyKind = 'dino' | 'car' | 'animal'
export const TOY_KINDS: readonly ToyKind[] = ['dino', 'car', 'animal']
/** 每一類的圖（Fluent Emoji 的名字，art/emoji.generated.ts 裡都有） */
export const TOY_ICON: Readonly<Record<ToyKind, string>> = { dino: 't-rex', car: 'automobile', animal: 'elephant' }
/** 給大人看的中文（陪玩小字） */
export const TOY_ZH: Readonly<Record<ToyKind, string>> = { dino: '恐龍', car: '車子', animal: '動物' }

/** 請他去拿玩具的那兩科（中文課 App 不出聲，不請） */
export type ToySubject = 'english' | 'math'
/** 他點了哪一個：拿來了（真玩具）、用畫面上的恐龍 */
export type ToyChoice = 'toy' | 'dino'

/** 請了以後多久沒點，恐龍再請一次（之後一直等，不自己往下走） */
export const REASK_MS = 60_000
/** 測試用：localStorage 的 `dodo:toy-reask` 設成毫秒數就改用那個（scripts/check-toy.mjs 不用真的等 60 秒） */
export function reaskMs(): number {
  try {
    const v = Number(globalThis.localStorage?.getItem('dodo:toy-reask'))
    return v > 0 ? v : REASK_MS
  } catch {
    return REASK_MS
  }
}

export const TOY_KV = 'lesson.toy'

export interface ToyDay {
  /** 請過的那一天（YYYY-MM-DD） */
  date: string
  /** 請的那一堂 */
  subject: ToySubject
  kind: ToyKind
  /** 他點了哪一個（還沒點就離開：沒有） */
  choice?: ToyChoice
  /** 用玩具的那一段做完了 */
  done?: boolean
  /** 一共請過幾天（第一次手示範點「拿來了」） */
  asks?: number
  /** 數學排玩具做過了沒（第一次先示範） */
  lined?: boolean
}

/** YYYY-MM-DD 是第幾天（UTC，連續兩天一定差 1） */
export function dayNo(d: string): number {
  const [y, m, x] = d.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, x) / 86_400_000)
}

/** 純函式：這一天要拿哪一類（三類照日子輪，連續兩天一定不一樣） */
export const kindOf = (d: string): ToyKind => TOY_KINDS[((dayNo(d) % 3) + 3) % 3]

/** 這一堂要做什麼 */
export interface ToyPlan {
  /** 開場請他去拿玩具 */
  ask: boolean
  /** 這一堂是請玩具的那一堂（玩一玩少一題） */
  active: boolean
  /** 用玩具的那一段已經做完了（同一天回來接著上：不再做，玩一玩照樣少一題） */
  done: boolean
  kind: ToyKind
  /** 已經選好的（同一天回來接著上） */
  choice?: ToyChoice
  /** 第一次請：手示範點「拿來了」 */
  demo: boolean
  /** 第一次排玩具（數學）：先示範 */
  lineDemo: boolean
}

/**
 * 純函式：這一堂要不要請、有沒有用玩具的那一段，以及要存回去的紀錄（null：不用存）。
 * fresh：這一堂是從頭開始上（不是同一天接著上、不是上完了再進來的複習或字母遊戲時間）。
 */
export function planToy(saved: ToyDay | null, subject: ToySubject, d: string, fresh: boolean): { plan: ToyPlan; save: ToyDay | null } {
  const kind = kindOf(d)
  const off: ToyPlan = { ask: false, active: false, done: false, kind, demo: false, lineDemo: false }
  if (saved && saved.date === d) {
    // 今天請過了：別的一堂就沒有；請的那一堂（中途離開回來）不再請，那一段還沒做就接著做
    if (saved.subject !== subject) return { plan: { ...off, kind: saved.kind }, save: null }
    return { plan: { ask: false, active: true, done: !!saved.done, kind: saved.kind, choice: saved.choice ?? 'dino', demo: false, lineDemo: !saved.lined }, save: null }
  }
  // 今天還沒請：要從頭開始上的英文、數學課才請（接著上一半的、複習的不請，留給下一堂從頭上的）
  if (!fresh) return { plan: off, save: null }
  const asks = (saved?.asks ?? 0) + 1
  const save: ToyDay = { date: d, subject, kind, asks, ...(saved?.lined ? { lined: true } : {}) }
  return { plan: { ask: true, active: true, done: false, kind, demo: asks === 1, lineDemo: !saved?.lined }, save }
}

/** 純函式：記下他點了哪一個（只改請的那一天、那一堂） */
export const withChoice = (saved: ToyDay | null, d: string, subject: ToySubject, choice: ToyChoice): ToyDay | null =>
  saved && saved.date === d && saved.subject === subject ? { ...saved, choice } : null

/** 純函式：用玩具的那一段做完了（數學的也記下排過了，之後不再示範） */
export const withDone = (saved: ToyDay | null, d: string, subject: ToySubject): ToyDay | null =>
  saved && saved.date === d && saved.subject === subject ? { ...saved, done: true, ...(subject === 'math' ? { lined: true } : {}) } : null

/** 用玩具那一堂的玩一玩至少留幾題（T-198）：英文隔天重不重上看玩一玩答對的比例（english/plan.ts 的 lessonGood），只有 1 題就是錯一題重上 */
export const TOY_PLAY_MIN = 2
/**
 * 純函式：有用玩具那一段的那一堂，玩一玩少一題，但不少於 TOY_PLAY_MIN 題（T-198：T-197 已經縮成 2 題，不再疊加少一題）；
 * 本來就不到 TOY_PLAY_MIN 題的照原本的題數（至少留 1 題：考的題目一定有）
 */
export const playCount = (n: number, active: boolean) => Math.max(1, active ? Math.max(Math.min(n, TOY_PLAY_MIN), n - 1) : n)

/** 純函式：數學排玩具，點了第 taps 下以後亮了幾格（點太多不算錯，停在 n） */
export const litOf = (taps: number, n: number) => Math.max(0, Math.min(n, taps))

/** 讀不到、格式不對都當作沒有紀錄 */
export function cleanToy(v: unknown): ToyDay | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (typeof o.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) return null
  if (o.subject !== 'english' && o.subject !== 'math') return null
  if (!TOY_KINDS.includes(o.kind as ToyKind)) return null
  return {
    date: o.date,
    subject: o.subject,
    kind: o.kind as ToyKind,
    ...(o.choice === 'toy' || o.choice === 'dino' ? { choice: o.choice } : {}),
    ...(o.done === true ? { done: true } : {}),
    ...(typeof o.asks === 'number' && o.asks > 0 ? { asks: Math.floor(o.asks) } : {}),
    ...(o.lined === true ? { lined: true } : {}),
  }
}

// ── 讀寫 kv ───────────────────────────────────────────────

/** 測試用：localStorage 的 `dodo:toy` 設成 off 就不請（舊的三歲測試、截圖腳本照原本的流程走） */
export function toyOff(): boolean {
  try {
    return globalThis.localStorage?.getItem('dodo:toy') === 'off'
  } catch {
    return false
  }
}

const load = async () => cleanToy(await getKV<unknown>(TOY_KV, null))

/** 進課時決定（請的那一次就先記下「今天請過了」：中途離開回來不再請）；讀不到資料庫就不請，照原本的課上 */
export async function openToy(subject: ToySubject, fresh: boolean, d = today()): Promise<ToyPlan> {
  const kind = kindOf(d)
  if (toyOff()) return { ask: false, active: false, done: false, kind, demo: false, lineDemo: false }
  try {
    const { plan, save } = planToy(await load(), subject, d, fresh)
    if (save) await setKV(TOY_KV, save)
    return plan
  } catch {
    return { ask: false, active: false, done: false, kind, demo: false, lineDemo: false }
  }
}

export async function markToyChoice(subject: ToySubject, choice: ToyChoice, d = today()) {
  try {
    const r = withChoice(await load(), d, subject, choice)
    if (r) await setKV(TOY_KV, r)
  } catch {
    /* 存不了就算了：最多回來接著上時用畫面上的恐龍 */
  }
}

export async function markToyDone(subject: ToySubject, d = today()) {
  try {
    const r = withDone(await load(), d, subject)
    if (r) await setKV(TOY_KV, r)
  } catch {
    /* 存不了：回來接著上時再做一次，不會卡住 */
  }
}
