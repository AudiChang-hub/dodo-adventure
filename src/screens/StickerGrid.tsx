import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion, type TargetAndTransition } from 'motion/react'
import { Hand } from '../games/Demo'
import { useLive } from '../games/logic/kit'
import { PalSticker } from '../ui/PalSticker'
import { useTaps } from '../ui/tap'
import { album, onAchieve, type OwnedSticker } from '../lib/achievements'
import { hasLine } from '../content/lines'
import { stickerBridge, stickerZh } from '../content/lines-stickers'
import { artOf } from '../content/sticker-art'
import { FX_CYCLE_MS } from '../content/sticker-fx'
import { zhClipReady } from '../lib/words'
import { say, sfx } from '../lib/audio'
import { palSeed, personaOf } from '../lib/pals'
import { getPal } from '../lib/pals-store'
import { freshSince, newestFirst, nextToShow, palReactionOf, tiltOf, trayOf, type Move, type Reaction } from './sticker-book'
import './stickers.css'

/**
 * 全部貼紙（朋友）的格子（T-132、T-201；T-203 起就是首頁的主畫面，screens/friends/FriendGrid.tsx 放進首頁）。
 * 家長 2026-12-22：他只喜歡貼紙本，而且喜歡「一打開就看到所有貼紙」。
 * - 他拿到的每一張都在，最新的在最前面（左上角），像貼在一本有活頁圈的本子上。
 *   上一次打開以後才拿到的（包括剛剛孵出來的）彈出來、一圈暖光亮兩下（「上一次看到的最新那張」記在這台平板的 localStorage，SEEN_KEY）。
 * - 點一張永遠是純玩：每一類有自己的小動作（恐龍踩踩、車子開、動物跳…），豆豆念它的名字，有中文音檔的詞念單字三明治（獅子 → Lion.）。
 *   同一張再點換一個反應：轉一圈＋狀聲詞（Vroom, vroom!），再點是不說話的亮晶晶（T-139，sticker-book.ts 的 reactionOf）。
 * - 朋友會長大（T-206）：格子裡看得出寶寶、小朋友、大朋友（ui/PalSticker.tsx）；越大反應越多（palReactionOf）。
 *   平常不動，點了才做牠那一類的動作（只有特別貼紙會一直動）。
 * - 點下去有累積（T-141、T-143）：這一趟點過的角上有一顆小星星（只在畫面上，不寫資料）；亮光跟著他走，永遠在下一張還沒點過的上面，
 *   隔幾秒輕輕彈一下；他點了別張，手指 2.5 秒後回到亮的那張等他，照著點過兩次就不再回來；照著點了噴出一圈大星星。
 *   星星盒：每點一張新的，一顆星星飛進去、叮一聲一格比一格高；5 格滿了大家一起跳、豆豆說 Hooray，清空再來一輪。
 * - 首頁還有今天的蛋、今天的朋友要他先看到：lead 是 false 的時候（今天的朋友還沒認識完）不亮、手指也不過來，
 *   他自己碰了格子才開始亮。
 * - 會動的特別貼紙（T-191，存檔 fx:1）在格子裡照常會動，減少動態時不動（ui/sticker-fx.css）。
 *
 * 貼貼樂（T-187）2026-12-22 取消：以前存在平板 kv 的 stickerPlay 不遷移、也不主動刪（重置學習進度時跟其他 kv 一起清掉）；
 * 家長區照舊顯示以前的 sticker-play 作答紀錄。貼紙本自己的畫面、空的貼紙本（T-203）跟著舊首頁一起拿掉。
 */

// 只在拿到新貼紙時才變：快照存起來給 useSyncExternalStore（每次 render 都 new 陣列會一直重畫）
let snap: OwnedSticker[] | null = null
onAchieve(() => {
  snap = null
})
const read = () => (snap ??= newestFirst(album()))

