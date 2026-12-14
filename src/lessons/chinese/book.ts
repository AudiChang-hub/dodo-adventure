// 家長填的「這週課本的字」（T-174 A3，設計稿第四節、第十一節第 4 題）：選填，最多 8 個。
// 有填、而且有字形資料的字，找一樣的字優先拿來當要找的字（./steps.ts）。這是覺察，不是認字：一樣不念、不問是什麼字（ZH-6）。
// 這個檔不 import 任何東西：家長區（screens/parent）用它整理輸入，不會把字形資料、課文一起載進來。

/** 最多幾個字 */
export const BOOK_MAX = 8

const isHan = (c: string) => /[一-鿿]/.test(c)

/** 家長打的字（或存下來的陣列）→ 要用的字：只留國字、去掉重複、照輸入的順序、最多 BOOK_MAX 個 */
export function parseBook(raw: string | readonly string[] | null | undefined): string[] {
  const s = typeof raw === 'string' ? raw : (raw ?? []).join('')
  const out: string[] = []
  for (const c of s) {
    if (!isHan(c) || out.includes(c)) continue
    out.push(c)
    if (out.length >= BOOK_MAX) break
  }
  return out
}
