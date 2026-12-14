// 「看得到自己學會了什麼」（T-174 A3，設計稿 2-6 小驚喜）：一個概念剛變成新熟練（lib/concept.ts）的那一堂，下課前亮一下。
// 上課前記下已經熟練的，下課時再算一次，多出來的就是今天剛學會的。不累積、不換東西、不是獎品。
import { db, type Attempt } from './db'
import { collect, conceptState } from './concept'

/** 純函式：這些作答裡，概念（前綴 prefixes）已經熟練的 */
export function masteredOf(attempts: readonly Attempt[], prefixes: readonly string[]): Set<string> {
  const { evidence, touched } = collect(attempts)
  const out = new Set<string>()
  for (const c of evidence.keys()) {
    if (!prefixes.some((p) => c.startsWith(p))) continue
    if (conceptState(c, evidence.get(c) ?? [], touched.get(c) ?? []).state === 'mastered') out.add(c)
  }
  return out
}

/** 讀資料庫：這一科（station）現在熟練的概念；讀不到就當沒有（不會亮） */
export async function masteredNow(station: Attempt['station'], prefixes: readonly string[]): Promise<Set<string>> {
  try {
    return masteredOf(await db.attempts.where('station').equals(station).toArray(), prefixes)
  } catch {
    return new Set()
  }
}

/** 今天剛學會的（之前沒有、現在有）；一次只亮一個：今天的那一個優先 */
export function justMastered(before: ReadonlySet<string>, after: ReadonlySet<string>, prefer?: string): string | null {
  const fresh = [...after].filter((c) => !before.has(c))
  if (!fresh.length) return null
  return prefer && fresh.includes(prefer) ? prefer : fresh[0]
}
