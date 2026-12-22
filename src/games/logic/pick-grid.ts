// 遊戲角選玩法的分類和排法（T-160 起；2026-11-17 分成 4 類）：純函式，scripts/test-logic-pick.ts 直接測；畫面在 ./index.tsx，樣子在 ./corner.css。
import type { LogicGame } from '../../lib/nav'

export type PickGroupId = 'count' | 'think' | 'look' | 'talk'

/**
 * 遊戲角一次 4 張（T-171「少而精」；家長 2026-12-22 第 8、9 題，T-205）。這是上線時的四張，2×2：
 * 積木、挖化石、畫路開車、消防車救援。上線兩週後每兩週自動換下最少玩的一張（下面的 nextCorner），所以畫面上看 corner-rota.ts 的 loadCorner()，不是直接用這一份。
 * T-171、T-179 拿掉的舊遊戲（賽跑棋、串珠珠、拼圖…）程式和進度留著，不放進輪替；下面的 PICK_GROUPS、groupLayout 是 T-160 的 16 張分類排法，留著之後要放回來時用。
 */
export const CORNER_GAMES = ['blocks', 'fossil', 'drive', 'fire'] as const satisfies readonly LogicGame[]
/** 參加輪替的全部：四張在角落，其他的休息（程式、等級、紀錄都留著，會輪回來） */
export const CORNER_POOL = [...CORNER_GAMES, 'maze', 'memory'] as const satisfies readonly LogicGame[]
export type CornerGame = (typeof CORNER_POOL)[number]
/** 大改版以前就在遊戲角的：輪回來不說 Something new!（只有真的第一次出現的才說） */
export const CORNER_KNOWN: readonly CornerGame[] = ['maze', 'memory', 'blocks', 'fossil']

/** 每兩週換一張；上線（第一次打開）的兩週內不換 */
export const ROTA_DAYS = 14
/** 遊戲角現在的樣子（kv corner.rota） */
export interface CornerRota {
  games: CornerGame[]
  /** 上次換的那一天；第一次是上線那一天 */
  since: string
  /** 每一張從哪天開始休息的（上線就休息的沒有，當成休息最久） */
  rested: Partial<Record<CornerGame, string>>
}
const dayNo = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000
const inPool = (g: unknown): g is CornerGame => (CORNER_POOL as readonly unknown[]).includes(g)

/** 存檔讀回來：少了、重複了、不認得的補好（永遠剛好四張） */
export function normalizeRota(raw: unknown, day: string): CornerRota {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<CornerRota>
  const since = typeof r.since === 'string' && Number.isFinite(dayNo(r.since)) ? r.since : day
  const games = [...new Set(Array.isArray(r.games) ? r.games.filter(inPool) : [])]
  for (const g of CORNER_POOL) if (games.length < CORNER_GAMES.length && !games.includes(g)) games.push(g)
  return { games: games.slice(0, CORNER_GAMES.length), since, rested: r.rested && typeof r.rested === 'object' ? { ...r.rested } : {} }
}

/**
 * 今天要不要換（純函式）：滿兩週就把最近兩週最少玩的那張換下來，換休息最久的上去，放在同一格。釘住的不換。
 * counts：最近兩週每個遊戲選了幾次（作答紀錄）。一樣少的換排在前面的（通常放比較久）。
 */
export function nextCorner(r: CornerRota, day: string, counts: Partial<Record<string, number>>, pin: string | null = null): CornerRota {
  // 平板的日期往回調過：從今天重新算，不會永遠等不到
  if (dayNo(day) < dayNo(r.since)) return { ...r, since: day }
  if (dayNo(day) - dayNo(r.since) < ROTA_DAYS) return r
  const n = (g: string) => counts[g] ?? 0
  const down = r.games.filter((g) => g !== pin).reduce((a, g) => (n(g) < n(a) ? g : a))
  const rest = CORNER_POOL.filter((g) => !r.games.includes(g))
  const up = rest.reduce((a, g) => ((r.rested[g] ?? '') < (r.rested[a] ?? '') ? g : a))
  const { [up]: _, ...rested } = r.rested
  return { games: r.games.map((g) => (g === down ? up : g)), since: day, rested: { ...rested, [down]: day } }
}
/** 下次換的日期（家長區顯示） */
export const nextSwapDay = (r: CornerRota) => new Date((dayNo(r.since) + ROTA_DAYS) * 86_400_000).toISOString().slice(0, 10)

