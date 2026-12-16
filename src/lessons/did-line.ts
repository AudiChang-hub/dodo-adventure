// 拿到貼紙前，恐龍先說他這堂做了什麼（T-184，T-181 設計稿 5-3 S2：有資訊的回饋，指引 HOW-7；不是「做完就給」）。
// 英文課：You traced B, buddy!（今天的字母）；數學課：You learned number three, buddy!（今天的數字）；中文課：You read a story, buddy!
// 只讀各課記下的今天的進度（跟 ./extension.ts 一樣，不改各課的程式）；讀不到、不是今天的就說通用的一句。
// 台詞一律叫 buddy，不念名字（語音是預先產生的）。台詞在 content/lines-stickers.ts（stk.did.*）。
import { getKV, today } from '../lib/db'
import { loadProgress, todayL } from './english/plan'
import { ORDER } from './english/data'
import type { Subject } from './types'

/** 通用的一句（讀不到今天的進度） */
export const DID_ANY = 'stk.did.any'
export const didLetterKey = (L: string) => `stk.did.en.${L}`
export const didNumberKey = (n: number) => `stk.did.math.${n}`
export const DID_ZH = 'stk.did.zh'
/** 數學課的數字到幾（math/plan.ts 的 LAST） */
export const DID_NUM_MAX = 10

/** 純函式：這一堂說哪一句。letter：英文課今天的字母（A～Z）；n：數學課今天的數字 */
export function didKey(subject: Subject, info: { letter?: string; n?: number } = {}): string {
  if (subject === 'chinese') return DID_ZH
  if (subject === 'english') return info.letter && /^[A-Z]$/.test(info.letter) ? didLetterKey(info.letter) : DID_ANY
  return info.n && Number.isInteger(info.n) && info.n >= 1 && info.n <= DID_NUM_MAX ? didNumberKey(info.n) : DID_ANY
}

/** 這一堂說哪一句（讀各課今天的進度） */
export async function didLineFor(subject: Subject): Promise<string> {
  try {
    const d = today()
    if (subject === 'english') {
      const p = await loadProgress()
      if (!p || p.date !== d) return DID_ANY
      return didKey('english', { letter: todayL({ ...p, seq: p.seq ?? ORDER }).toUpperCase() })
    }
    if (subject === 'math') {
      const p = await getKV<{ day?: string; n?: number } | null>('lesson:math', null)
      return p?.day === d ? didKey('math', { n: p.n }) : DID_ANY
    }
    return didKey('chinese')
  } catch {
    return DID_ANY
  }
}