/** 他有的貼紙，最新的在最前面 */
export const useStickers = () => useSyncExternalStore(onAchieve, read)

/**
 * 「新拿到的」（T-201）：上一次打開時看到的最新那一張是什麼時候拿到的（ms）。只存在這台平板，不上傳、不是個資。
 * 讀不到（第一次、localStorage 不能用、壞值）是 null：這一次全部當成看過，不亮。
 * 重置學習進度不清它：重置後一張都沒有，之後拿到的時間都比它晚，照樣算新的。
 */
const SEEN_KEY = 'dodo.stickerBook.seen'
function readSeen(): number | null {
  try {
    const v = localStorage.getItem(SEEN_KEY)
    const n = v == null ? NaN : Number(v)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}
function writeSeen(ts: number) {
  try {
    localStorage.setItem(SEEN_KEY, String(ts))
  } catch {
    /* 記不住就下次再亮一次，不影響畫面 */
  }
}

/** 示範（T-140、T-141）：手指出現後多久點下去、點完多久變成輕輕點著等他 */
const DEMO_TAP_MS = 750
const DEMO_OUT_MS = 1200
/** 格子：介紹句說完多久手指出現 */
const GRID_DEMO_IN_MS = 250
/**
 * T-143（盲測 9231aa6：亮的那張他一直沒去點，點了 10 下說「一直點都不知道要幹嘛」）：
 * 他點了別張，手指過這麼久就回到亮的那一張、一直輕輕點著等他（不說話，不蓋過他點的那張）；
 * 他照著點了亮的那一張這麼多次，就是懂了，手指不再回來（亮光和晃動還在）
 */
const LEAD_BACK_MS = 2500
const LEAD_UNTIL = 2
/** 星星從貼紙飛進星星盒要多久（毫秒） */
const FLY_MS = 650

/** 示範的手指：0 沒有、1 過來、2 點下去、3 輕輕點著等他（不算示範中） */
type HandPhase = 0 | 1 | 2 | 3

/** 飛進星星盒的星星：從那一張貼紙的中間飛到第 slot 格（座標是格子這一層裡的） */
interface Flight {
  id: number
  from: { x: number; y: number }
  to: { x: number; y: number }
}

export interface StickerGridProps {
  list: OwnedSticker[]
  /** 亮下一張、手指會回來等他。false：首頁還有今天的蛋或朋友要先看到，他自己碰了格子才開始亮 */
  lead: boolean
  /** 變成 true 的那一次：示範的手指過來點亮的那一張（招呼說完才給；他已經自己點了就不示範） */
  demo?: boolean
  /** 他點了一張（示範的不算） */
  onPoke?: (s: OwnedSticker) => void
  /** 疊在這一張右下角的東西（朋友圖鑑的「一起玩」小拼圖） */
  corner?: (s: OwnedSticker) => ReactNode
  /** 偶爾的小事件（T-206 第五節 #8）：他沒在碰的時候，兩位朋友互相打招呼、或一位打噴嚏。不說話、不集、很少出現 */
  events?: boolean
}

export function StickerGrid({ list, lead, demo: showDemo = false, onPoke, corner, events = false }: StickerGridProps) {
  const root = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)

  // T-201：上一次打開以後才拿到的（包括剛剛孵出來的）：這一次彈出來、亮一下；看到就記成看過，下次不再亮。
  // 沒有記錄（第一次）：現在有的都當成看過
  const [since] = useState(() => readSeen() ?? list.reduce((t, s) => Math.max(t, s.ts), 0))
  const fresh = freshSince(list, since)
  // 這一趟點過的貼紙（只在畫面上，不寫資料）；亮光、示範都跟著「下一張還沒點過的」
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set())
  const [touched, setTouched] = useState(false)
  const target = lead || touched ? nextToShow(list, seen) : null
  // 星星盒（T-143）：每點一張新的亮一格，滿了慶祝、清空再來一輪；cleared 是清空時點過幾張
  const [cleared, setCleared] = useState(-1)
  const tray = trayOf(seen.size, list.length, cleared)
  const [flights, setFlights] = useState<Flight[]>([])
  // 示範的手指在哪一張、第幾個動作；demo.n 每加 1，那一張就照第一下的樣子動一次
  const [hand, setHand] = useState<{ key: string | null; p: HandPhase }>({ key: null, p: 0 })
  const [demo, setDemo] = useState<{ key: string | null; n: number }>({ key: null, n: 0 })
  // 星星盒滿了，大家一起跳
  const [cheer, setCheer] = useState(0)

  const followed = useRef(0)
  const timers = useRef<number[]>([])
  const targetRef = useRef(target)
  targetRef.current = target
  const handRef = useRef(hand)
  handRef.current = hand
  const leadRef = useRef(lead)
  leadRef.current = lead

  // 離開首頁的那一刻就停：畫面還在淡出的時候，示範、歡呼不能在下一個畫面出聲
  const live = useLive()
  const at = (ms: number, fn: () => void) => window.setTimeout(() => live.current && fn(), ms)
  const later = (ms: number, fn: () => void) => timers.current.push(at(ms, fn))
  // 點貼紙的回饋（星星飛、歡呼、叮叮）：他碰格子也不收，離開畫面才收
  const fxTimers = useRef<number[]>([])
  const fx = (ms: number, fn: () => void) => fxTimers.current.push(at(ms, fn))
  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }

  /** 示範一次：手指過來 → 點下去（那一張動、念名字）→ 一直輕輕點著等他（他一碰格子才收） */
  const runDemo = () => {
    const key = targetRef.current
    if (!key) return
    clearTimers()
    setHand({ key, p: 1 })
    later(DEMO_TAP_MS, () => {
      setHand({ key, p: 2 })
      setDemo((d) => ({ key, n: d.n + 1 }))
    })
    later(DEMO_TAP_MS + DEMO_OUT_MS, () => setHand({ key, p: 3 }))
  }

  // 看過了：記下最新那一張的時間，下次打開它就不亮了。剛孵出來的在最前面：捲回最上面看得到
  const newest = list[0]?.key
  const first = useRef(newest)
  useEffect(() => {
    writeSeen(Math.max(readSeen() ?? 0, ...list.map((s) => s.ts)))
    if (first.current === newest) return
    first.current = newest
    scroll.current?.scrollTo({ top: 0 })
    // 只看最新的那一張換了沒
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest])

  // 招呼說完，手指才過來（不跟豆豆搶）；他已經自己點了就不示範，手指等一下會自己回到亮的那張
  useEffect(() => {
    if (showDemo && !touched) later(GRID_DEMO_IN_MS, runDemo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDemo])

  useEffect(
    () => () => {
      clearTimers()
      fxTimers.current.forEach(clearTimeout)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // 偶爾的小事件：這一次打開首頁有沒有、哪兩位，一開始就決定；他一直在點就不插隊
  const [event, setEvent] = useState<{ keys: string[]; kind: 'greet' | 'sneeze' } | null>(null)
  const quietAt = useRef(0)
  useEffect(() => {
    if (!events || Math.random() >= EVENT_CHANCE) return
    const row = list.slice(0, 10)
    if (row.length < 2) return
    const i = Math.floor(Math.random() * (row.length - 1))
    const kind = Math.random() < 0.5 ? 'greet' : 'sneeze'
    const wait = EVENT_MIN_MS + Math.random() * EVENT_SPAN_MS
    const id = window.setTimeout(() => {
      if (performance.now() - quietAt.current < 4000) return
      setEvent({ keys: kind === 'greet' ? [row[i].key, row[i + 1].key] : [row[i].key], kind })
    }, wait)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events])

  /**
   * 孩子碰了格子（點、捲、手掌壓都算）：示範的手指馬上收起來；過一下手指回到（那時候）亮的那一張，輕輕點著等他，不說話。
   * 他照著點過亮的那張 LEAD_UNTIL 次就不再回來；今天的朋友還沒認識完（lead 是 false）手指不過來
   */
  const grab = () => {
    quietAt.current = performance.now()
    setTouched(true)
    clearTimers()
    if (handRef.current.p) setHand({ key: null, p: 0 })
    later(LEAD_BACK_MS, () => {
      const key = targetRef.current
      if (key && leadRef.current && followed.current < LEAD_UNTIL) setHand({ key, p: 3 })
    })
  }

  /**
   * 孩子自己點了一張（lit：點的是亮的那一張）：記號、亮光往下走；
   * 新的一張：一顆星星從它飛進星星盒，叮一聲一格比一格高；星星盒滿了大家一起跳、豆豆說 Hooray，再清空來一輪
   */
  const onTap = (s: OwnedSticker, lit: boolean) => {
    const { key } = s
    onPoke?.(s)
    if (lit) followed.current++
    if (seen.has(key)) return
    const next = new Set(seen).add(key)
    setSeen(next)
    const t = trayOf(next.size, list.length, cleared)
    // 星星從貼紙飛進那一格
    const box = root.current?.getBoundingClientRect()
    const from = root.current?.querySelector(`[data-sticker="${CSS.escape(key)}"]`)?.getBoundingClientRect()
    const to = root.current?.querySelectorAll('.sb-tray-slot')[t.filled - 1]?.getBoundingClientRect()
    // 手機直式沒有星星盒（藏起來了）：不飛
    if (box && from && to?.width) {
      const id = performance.now()
      const mid = (r: DOMRect) => ({ x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top })
      setFlights((f) => [...f, { id, from: mid(from), to: mid(to) }])
      fx(FLY_MS + 50, () => setFlights((f) => f.filter((x) => x.id !== id)))
    }
    fx(FLY_MS, () => sfx.chime(Math.min(9, t.filled * 2)))
    if (t.full) {
      // 讓這一張自己的名字先念完再歡呼，歡呼完星星盒清空（全部都點過了就留著滿滿的）
      fx(1600, () => {
        setCheer((c) => c + 1)
        sfx.milestone()
        void say('stk.book.all')
      })
      if (next.size < list.length) fx(4200, () => setCleared(next.size))
    }
  }

  return (
    <div ref={root} className="sb-root" data-cheer={cheer || undefined}>
      {/* 星星盒（T-143）：每點一張新的貼紙飛進一顆星，滿了慶祝、清空再來。在首頁左欄最下面一排（friends.css） */}
      {tray.size > 0 && (
        <div className={`sb-tray${tray.full ? ' is-full' : ''}`} data-round={tray.round} aria-hidden="true">
          {Array.from({ length: tray.size }, (_, i) => (
            <span key={`${tray.round}-${i}`} className={`sb-tray-slot${i < tray.filled ? ' is-on' : ''}`}>
              <AnimatePresence>
                {i < tray.filled && (
                  <motion.span
                    className="sb-tray-star"
                    initial={{ scale: 0, rotate: -60 }}
                    animate={tray.full ? { scale: [1, 1.3, 1], rotate: [0, 15, 0] } : { scale: 1, rotate: 0 }}
                    transition={tray.full ? { duration: 0.7, delay: 1.6 + i * 0.08 } : { type: 'spring', stiffness: 380, damping: 13, delay: FLY_MS / 1000 - 0.08 }}
                  >
                    <StarIcon />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
          ))}
        </div>
      )}
      {flights.map((f) => (
        <motion.span
          key={f.id}
          className="sb-fly"
          aria-hidden="true"
          initial={{ x: f.from.x, y: f.from.y, scale: 0.4, opacity: 0 }}
          animate={{ x: [f.from.x, (f.from.x + f.to.x) / 2, f.to.x], y: [f.from.y, Math.min(f.from.y, f.to.y) - 90, f.to.y], scale: [0.4, 1.5, 1], opacity: [0, 1, 1] }}
          transition={{ duration: FLY_MS / 1000, ease: 'easeInOut' }}
        >
          <StarIcon />
        </motion.span>
      ))}

      <motion.section className="sb-album" aria-label="我的朋友" initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 140, damping: 20 }}>
        <span className="sb-rings" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
        {/* 給大人看的小字：孩子看朋友就好 */}
        <p className="sb-count" aria-hidden="true">
          朋友<b>{list.length}</b>位
        </p>
        <div ref={scroll} className="sb-scroll" onPointerDownCapture={grab}>
          <ul className="sb-grid">
            {list.map((s, i) => (
              <Item
                key={s.key}
                s={s}
                i={i}
                onTap={(lit) => onTap(s, lit)}
                seen={seen.has(s.key)}
                glow={s.key === target}
                fresh={fresh.has(s.key)}
                hand={hand.key === s.key ? hand.p : 0}
                demo={demo.key === s.key ? demo.n : 0}
                cheer={cheer}
                corner={corner?.(s)}
                event={event && event.keys.includes(s.key) ? (event.kind === 'sneeze' ? 'sneeze' : event.keys[0] === s.key ? 'greetL' : 'greetR') : undefined}
              />
            ))}
          </ul>
        </div>
      </motion.section>
    </div>
  )
}

/** 照著點了亮的那一張：十顆大一點的星星噴得更遠（T-143） */
const BURST = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 - Math.PI / 2
  return { x: Math.cos(a) * 140, y: Math.sin(a) * 140, d: (i % 2) * 0.05 }
})