/** 選單上看過哪幾張（T-184 G3，kv）：有新的遊戲放上來，第一次看到時豆豆說 Something new!、手指一下那張 */
export const CORNER_SEEN_KEY = 'corner.seen'

/**
 * 這次要指哪一張新的（純函式）：seen 是之前看過的；還沒記過（null，這個功能第一次跑）不指，只記下現在的。
 * 一次只指一張（第一張新的），其他新的一樣記成看過。輪回來的（CORNER_KNOWN、看過的）不指。
 */
export function newCornerGame(seen: readonly string[] | null, games: readonly CornerGame[] = CORNER_GAMES): CornerGame | null {
  if (!seen) return null
  return games.find((g) => !seen.includes(g) && !CORNER_KNOWN.includes(g)) ?? null
}

/**
 * 遊戲角選單幾張排幾欄（T-186）：不留空格、卡片盡量大。平板橫向：3 張以內一排；4 張 2×2；5、6 張兩排各 3 張（最後一排置中）。
 * 手機直式（只要求不跑版）：3 張以內一欄，4 張以上兩欄。./index.tsx 把它當 CSS 變數給 logic.css。
 */
export function cornerLayout(n: number): { cols: number; rows: number; pcols: number; prows: number } {
  const cols = n <= 3 ? Math.max(1, n) : n === 4 ? 2 : 3
  const pcols = n <= 3 ? 1 : 2
  return { cols, rows: Math.ceil(n / cols), pcols, prows: Math.ceil(n / pcols) }
}

/**
 * 選單的 4 類（家長 2026-11-17：16 張要好找）。孩子不識字，分類只靠底色和標頭的圖示；名字只給家長看（小字）。
 * 一張遊戲只在一類；順序就是畫面上的順序。新遊戲要放進其中一類，scripts/test-logic-pick.ts 會檢查。
 * T-186 的挖恐龍化石是遊戲角的新遊戲，只在 CORNER_GAMES，不放進這套 16 張的舊分類（放了卡片會小於 2.5 公分）。
 */
export const PICK_GROUPS: readonly { id: PickGroupId; label: string; games: readonly LogicGame[] }[] = [
  { id: 'count', label: '數一數', games: ['picnic', 'drum', 'race', 'hide'] },
  { id: 'think', label: '動動腦', games: ['sort', 'pattern', 'puzzle', 'maze', 'blocks', 'seesaw'] },
  { id: 'look', label: '看仔細', games: ['memory', 'shadow', 'where'] },
  { id: 'talk', label: '聽和說', games: ['feel', 'order', 'listen'] },
]

/** 排版的固定尺寸（px），corner.css 用同樣的數字：卡片間距 ≥ 0.6 cm（TOUCH-1）、色塊內距、標頭高、色塊之間 */
export const PICK_GAP = 28
export const PANEL_PAD = 12
export const PANEL_HEAD = 36
export const PANEL_GAP = 18
/** 卡片寬：高 = 6：5 */
export const CARD_RATIO = 1.2
/** 平板橫向 1200×786 的選單區：寬 1200 − 左右各 36；高是返回鍵那排以下到最下緣 2 cm 以上（628 − 88） */
export const TABLET_BOX = { w: 1128, h: 540 }

export type PickLayout = {
  /** 每一排放哪幾類（PICK_GROUPS 的序號） */
  rows: number[][]
  /** 每一類平板橫的欄數 */
  cols: number[]
  /** 每一類手機直的欄數 */
  pcols: number[]
  /** 照 box 算出來的卡片寬、高，整個選單的寬、高（px） */
  card: { w: number; h: number }
  size: { w: number; h: number }
  /** 給 corner.css 的變數：卡片寬 = min(每一排 (100cqw − wk)/wc, (100cqh − hk)/hs × 6/5) */
  vars: Record<string, string | number>
}

