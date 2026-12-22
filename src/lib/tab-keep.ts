// 整份存的學習資料（achieve、pals）怎麼寫進平板（T-207）：先跟最新的存檔合在一起（tab-merge.ts）再寫，兩個分頁不會互相蓋掉。
import { updateKV } from './db'

interface Kept<T> {
  key: string
  /** 這個分頁記憶體裡的那一份 */
  get: () => T
  /** 換成合好的（另一個分頁有新的東西） */
  set: (v: T) => void
  /** 平板上那一份的樣子；認不得、還沒有存過是 null */
  parse: (disk: unknown) => T | null
  /** 比 base 多的就是 mine 自己改的，加到 disk 上；沒有別人寫過就原封不動回傳 mine */
  merge: (base: T, mine: T, disk: T) => T
  /** 之後不會再被改到的一份 */
  copy: (v: T) => T
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

export function keep<T>({ key, get, set, parse, merge, copy }: Kept<T>) {
  /** 上次跟平板上的存檔對齊時的那一份 */
  let base = copy(get())
  return {
    /** 剛從平板讀進來 */
    synced: (v: T = get()) => void (base = copy(v)),
    base: () => base,
    /**
     * 存。記憶體和 base 都等真的寫進去了才換：寫入失敗就兩個都不動，下次再存會從頭合一次，
     * 對方的星星、次數不會加兩遍。
     */
    async save() {
      let mine!: T
      let next!: T
      await updateKV(key, (raw) => {
        const disk = parse(raw)
        mine = copy(get())
        next = disk ? merge(base, mine, disk) : mine
        return next
      })
      base = copy(next)
      if (next === mine) return
      // 寫的時候這個分頁又改了：那幾樣留著（下一次存會寫進去）
      const now = get()
      set(same(now, mine) ? copy(next) : merge(mine, now, copy(next)))
    },
  }
}
