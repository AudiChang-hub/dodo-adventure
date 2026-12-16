// 星星挑戰題隔天一次（T-197，主 repo docs/T-193/方向.md 第四節 T-193D）：英文、數學的星星挑戰題從每堂都有改成隔一天出一次，
// 讓每堂課縮短（照 T-173 的規則「太長先縮玩一玩、不縮描字」）。
// - 規則：昨天出過挑戰題，今天就不出；昨天沒出（或沒上課）今天就出。每天上課是出、不出、出……；隔天才上課的每次都出。
// - 同一天再進來（接著上、複習）跟第一次一樣：出過的那天記成今天，不出的那天記著的還是昨天。
// - 挑戰題本來就不算熟練、不影響明天上什麼（skill 是 stretch: 開頭），所以沒出的那天熟練的計算不受影響。
// 存在 kv `lesson.star`：{ english?: 出過挑戰題的那一天, math?: … }。被刪掉（重置、換裝置）只會讓挑戰題當天照出。
import { getKV, setKV, today } from '../lib/db'

export const STAR_KV = 'lesson.star'
export type StarSubject = 'english' | 'math'
export type StarDays = Partial<Record<StarSubject, string>>

/** 這一天的前一天（YYYY-MM-DD，本地時間） */
export function dayBefore(d: string): string {
  const [y, m, day] = d.split('-').map(Number)
  return today(new Date(y, m - 1, day - 1))
}

/** 純函式：今天出不出挑戰題。last 是上一次出挑戰題的那一天（沒有：沒出過） */
export const starDay = (last: string | undefined, d: string) => !last || last === d || last !== dayBefore(d)

/** 純函式：今天的決定和要存回去的紀錄（出的那天記成今天；不出的不改） */
export function chooseStar(state: StarDays, subject: StarSubject, d: string): { on: boolean; state: StarDays; changed: boolean } {
  const on = starDay(state[subject], d)
  if (!on || state[subject] === d) return { on, state, changed: false }
  return { on, state: { ...state, [subject]: d }, changed: true }
}

/** 讀不到、格式不對都當作沒有紀錄 */
function clean(v: unknown): StarDays {
  if (!v || typeof v !== 'object') return {}
  const r: StarDays = {}
  for (const k of ['english', 'math'] as const) {
    const x = (v as Record<string, unknown>)[k]
    if (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) r[k] = x
  }
  return r
}

/** 進課的時候決定今天出不出挑戰題（出的那天記下來）；資料庫壞了照出（跟以前一樣） */
export async function pickStarDay(subject: StarSubject, d = today()): Promise<boolean> {
  try {
    const r = chooseStar(clean(await getKV<unknown>(STAR_KV, null)), subject, d)
    if (r.changed) await setKV(STAR_KV, r.state)
    return r.on
  } catch {
    return true
  }
}