/** 星星（星星盒、飛進去的那一顆） */
function StarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="100%" aria-hidden="true">
      <path d="M12 2.6l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.4l-5.4 2.9 1.1-6.1L3.2 9l6.1-.8z" fill="currentColor" strokeLinejoin="round" />
    </svg>
  )
}

/** 一張貼紙：點了照 palReactionOf 換著動、念名字或狀聲詞。手指按下、放開就算（ui/tap.ts），滑動捲動不算點 */
interface ItemProps {
  s: OwnedSticker
  i: number
  /** 孩子自己點了（不是示範）；lit 是點的時候它是亮的那一張 */
  onTap: (lit: boolean) => void
  /** 這一趟點過了：角上一顆小星星（T-141） */
  seen?: boolean
  /** 下一張還沒點過的：亮起來（T-140、T-141），點了就換下一張亮 */
  glow?: boolean
  /** 上一次打開以後才拿到的（T-201）：一進來彈出來、一圈暖光亮兩下 */
  fresh?: boolean
  /** 示範的手指：0 沒有、1 過來、2 點下去、3 輕輕點著等他 */
  hand?: number
  /** 示範點了幾下：每加 1 就照第一下的樣子動、念名字一次（不算進孩子自己的三下一輪） */
  demo?: number
  /** 全部點過一次的慶祝：每加 1 大家依序跳一下（不說話，豆豆說 Hooray） */
  cheer?: number
  corner?: ReactNode
  /** 偶爾的小事件：跟左右邊的朋友打招呼、打噴嚏（只動一次、不說話） */
  event?: 'greetL' | 'greetR' | 'sneeze'
}

