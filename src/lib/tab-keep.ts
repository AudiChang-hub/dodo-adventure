// 整份存的學習資料（achieve、pals）怎麼寫進平板（T-207）：先跟最新的存檔合在一起（tab-merge.ts）再寫，兩個分頁不會互相蓋掉。
import { RESET_MARK, getKV, updateKV } from './db'

// ── 重置之後還開著的舊分頁 ───────────────────────────────────
/** 這個分頁打開時的重置記號（沒重置過是 undefined） */
let mark: unknown
let opened = false
/** 別的分頁重置過了：這個分頁手上的都是重置以前的，不能再寫 */
let old = false

/** 重新載入：畫面、課程、今天的蛋都換成重置之後的。載入之前這個分頁不再寫貼紙和陪伴 */
function leaveOld() {
  if (old) return
  old = true
  location.reload()
}

/** 讀學習資料之前先叫：第一次記下記號，之後看有沒有變。false：重置過了，正在重新載入，不要用讀到的 */
export async function sameReset(): Promise<boolean> {
  const now = await getKV<unknown>(RESET_MARK, undefined)
  if (!opened) {
    opened = true
    mark = now
  }
  if (now !== mark) leaveOld()
  return !old
}

/**
 * 讀最新的、改、寫回去（同一個交易，跟 updateKV 一樣），但重置以前就開著的分頁不寫（T-211）：
 * 記號在寫的那個交易裡再看一次，寫之前那一瞬間才重置的也擋得住。回傳還是不是同一次重置（false：沒寫，正在重新載入）
 */
export async function updateSame(key: string, fn: (disk: unknown) => unknown): Promise<boolean> {
  if (!(await sameReset())) return false
  let ok = true
  await updateKV(key, (disk, now) => {
    ok = now === mark
    return ok ? fn(disk) : undefined
  })
  if (!ok) leaveOld()
  return ok
}

interface Kept<T> {
  key: string
  /** 這個分頁記憶體裡的那一份 */
  get: () => T
  /** 換成合好的（另一個分頁有新的東西） */
  set: (v: T) => void
  /** 平板上還沒有的時候 */
  empty: () => T
  /** 平板上那一份的樣子；認不得、還沒有存過是 null */
  parse: (disk: unknown) => T | null
  /** 比 base 多的就是 mine 自己改的，加到 disk 上；沒有別人寫過就原封不動回傳 mine */
  merge: (base: T, mine: T, disk: T) => T
  /** 之後不會再被改到的一份 */
  copy: (v: T) => T
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

export function keep<T>({ key, get, set, empty, parse, merge, copy }: Kept<T>) {
  /** 上次跟平板上的存檔對齊時的那一份 */
  let base = copy(get())
  return {
    /** 剛從平板讀進來 */
    synced: (v: T = get()) => void (base = copy(v)),
    base: () => base,
    /**
     * 存。記憶體和 base 都等真的寫進去了才換：寫入失敗就兩個都不動，下次再存會從頭合一次，
     * 對方的星星、次數不會加兩遍。
     * 別的分頁重置過了：這個分頁的全部不要（這一下操作也不算），換成最新的，不寫。
     */
    async save() {
      // 等重新載入的空檔：剛才那一下不算
      if (old) return set(copy(base))
      let mine!: T
      let next!: T
      let gone: { disk: T } | null = null as { disk: T } | null
      await updateKV(key, (raw, now) => {
        const disk = parse(raw)
        if (now !== mark) {
          gone = { disk: disk ?? empty() }
          return undefined
        }
        mine = copy(get())
        next = disk ? merge(base, mine, disk) : mine
        return next
      })
      if (gone) {
        base = copy(gone.disk)
        set(gone.disk)
        leaveOld()
        return
      }
      base = copy(next)
      if (next === mine) return
      // 寫的時候這個分頁又改了：那幾樣留著（下一次存會寫進去）
      const now = get()
      set(same(now, mine) ? copy(next) : merge(mine, now, copy(next)))
    },
  }
}