/** 一排（幾類並排）在寬度上的固定佔用（間距、內距）和卡片欄數 */
function rowWidth(cols: number[]): { k: number; c: number } {
  const c = cols.reduce((a, b) => a + b, 0)
  return { k: PICK_GAP * (c - cols.length) + 2 * PANEL_PAD * cols.length + PANEL_GAP * (cols.length - 1), c }
}

/**
 * 平板橫的：各類照順序分成幾排、每類幾欄，挑卡片最大的排法（一頁放下、不捲動）。
 * 手機直的：一類一塊由上往下排（可以捲），4 張排 2×2，其他最多 3 欄。
 */
export function groupLayout(sizes: readonly number[], box: { w: number; h: number } = TABLET_BOX): PickLayout {
  const n = sizes.length
  let best: { rows: number[][]; cols: number[]; w: number } | null = null
  // 各類怎麼分排：相鄰的才放同一排（順序不變）
  for (let mask = 0; mask < 1 << Math.max(0, n - 1); mask++) {
    const rows: number[][] = [[]]
    for (let i = 0; i < n; i++) {
      rows[rows.length - 1].push(i)
      if (i < n - 1 && mask & (1 << i)) rows.push([])
    }
    // 每一類的欄數：1～張數
    const cols = sizes.map(() => 1)
    const step = (): boolean => {
      for (let i = 0; i < n; i++) {
        if (cols[i] < sizes[i]) {
          cols[i]++
          return true
        }
        cols[i] = 1
      }
      return false
    }
    do {
      const tall = rows.map((r) => Math.max(...r.map((g) => Math.ceil(sizes[g] / cols[g]))))
      const hk = tall.reduce((a, t) => a + PICK_GAP * (t - 1) + 2 * PANEL_PAD + PANEL_HEAD, 0) + PANEL_GAP * (rows.length - 1)
      const hs = tall.reduce((a, t) => a + t, 0)
      let w = ((box.h - hk) / hs) * CARD_RATIO
      for (const r of rows) {
        const { k, c } = rowWidth(r.map((g) => cols[g]))
        w = Math.min(w, (box.w - k) / c)
      }
      // 一樣大的話：空格少的、排數少的
      const holes = (cs: number[]) => cs.reduce((a, c, i) => a + c * Math.ceil(sizes[i] / c) - sizes[i], 0)
      if (!best || w > best.w + 0.01 || (Math.abs(w - best.w) <= 0.01 && (holes(cols) < holes(best.cols) || (holes(cols) === holes(best.cols) && rows.length < best.rows.length))))
        best = { rows: rows.map((r) => [...r]), cols: [...cols], w }
    } while (step())
  }
  const { rows, cols } = best ?? { rows: [], cols: [] }
  const w = Math.floor(best?.w ?? 0)
  const h = w / CARD_RATIO
  const tall = rows.map((r) => Math.max(...r.map((g) => Math.ceil(sizes[g] / cols[g]))))
  const hk = tall.reduce((a, t) => a + PICK_GAP * (t - 1) + 2 * PANEL_PAD + PANEL_HEAD, 0) + PANEL_GAP * (rows.length - 1)
  const hs = tall.reduce((a, t) => a + t, 0)
  const vars: Record<string, string | number> = { '--hk': `${hk}px`, '--hs': hs }
  rows.forEach((r, i) => {
    const { k, c } = rowWidth(r.map((g) => cols[g]))
    vars[`--wk${i + 1}`] = `${k}px`
    vars[`--wc${i + 1}`] = c
  })
  const size = {
    w: Math.max(0, ...rows.map((r) => { const { k, c } = rowWidth(r.map((g) => cols[g])); return k + c * w })),
    h: hk + hs * h,
  }
  const pcols = sizes.map((s) => (s === 4 ? 2 : Math.min(3, s)))
  return { rows, cols, pcols, card: { w, h }, size, vars }
}