function Item({ s, i, onTap, seen, glow, fresh, hand = 0, demo = 0, cheer = 0, corner, event }: ItemProps) {
  // 孩子自己點了幾下（幾下一輪看長多大，sticker-book.ts 的 palReactionOf）
  const [n, setN] = useState(0)
  // 正在播的反應：k 每次加 1 重播一次（孩子點的、示範點的都算）
  const [play, setPlay] = useState<{ k: number; r: Reaction | null; delay?: number }>({ k: 0, r: null })
  // 照著點了亮的那一張（T-143）：多一圈大星星往外噴，跟點別張不一樣
  const [popN, setPopN] = useState(0)
  const tap = useTaps()
  const art = s.def.art
  const cat = art ? artOf(art)?.cat : undefined
  const now = play.r
  // 念名字的那一下：牠那一類的動作做一輪（眨眼、冒煙…，T-191），做完停下來（平常不動，MOTION-2）
  const [acting, setActing] = useState(false)
  const actT = useRef(0)
  useEffect(() => () => clearTimeout(actT.current), [])
  const react = (r: Reaction) => {
    MOVE_SFX[r.move]()
    clearTimeout(actT.current)
    setActing(r.voice === 'name')
    if (r.voice === 'name') actT.current = window.setTimeout(() => setActing(false), FX_CYCLE_MS)
    setPlay((p) => ({ k: p.k + 1, r }))
    const keys = voiceOf(s, r)
    if (keys.length) void say(...keys)
  }
  const pop = () => {
    onTap(!!glow)
    if (glow) setPopN((x) => x + 1)
    react(palReactionOf(cat, n, getPal(s.key).shownStage))
    setN((x) => x + 1)
  }
  // 示範的手指點下去：照孩子點第一下的樣子動、念名字（他跟著點，會得到一樣的回應）
  useEffect(() => {
    if (demo) react(palReactionOf(cat, 0, getPal(s.key).shownStage))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo])
  // 慶祝：從第一張開始依序跳一下（跳的聲音由格子統一放一次）
  useEffect(() => {
    if (cheer) setPlay((p) => ({ k: p.k + 1, r: { move: 'bounce', voice: 'none' }, delay: Math.min(i, 15) * 0.06 }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cheer])
  return (
    <li className={`sb-slot${seen ? ' is-seen' : ''}${glow ? ' is-target' : ''}${fresh ? ' is-fresh' : ''}`} style={{ '--tilt': `${tiltOf(s.key)}deg` } as CSSProperties}>
      {glow && <span className="sb-new" aria-hidden="true" />}
      {fresh && <span className="sb-glint" aria-hidden="true" />}
      <motion.button
        className="sb-item"
        data-sticker={s.key}
        data-ts={s.ts}
        data-fresh={fresh ? '1' : undefined}
        data-move={now?.move}
        // 示範中只標手指過來、點下去那一下（T-141：以前示範完還一直標著，探針把整段都當成示範中）
        data-demo={hand === 1 || hand === 2 ? '1' : undefined}
        data-demos={demo || undefined}
        data-pop={popN || undefined}
        aria-label={s.def.zh}
        initial={{ scale: fresh ? 0.5 : 0.6, opacity: 0 }}
        animate={fresh ? { scale: [0.5, 1.14, 1], opacity: 1 } : { scale: 1, opacity: 1 }}
        transition={fresh ? { duration: 0.7, delay: 0.2 + Math.min(i, 15) * 0.03 } : { type: 'spring', stiffness: 300, damping: 20, delay: 0.15 + Math.min(i, 15) * 0.03 }}
        {...tap(s.key, pop)}
      >
        {play.k > 0 && <motion.span key={`r${play.k}`} className="sb-ring" aria-hidden="true" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: [0.7, 1.32], opacity: [0, 0.8, 0] }} transition={{ duration: 0.65, ease: 'easeOut', delay: play.delay ?? 0 }} />}
        {now?.move === 'sparkle' &&
          SPARKS.map((p, k) => (
            <motion.span
              key={`${play.k}-${k}`}
              className="sb-spark"
              aria-hidden="true"
              initial={{ x: 0, y: 0, scale: 0.3, opacity: 0 }}
              animate={{ x: p.x, y: p.y, scale: [0.3, 1, 0.6], opacity: [0, 1, 0], rotate: 90 }}
              transition={{ duration: 0.8, delay: p.d, ease: 'easeOut' }}
            />
          ))}
        {popN > 0 &&
          BURST.map((p, k) => (
            <motion.span
              key={`p${popN}-${k}`}
              className="sb-spark is-big"
              aria-hidden="true"
              initial={{ x: 0, y: 0, scale: 0.3, opacity: 0 }}
              animate={{ x: p.x, y: p.y, scale: [0.3, 1.3, 0.7], opacity: [0, 1, 0], rotate: 120 }}
              transition={{ duration: 0.9, delay: p.d, ease: 'easeOut' }}
            />
          ))}
        <motion.span
          key={play.k}
          className="sb-sticker"
          animate={now ? MOVES[now.move].a : {}}
          transition={{ duration: now ? MOVES[now.move].dur : 0, ease: 'easeInOut', delay: play.delay ?? 0 }}
        >
          <motion.span className="sb-event" data-event={event} animate={event ? EVENTS[event] : {}} transition={{ duration: 1.3, ease: 'easeInOut' }}>
            <PalSticker k={s.key} def={s.def} acting={acting} />
          </motion.span>
        </motion.span>
      </motion.button>
      <AnimatePresence>{corner}</AnimatePresence>
      {/* 這一趟點過了：角上一顆小星星（只在畫面上，不寫資料） */}
      <AnimatePresence>
        {seen && (
          <motion.span className="sb-seen" aria-hidden="true" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 14, delay: 0.25 }}>
            <svg viewBox="0 0 24 24" width="100%">
              <path d="M12 2.6l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.4l-5.4 2.9 1.1-6.1L3.2 9l6.1-.8z" fill="currentColor" strokeLinejoin="round" />
            </svg>
          </motion.span>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {hand > 0 && (
          <span className="sb-hand" aria-hidden="true">
            <Hand x={54} y={50} tap={hand === 1 ? 0 : 1} beckon={hand === 3} size="54%" cuff="#F2C9A8" />
          </span>
        )}
      </AnimatePresence>
    </li>
  )
}

