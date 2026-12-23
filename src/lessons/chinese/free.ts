// 中文課每次進去換一篇（T-210）：給 ../free/store.ts 用的課文順序、上過的篇、每天的排課排到哪裡。只讀，不改排課。
import { today } from '../../lib/db'
import { REVIEW_BACK } from './course'
import { ZH_TEXTS, type ZhText } from './data'
import { reviewOf } from '../free/rules'
import { doneDays, parentPick, readDays, scheduledDay, timesByDay } from './progress'

export const ZH_ORDER: readonly number[] = ZH_TEXTS.map((t) => t.day)
const textOf = (day: number) => ZH_TEXTS.find((t) => t.day === day) ?? ZH_TEXTS[0]

/** 這一堂中文：只有新的一篇（沒有舊篇），結尾小複習照舊（前 1 次、前 7 次上完的） */
export interface ZhFree {
  t: ZhText
  /** 這一篇第幾次上 */
  n: number
  /** 第幾次課（4 歲內容的輪流用） */
  idx: number
  review: ZhText[]
  /** 上完了：記到上過的篇 */
  saveDone: () => Promise<void>
}

export async function zhContext() {
  const [done, start, pick] = await Promise.all([doneDays(), scheduledDay(today()), parentPick()])
  return { done, start, pick }
}

/** fin：用這個規則上完的篇（接在以前每天的課後面） */
export async function zhLessonOf(day: number, fin: readonly number[]): Promise<Omit<ZhFree, 'saveDone'>> {
  const [before, times] = await Promise.all([readDays(fin), timesByDay()])
  const all = [...before, ...fin]
  return { t: textOf(day), n: (times.get(day) ?? 0) + 1, idx: all.length, review: reviewOf(all, day, REVIEW_BACK).map(textOf) }
}