/** 小事件多常出現（每次回首頁）、多久之後 */
const EVENT_CHANCE = 0.16
const EVENT_MIN_MS = 7000
const EVENT_SPAN_MS = 9000
/** 小事件的動作：左邊的往右靠、右邊的往左靠；打噴嚏先往後仰再往前 */
const EVENTS: Record<'greetL' | 'greetR' | 'sneeze', TargetAndTransition> = {
  greetL: { x: [0, 12, 12, 12, 0], rotate: [0, 10, 3, 10, 0] },
  greetR: { x: [0, -12, -12, -12, 0], rotate: [0, -10, -3, -10, 0] },
  sneeze: { rotate: [0, -9, -13, 15, 0], y: [0, -3, -6, 7, 0], scaleY: [1, 1.05, 1.08, 0.9, 1] },
}

/** 每一種動作（sticker-book.ts 的 Move）：只動貼紙本身，動完回到原位 */
const MOVES: Record<Move, { a: TargetAndTransition; dur: number }> = {
  stomp: { a: { y: [0, -16, 0, -10, 0], scaleY: [1, 1.06, 0.88, 1.04, 1], scaleX: [1, 0.96, 1.1, 0.98, 1], rotate: [0, -4, 4, -2, 0] }, dur: 0.8 },
  drive: { a: { x: [0, -10, 30, 30, 0], rotate: [0, -3, 2, 2, 0], y: [0, 0, -3, 0, 0] }, dur: 0.95 },
  hop: { a: { y: [0, -30, 0, -18, 0, -7, 0], scaleY: [1, 1.05, 0.92, 1.03, 0.96, 1, 1] }, dur: 0.95 },
  swim: { a: { x: [0, 12, -12, 8, 0], y: [0, -6, 0, -4, 0], rotate: [0, 10, -10, 6, 0] }, dur: 1.05 },
  flutter: { a: { rotate: [0, -12, 12, -12, 12, -5, 0], y: [0, -10, -6, -12, -4, 0, 0], scale: [1, 1.05, 1, 1.05, 1, 1, 1] }, dur: 0.85 },
  squish: { a: { scaleX: [1, 1.22, 0.88, 1.08, 0.97, 1], scaleY: [1, 0.8, 1.14, 0.94, 1.03, 1] }, dur: 0.75 },
  float: { a: { y: [0, -34, -28, -34, 0], rotate: [0, -5, 5, -3, 0] }, dur: 1.3 },
  wobble: { a: { rotate: [0, -14, 12, -9, 6, -3, 0] }, dur: 0.9 },
  bounce: { a: { scale: [1, 1.2, 0.95, 1.04, 1], rotate: [0, -9, 7, -3, 0], y: [0, -14, 0, -3, 0] }, dur: 0.7 },
  twirl: { a: { rotate: [0, 360], scale: [1, 1.18, 1], y: [0, -10, 0] }, dur: 0.85 },
  sparkle: { a: { scale: [1, 1.1, 0.97, 1] }, dur: 0.6 },
  nod: { a: { scaleY: [1, 0.9, 1.08, 0.94, 1.04, 1], y: [0, 6, -8, 3, 0, 0] }, dur: 0.8 },
  wave: { a: { rotate: [0, 12, -8, 12, -8, 0], x: [0, 6, -4, 6, -4, 0] }, dur: 1.1 },
  dance: { a: { rotate: [0, -12, 12, -12, 372, 360], x: [0, -10, 10, -10, 0, 0], scale: [1, 1.06, 1.06, 1.06, 1.12, 1] }, dur: 1.5 },
}

/** 每一種動作配的聲音（都是溫和的短音，lib/audio.ts 的 sfx） */
const MOVE_SFX: Record<Move, () => void> = {
  stomp: () => sfx.clack(),
  drive: () => sfx.toot(),
  hop: () => sfx.boing(),
  swim: () => sfx.whoosh(),
  flutter: () => sfx.tap(),
  squish: () => sfx.pop(),
  float: () => sfx.star(),
  wobble: () => sfx.boing(),
  bounce: () => sfx.pop(),
  twirl: () => sfx.whoosh(),
  nod: () => sfx.pop(),
  wave: () => sfx.chime(2),
  dance: () => [0, 2, 4, 6].forEach((i, k) => setTimeout(() => sfx.chime(i), k * 220)),
  sparkle: () => [0, 2, 4].forEach((i, k) => setTimeout(() => sfx.chime(i), k * 110)),
}

/** 亮晶晶：六顆小星星從貼紙中間往外飄 */
const SPARKS = Array.from({ length: 6 }, (_, i) => {
  const a = (i / 6) * Math.PI * 2 - Math.PI / 2
  return { x: Math.cos(a) * 96, y: Math.sin(a) * 96, d: i * 0.03 }
})

/** 一張貼紙點了要念的台詞：名字（有中文音檔的詞加單字三明治）、那一類的狀聲詞、或不說話 */
function voiceOf(s: OwnedSticker, r: Reaction): string[] {
  if (r.voice === 'none') return []
  const art = s.def.art
  const cat = art ? artOf(art)?.cat : undefined
  if (r.voice === 'squeak') return ['pal.squeak']
  if (r.voice === 'hi') return ['pal.hi']
  if (r.voice === 'call' || r.voice === 'color') {
    const p = personaOf(palSeed(s.key, s.def.seed), cat)
    return r.voice === 'color' ? [`pal.color.${p.color}`] : cat ? [`pal.call.${cat}.${p.call}`] : []
  }
  if (r.voice === 'act') {
    return cat && hasLine(`stk.act.${cat}`) ? [`stk.act.${cat}`] : []
  }
  const keys = s.def.lines.filter(hasLine)
  const zh = stickerZh(art)
  if (art && zh && keys.length && hasLine(stickerBridge(art)) && zhClipReady(zh)) keys.push(stickerBridge(art))
  return keys
}
