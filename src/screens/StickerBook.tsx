import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, type TargetAndTransition } from 'motion/react'
import { Dino } from '../art/Dino'
import { BackButton } from '../ui/Back'
import { Hand, HandArt } from '../games/Demo'
import { ArtSticker, Sticker } from '../ui/StickerArt'
import { useTaps } from '../ui/tap'
import { album, onAchieve, type OwnedSticker } from '../lib/achievements'
import { getBoard, logVisit, setBoard, useBoard } from '../lib/sticker-play'
import { go } from '../lib/nav'
import { LESSONS, SUBJECTS, type Subject } from '../lessons'
import { hasLine } from '../content/lines'
import type { Speaker } from '../content/lines'
import { stickerBridge, stickerZh } from '../content/lines-stickers'
import { artOf } from '../content/sticker-art'
import { zhClipReady } from '../lib/words'
import { say, sfx } from '../lib/audio'
import { HomeIcon } from '../games/Shell'
import { BOARD_PEEK, newestFirst, reactionOf, tiltOf, type Move, type Reaction } from './sticker-book'
import {
  DRAG_SLOP_PX,
  SCENES,
  STICKER_W,
  dropOf,
  freshOf,
  markKnown,
  newVisit,
  onScene,
  place,
  pocketGesture,
  pocketOf,
  showScene,
  toScene,
  unplace,
  visitMetrics,
  type SceneId,
} from './sticker-play'
import { SceneArt } from './StickerScenes'
import './stickers.css'

/**
 * 貼紙本（T-132，2026-11-11 家長：「要有貼紙本，這樣才可以回頭去看現在自己有哪些貼紙了」）。首頁牆上的貼紙板點進去。
 *
 * 有貼紙時是「貼貼樂」（T-187，家長 2026-12-15 同意，T-181 設計稿第五節 S1、第六節第 4 題）：
 * - 上面一張場景大圖（恐龍谷、馬路、海邊、天空、花園，左邊的小圖點一下就換；全部一開始就有，不解鎖、不累積，準則 FB-6）。
 * - 下面一排是他的貼紙口袋：還沒貼的貼紙都在這裡，一張都不少（screens/sticker-play.ts 的 pocketOf）。新拿到的排最前面、亮一下。
 * - 貼上去：口袋裡的貼紙往上拖到場景上放開；或點一下拿起來、再點場景上的哪裡（準則 TOUCH-2：拖曳也一定能用點的）。
 * - 貼上去的可以再拖著移動；拖回口袋就拿下來。拖到一半放手、拖到場景外面放手：回到原來的地方，什麼都不會壞。
 * - 點場景上的貼紙：照 T-139 的反應換著動、念名字（恐龍踩踩、車子開一小段……），三下一輪。
 * - 位置存在這台平板（lib/sticker-play.ts），下次打開還在；離開時記一筆「待多久、貼了幾張」給之後看資料。
 * - 拖曳的座標：拖著的那一張畫在 document.body 上（createPortal，position: fixed），中心就在手指下面；
 *   放開時用場景「當下」的 getBoundingClientRect() 換算，不受容器縮放、transform、捲動影響（T-178 積木對不準是這一類）。
 * - 一次只認一根手指：拖著一張時，第二根手指、手掌都不會拿起別張（準則 TOUCH-3）。
 * - 返回鍵點一下回首頁（NAV-1）。
 *
 * 還沒有貼紙：照舊是三張虛線剪影＋三堂課的門（T-135、T-141），豆豆帶他去玩。
 */

// 貼紙本的內容只在拿到新貼紙時才變：快照存起來給 useSyncExternalStore（每次 render 都 new 陣列會一直重畫）
let snap: OwnedSticker[] | null = null
onAchieve(() => {
  snap = null
})
const read = () => (snap ??= newestFirst(album()))

/** 他有的貼紙，最新的在最前面 */
export const useStickers = () => useSyncExternalStore(onAchieve, read)

/** 還沒有貼紙時的剪影：三種孩子最熟的主角（只是外框，不代表他會拿到哪一張） */
const GHOSTS = [
  { art: 't-rex', seed: 11, tilt: -7 },
  { art: 'sauropod', seed: 23, tilt: 4 },
  { art: 'dragon', seed: 37, tilt: -2 },
]

/** 空的貼紙本：說過一句之後這段時間內再點，只動畫面不重講（連點、手掌壓不會一直打斷豆豆） */
const POKE_TALK_MS = 2600
/** 示範（T-140、T-141）：手指出現後多久點下去、點完多久變成輕輕點著等他 */
const DEMO_TAP_MS = 750
const DEMO_OUT_MS = 1200
/** 空的貼紙本：門上的手指等多久收起來 */
const DEMO_WAIT_MS = 5000
/** 從豆豆腳下走到門前的腳印數 */
const STEPS = 4

/** 三堂課的門的顏色（跟首頁 screens/Home.tsx 的 TINT 一樣） */
const TINT: Record<Speaker, { door: string; deep: string; glass: string }> = {
  dodo: { door: '#8FCBAA', deep: '#5FA883', glass: '#E3F2E9' },
  momo: { door: '#A3C4E4', deep: '#6F9CC8', glass: '#E6EFF8' },
  bobo: { door: '#F0B088', deep: '#D38A5E', glass: '#FBE8DA' },
}

/** 場景的中文名字（給大人、讀螢幕的 aria-label；孩子聽的是英文 stk.scene.*） */
const SCENE_ZH: Record<SceneId, string> = { dino: '恐龍谷', road: '馬路', beach: '海邊', sky: '天空', garden: '花園' }

export function StickerBook() {
  const list = useStickers()
  return list.length ? <StickerPlay list={list} /> : <EmptyBook />
}

/** 還沒有貼紙的貼紙本（T-135、T-141）：剪影＋三堂課的門，豆豆帶他去玩 */
function EmptyBook() {
  // 被點了：n 是第幾下（每一下動畫重播一次），g 是點到哪一張灰貼紙（-1：空白處或豆豆，三張一起跳）
  const [poke, setPoke] = useState({ n: 0, g: -1 })
  const talked = useRef(-Infinity)
  const tap = useTaps()
  // 示範的手指指著豆豆的門
  const [goHand, setGoHand] = useState(0)
  const timers = useRef<number[]>([])

  useEffect(() => {
    let alive = true
    const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms))
    void say('stk.book.empty', 'stk.book.go').then(() => {
      if (!alive) return
      setGoHand(1)
      later(DEMO_TAP_MS, () => setGoHand(2))
      later(DEMO_TAP_MS + DEMO_OUT_MS + DEMO_WAIT_MS, () => setGoHand(0))
    })
    return () => {
      alive = false
      timers.current.forEach(clearTimeout)
    }
  }, [])

  /** 點哪裡都有回應（動一下＋豆豆說「去玩」，門跳一下）。不寫任何資料 */
  const nudge = (g: number) => {
    sfx.pop()
    setPoke((p) => ({ n: p.n + 1, g }))
    const now = performance.now()
    if (now - talked.current < POKE_TALK_MS) return
    talked.current = now
    void say(`stk.book.poke.${poke.n % 2}`)
  }

  return (
    <div className="screen sticker-book is-empty">
      <div className="sb-back">
        <BackButton label="回首頁">
          <HomeIcon />
        </BackButton>
      </div>
      <motion.div
        key={poke.n}
        className="sb-host"
        aria-hidden="true"
        animate={poke.n ? { y: [0, -26, 0, -8, 0], rotate: [0, -6, 0] } : {}}
        transition={{ duration: 0.75, ease: 'easeOut' }}
        {...tap('dodo', () => nudge(-1))}
      >
        <Dino who="dodo" mood="happy" size="100%" />
      </motion.div>
      <motion.section className="sb-album" aria-label="貼紙本" initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 140, damping: 20 }}>
        <span className="sb-rings" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
        <EmptyPage poke={poke} onPoke={nudge} hand={goHand} />
      </motion.section>
    </div>
  )
}

// ── 貼貼樂 ───────────────────────────────────────────────────

/** 一進來的那句說完多久，示範的手指把口袋裡的第一張拖到場景上（只在還沒貼過任何一張時） */
const DEMO_IN_MS = 300
/** 示範的手指：從口袋到場景要多久 */
const DEMO_MOVE_MS = 1500
/** 示範做完，他都沒碰：再示範一次（最多一次） */
const DEMO_AGAIN_MS = 7000
/** 貼上去、放回口袋、點空白處的那句話：說過以後這段時間內不再說（只有聲音和動畫） */
const TALK_GAP_MS = 4000
/** 點口袋拿起來的那句（Now tap a spot!）：連點時這段時間內只說一次 */
const HELD_TALK_MS = 2500
/** 離開時待不到這麼久的（連點進出、開發模式 StrictMode 的假卸載）不記紀錄 */
const MIN_VISIT_MS = 500

/** 正在按著的那一根手指：按在口袋（from pocket）、場景上的貼紙（scene）、場景空白處（bg）；mode 是現在在做什麼 */
interface Press {
  id: number
  key: string | null
  from: 'pocket' | 'scene' | 'bg'
  x0: number
  y0: number
  mode: 'press' | 'drag' | 'scroll'
  /** 口袋開始捲的時候的 scrollLeft */
  scroll0: number
}

/** 拖著的那一張：畫面上的位置（clientX／clientY）、寬度（px，跟場景上一樣大） */
interface Drag {
  key: string
  from: 'pocket' | 'scene'
  x: number
  y: number
  w: number
}

function StickerPlay({ list }: { list: OwnedSticker[] }) {
  const board = useBoard()
  const scene = board.scene
  const byKey = new Map(list.map((s) => [s.key, s]))
  const pocket = pocketOf(list, board)
  const here = onScene(board, scene).filter((p) => byKey.has(p.key))

  const root = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<HTMLDivElement>(null)
  const pocketRef = useRef<HTMLDivElement>(null)
  const sceneTap = useTaps()

  // 一進來時新拿到的（只算這一次打開；一進來就記成看過，下次不再亮）
  const [fresh] = useState(() => freshOf(list, getBoard()))
  const [held, setHeld] = useState<string | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  // 點場景上的貼紙：每一張點了幾下（三下一輪的反應）
  const [taps, setTaps] = useState<Record<string, number>>({})
  // 剛貼上去的那一張：彈一下
  const [just, setJust] = useState<{ key: string; n: number } | null>(null)
  // 點場景空白處（手上沒有貼紙）：那裡一圈波紋、口袋跳一下
  const [ripple, setRipple] = useState<{ x: number; y: number; n: number } | null>(null)
  const [nudge, setNudge] = useState(0)
  // 豆豆跟著跳一下（貼上去一張）
  const [hop, setHop] = useState(0)
  // 示範的手指：口袋 → 場景（位置是 root 裡的 px）
  const [demo, setDemo] = useState<{ n: number; from: { x: number; y: number }; to: { x: number; y: number }; key: string } | null>(null)

  const press = useRef<Press | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const heldRef = useRef(held)
  heldRef.current = held
  const touched = useRef(false)
  const talked = useRef(-Infinity)
  const heldTalk = useRef(-Infinity)
  const stuckN = useRef(0)
  const timers = useRef<number[]>([])
  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms))
  const visit = useRef(newVisit(scene))
  const t0 = useRef(performance.now())

  /** 這句話：TALK_GAP_MS 內說過就不說（只有聲音和動畫，不一直打斷） */
  const chat = (key: string) => {
    const now = performance.now()
    if (now - talked.current < TALK_GAP_MS) return
    talked.current = now
    void say(key)
  }

  /** 示範：手指按著口袋裡的第一張，把它（淡淡的一張）拖到場景中間，再收起來。他一碰畫面就停 */
  const runDemo = () => {
    const r = root.current?.getBoundingClientRect()
    const first = pocketRef.current?.querySelector<HTMLElement>('[data-pocket]')
    const sc = sceneRef.current?.getBoundingClientRect()
    if (!r || !first || !sc || touched.current) return
    const f = first.getBoundingClientRect()
    setDemo((d) => ({
      n: (d?.n ?? 0) + 1,
      key: first.dataset.pocket!,
      from: { x: f.left + f.width / 2 - r.left, y: f.top + f.height / 2 - r.top },
      to: { x: sc.left + sc.width * 0.42 - r.left, y: sc.top + sc.height * 0.55 - r.top },
    }))
    later(DEMO_MOVE_MS + 900, () => setDemo(null))
  }

  useEffect(() => {
    let alive = true
    const b = getBoard()
    // 一進來口袋裡的都看過了（新拿到的這一次亮著，下次不亮）
    setBoard(markKnown(b, list.map((s) => s.key)))
    const first = !b.placed.length && pocket.length > 0
    void say(fresh.size ? 'stk.play.new' : first ? 'stk.play.hi' : 'stk.play.more').then(() => {
      if (!alive || !first) return
      later(DEMO_IN_MS, runDemo)
      later(DEMO_IN_MS + DEMO_MOVE_MS + DEMO_AGAIN_MS, () => {
        if (!getBoard().placed.length) runDemo()
      })
    })
    // 這一趟的紀錄：離開（或 App 被關掉）時寫一筆
    let logged = false
    const flush = () => {
      if (logged) return
      const ms = performance.now() - t0.current
      if (ms < MIN_VISIT_MS) return
      logged = true
      void logVisit(getBoard().scene, ms, visitMetrics(visit.current, ms, getBoard(), list.length))
    }
    window.addEventListener('pagehide', flush)
    return () => {
      alive = false
      timers.current.forEach(clearTimeout)
      window.removeEventListener('pagehide', flush)
      flush()
    }
    // 進來做一次就好
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── 手指 ──
  /** 手指按下去（口袋、場景都在這裡收）。已經有一根手指在按著：這一根不算（TOUCH-3） */
  const down = (e: PointerEvent, from: Press['from'], key: string | null) => {
    touched.current = true
    if (demo) setDemo(null)
    if (press.current || !e.isPrimary) return
    press.current = { id: e.pointerId, key, from, x0: e.clientX, y0: e.clientY, mode: 'press', scroll0: pocketRef.current?.scrollLeft ?? 0 }
  }

  /** 拿起來：拖著的那一張出現在手指下面，原本的位置空出來 */
  const lift = (p: Press, x: number, y: number) => {
    const sc = sceneRef.current?.getBoundingClientRect()
    if (!p.key || !sc) return
    p.mode = 'drag'
    const d: Drag = { key: p.key, from: p.from === 'pocket' ? 'pocket' : 'scene', x, y, w: sc.width * STICKER_W }
    dragRef.current = d
    setDrag(d)
    setHeld(null)
    sfx.tap()
  }

  /** 放開：照放開的地方決定（screens/sticker-play.ts 的 dropOf） */
  const drop = (x: number, y: number) => {
    const d = dragRef.current
    dragRef.current = null
    setDrag(null)
    const sc = sceneRef.current?.getBoundingClientRect()
    if (!d || !sc) return
    const where = dropOf(x, y, sc, pocketRef.current?.getBoundingClientRect() ?? null)
    if (where === 'scene') return stick(d.key, x, y, d.from)
    if (where === 'pocket' && d.from === 'scene') {
      setBoard(unplace(getBoard(), d.key))
      visit.current.removed++
      sfx.whoosh()
      chat('stk.play.pocket')
      return
    }
    // 拖到一半放手、拖到外面：回到原來的地方
    visit.current.dropped++
    sfx.gentle()
  }

  /** 貼在手指放開（或點下去）的地方 */
  const stick = (key: string, x: number, y: number, from: 'pocket' | 'scene') => {
    const sc = sceneRef.current?.getBoundingClientRect()
    if (!sc) return
    const at = toScene(x, y, sc)
    setBoard(place(getBoard(), key, getBoard().scene, at.x, at.y))
    setJust((j) => ({ key, n: (j?.n ?? 0) + 1 }))
    setHeld(null)
    sfx.pop()
    if (from === 'pocket') {
      setHop((h) => h + 1)
      visit.current.placed++
      chat(`stk.play.stuck.${stuckN.current++ % 3}`)
    } else visit.current.moved++
  }

  const move = (e: globalThis.PointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    const dx = e.clientX - p.x0
    const dy = e.clientY - p.y0
    if (p.mode === 'press') {
      if (p.from === 'pocket') {
        const g = pocketGesture(dx, dy)
        if (g === 'lift') lift(p, e.clientX, e.clientY)
        else if (g === 'scroll') p.mode = 'scroll'
      } else if (p.from === 'scene' && Math.hypot(dx, dy) > DRAG_SLOP_PX) lift(p, e.clientX, e.clientY)
    }
    if (p.mode === 'scroll' && pocketRef.current) pocketRef.current.scrollLeft = p.scroll0 - dx
    if (p.mode === 'drag' && dragRef.current) {
      const d = { ...dragRef.current, x: e.clientX, y: e.clientY }
      dragRef.current = d
      setDrag(d)
    }
  }

  const up = (e: globalThis.PointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    press.current = null
    if (p.mode === 'drag') return drop(e.clientX, e.clientY)
    if (p.mode !== 'press' || Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > DRAG_SLOP_PX * 4) return
    // 點一下
    const h = heldRef.current
    if (p.from === 'pocket' && p.key) {
      sfx.tap()
      if (h === p.key) return setHeld(null)
      setHeld(p.key)
      // 拿起來了要告訴他下一步：不跟「貼上去」那幾句共用間隔，只擋連點
      const now = performance.now()
      if (now - heldTalk.current > HELD_TALK_MS) {
        heldTalk.current = now
        talked.current = now
        void say('stk.play.held')
      }
      return
    }
    // 手上有拿起來的貼紙：點場景上的哪裡（空白處、別張貼紙上都算）就貼在那裡
    if (h) {
      const sc = sceneRef.current?.getBoundingClientRect()
      if (sc && dropOf(e.clientX, e.clientY, sc, null) === 'scene') return stick(h, e.clientX, e.clientY, 'pocket')
    }
    if (p.from === 'scene' && p.key) {
      const key = p.key
      visit.current.taps++
      setTaps((t) => ({ ...t, [key]: (t[key] ?? 0) + 1 }))
      return
    }
    // 點空白處：那裡一圈波紋；口袋裡還有貼紙就請他去拿
    const sc = sceneRef.current?.getBoundingClientRect()
    if (!sc) return
    sfx.pop()
    const at = toScene(e.clientX, e.clientY, sc)
    setRipple((r) => ({ x: at.x, y: at.y, n: (r?.n ?? 0) + 1 }))
    if (pocketOf(list, getBoard()).length) {
      setNudge((n) => n + 1)
      chat('stk.play.grab')
    }
  }

  /** 手指被系統接走（多指手勢、來電）：拖著的回到原來的地方 */
  const cancel = (e: globalThis.PointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    press.current = null
    if (p.mode === 'drag') {
      dragRef.current = null
      setDrag(null)
      visit.current.dropped++
    }
  }

  // 手指的移動、放開在整個視窗收：拖出場景、拖到按鈕上放開都收得到。處理函式每次 render 換新的，視窗上只掛一次
  const hands = useRef({ move, up, cancel })
  hands.current = { move, up, cancel }
  useEffect(() => {
    const m = (e: globalThis.PointerEvent) => hands.current.move(e)
    const u = (e: globalThis.PointerEvent) => hands.current.up(e)
    const c = (e: globalThis.PointerEvent) => hands.current.cancel(e)
    window.addEventListener('pointermove', m)
    window.addEventListener('pointerup', u)
    window.addEventListener('pointercancel', c)
    return () => {
      window.removeEventListener('pointermove', m)
      window.removeEventListener('pointerup', u)
      window.removeEventListener('pointercancel', c)
    }
  }, [])

  /** 換場景：記住這一頁、念場景的名字。手上拿著的貼紙還拿著 */
  const pick = (s: SceneId) => {
    sfx.tap()
    visit.current.scenes.add(s)
    setBoard(showScene(getBoard(), s))
    void say(`stk.scene.${s}`)
  }

  const heldDef = held ? byKey.get(held) : undefined
  const dragDef = drag ? byKey.get(drag.key) : undefined

  return (
    <div ref={root} className="screen sticker-book sticker-play" data-scene={scene} data-held={held ?? undefined} data-dragging={drag ? drag.key : undefined}>
      <div className="sb-back">
        <BackButton label="回首頁">
          <HomeIcon />
        </BackButton>
      </div>

      {/* 豆豆坐在口袋旁邊陪他貼：貼上去一張就跟著跳一下（不收點） */}
      <motion.div key={`hop-${hop}`} className="sb-host" aria-hidden="true" animate={hop ? { y: [0, -24, 0, -8, 0], rotate: [0, -5, 4, 0] } : {}} transition={{ duration: 0.7, ease: 'easeOut' }}>
        <Dino who="dodo" mood={hop ? 'cheer' : 'happy'} size="100%" />
      </motion.div>

      {/* 換場景：右邊一排小圖，點一下就換（全部一開始就有） */}
      <nav className="sp-scenes" aria-label="場景">
        {SCENES.map((s) => (
          <button key={s} className={`sp-thumb${s === scene ? ' is-on' : ''}`} data-scene-pick={s} aria-label={SCENE_ZH[s]} aria-pressed={s === scene} {...sceneTap(`scene-${s}`, () => pick(s))}>
            <SceneArt scene={s} uid={`t-${s}`} />
          </button>
        ))}
      </nav>

      {/* 場景大圖：貼紙貼在這裡。整張收手指（貼紙、空白處都在這裡分） */}
      <div className="sp-stage">
        <div
          ref={sceneRef}
          className={`sp-scene${held ? ' is-waiting' : ''}`}
          data-sticker-scene={scene}
          aria-label={SCENE_ZH[scene]}
          onPointerDown={(e) => {
            const k = (e.target as Element).closest<HTMLElement>('[data-placed]')?.dataset.placed ?? null
            down(e, k ? 'scene' : 'bg', k)
          }}
        >
          <AnimatePresence initial={false}>
            <motion.div key={scene} className="sp-scene-art" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
              <SceneArt scene={scene} uid="main" />
            </motion.div>
          </AnimatePresence>
          {here.map((p) => (
            <PlacedSticker key={p.key} s={byKey.get(p.key)!} x={p.x} y={p.y} z={p.z} hidden={drag?.key === p.key} taps={taps[p.key] ?? 0} just={just?.key === p.key ? just.n : 0} />
          ))}
          {ripple && <motion.span key={ripple.n} className="sp-ripple" aria-hidden="true" style={{ left: `${ripple.x * 100}%`, top: `${ripple.y * 100}%` }} initial={{ scale: 0.3, opacity: 0.9 }} animate={{ scale: 1.4, opacity: 0 }} transition={{ duration: 0.6, ease: 'easeOut' }} />}
        </div>
      </div>

      {/* 口袋：還沒貼的貼紙，左右滑看更多；往上拖或點一下拿起來 */}
      <motion.div
        key={`pocket-${nudge}`}
        className="sp-pocket"
        aria-label="貼紙口袋"
        animate={nudge ? { y: [0, -10, 0, -4, 0] } : {}}
        transition={{ duration: 0.55, ease: 'easeOut' }}
      >
        <div
          ref={pocketRef}
          className={`sp-pocket-row${pocket.length ? '' : ' is-empty'}`}
          onPointerDown={(e) => {
            const k = (e.target as Element).closest<HTMLElement>('[data-pocket]')?.dataset.pocket ?? null
            if (k) down(e, 'pocket', k)
          }}
        >
          {pocket.map((s, i) => (
            <PocketItem key={s.key} s={s} i={i} held={held === s.key} lifted={drag?.key === s.key} fresh={fresh.has(s.key)} />
          ))}
          {!pocket.length && <span className="sp-pocket-hole" aria-hidden="true" />}
        </div>
      </motion.div>

      {/* 拿起來的那一張的名字給大人看（讀螢幕）；孩子看的是口袋裡那張浮起來 */}
      <p className="sr-only" aria-live="polite">
        {heldDef ? `拿著：${heldDef.def.zh}` : ''}
      </p>

      {/* 示範：手指按著口袋裡的第一張，拖到場景上 */}
      <AnimatePresence>
        {demo && byKey.get(demo.key) && (
          <motion.span
            key={demo.n}
            className="sp-demo"
            aria-hidden="true"
            data-demo="1"
            initial={{ x: demo.from.x, y: demo.from.y, opacity: 0 }}
            animate={{ x: [demo.from.x, demo.from.x, demo.to.x], y: [demo.from.y, demo.from.y - 30, demo.to.y], opacity: [0, 1, 1] }}
            exit={{ opacity: 0, transition: { duration: 0.3 } }}
            transition={{ duration: DEMO_MOVE_MS / 1000, times: [0, 0.25, 1], ease: 'easeInOut' }}
          >
            <span className="sp-demo-sticker" style={{ width: (sceneRef.current?.getBoundingClientRect().width ?? 900) * STICKER_W }}>
              <Sticker def={byKey.get(demo.key)!.def} />
            </span>
            <svg className="sp-demo-hand" viewBox="0 0 64 86">
              <HandArt cuff="#F2C9A8" />
            </svg>
          </motion.span>
        )}
      </AnimatePresence>

      {/* 拖著的那一張：畫在 body 上，中心在手指下面（不受任何容器的縮放、transform 影響） */}
      {drag &&
        dragDef &&
        createPortal(
          <span className="sp-ghost" aria-hidden="true" data-ghost={drag.key} style={{ left: drag.x, top: drag.y, width: drag.w, '--tilt': `${tiltOf(drag.key)}deg` } as CSSProperties}>
            <Sticker def={dragDef.def} />
          </span>,
          document.body,
        )}
    </div>
  )
}

/** 口袋裡的一張：拿起來（點了）的浮起來、正在拖的留一個淡淡的位置、新拿到的有一圈暖光（一次，不閃） */
function PocketItem({ s, i, held, lifted, fresh }: { s: OwnedSticker; i: number; held: boolean; lifted: boolean; fresh: boolean }) {
  return (
    <motion.button
      type="button"
      className={`sp-pocket-item${held ? ' is-held' : ''}${lifted ? ' is-lifted' : ''}${fresh ? ' is-fresh' : ''}`}
      data-pocket={s.key}
      data-ts={s.ts}
      aria-label={s.def.zh}
      aria-pressed={held}
      style={{ '--tilt': `${tiltOf(s.key)}deg` } as CSSProperties}
      initial={{ scale: fresh ? 0.5 : 0.8, opacity: 0 }}
      animate={fresh ? { scale: [0.5, 1.12, 1], opacity: 1 } : { scale: 1, opacity: 1 }}
      transition={{ duration: fresh ? 0.7 : 0.3, delay: Math.min(i, 8) * 0.04 }}
    >
      <span className="sp-pocket-sticker">
        <Sticker def={s.def} />
      </span>
    </motion.button>
  )
}

/** 場景上的一張：位置是場景的比例（中心點）。點了照 reactionOf 換著動、念名字；剛貼上去彈一下 */
function PlacedSticker({ s, x, y, z, hidden, taps, just }: { s: OwnedSticker; x: number; y: number; z: number; hidden: boolean; taps: number; just: number }) {
  const [play, setPlay] = useState<{ k: number; r: Reaction | null }>({ k: 0, r: null })
  const art = s.def.art
  const cat = art ? artOf(art)?.cat : undefined
  useEffect(() => {
    if (!taps) return
    const r = reactionOf(cat, taps - 1)
    MOVE_SFX[r.move]()
    setPlay((p) => ({ k: p.k + 1, r }))
    const keys = voiceOf(s, r)
    if (keys.length) void say(...keys)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taps])
  const now = play.r
  return (
    <span
      className={`sp-placed${hidden ? ' is-lifted' : ''}`}
      data-placed={s.key}
      data-x={x.toFixed(4)}
      data-y={y.toFixed(4)}
      data-move={now?.move}
      role="img"
      aria-label={s.def.zh}
      style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${STICKER_W * 100}%`, zIndex: 2 + z, '--tilt': `${tiltOf(s.key)}deg` } as CSSProperties}
    >
      <motion.span key={`j${just}`} className="sp-placed-in" initial={just ? { scale: 1.18 } : false} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 16 }}>
        {play.k > 0 && <motion.span key={`r${play.k}`} className="sb-ring" aria-hidden="true" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: [0.7, 1.32], opacity: [0, 0.8, 0] }} transition={{ duration: 0.65, ease: 'easeOut' }} />}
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
        <motion.span key={play.k} className="sb-sticker" animate={now ? MOVES[now.move].a : {}} transition={{ duration: now ? MOVES[now.move].dur : 0, ease: 'easeInOut' }}>
          <Sticker def={s.def} />
        </motion.span>
      </motion.span>
    </span>
  )
}

/**
 * 還沒有貼紙的那一頁：上面三張灰色剪影，下面三堂課的門。
 * 剪影那一層整頁都收點（點在剪影上或空白處都算），按下去那一下記住是哪一張剪影：
 * 點到的那一張晃一下＋一圈暖光；點空白處（或點豆豆）三張依序跳一下，門也跟著跳。
 * 門在剪影那一層的旁邊（不是裡面）：點門不會被當成點空白處。
 */
function EmptyPage({ poke, onPoke, hand }: { poke: { n: number; g: number }; onPoke: (g: number) => void; hand: number }) {
  const tap = useTaps()
  const hit = useRef(-1)
  const h = tap('page', () => onPoke(hit.current))
  const open = (s: Subject) => {
    sfx.pop()
    go({ name: 'lesson', subject: s })
  }
  return (
    <div className="sb-empty" data-empty="" data-nudge={poke.n}>
      <div
        className="sb-page"
        {...h}
        onPointerDown={(e: PointerEvent) => {
          hit.current = Number((e.target as Element).closest<HTMLElement>('[data-ghost]')?.dataset.ghost ?? -1)
          h.onPointerDown(e)
        }}
      >
        <div className="sb-ghosts">
          {GHOSTS.map((g, i) => {
            const me = poke.n > 0 && (poke.g === i || poke.g < 0)
            return (
              <motion.span
                key={g.art}
                className="sb-ghost"
                data-ghost={i}
                style={{ rotate: `${g.tilt}deg` }}
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.2 + i * 0.12 }}
              >
                {me && poke.g === i && <motion.span key={`r${poke.n}`} className="sb-ring" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: [0.7, 1.28], opacity: [0, 0.8, 0] }} transition={{ duration: 0.65, ease: 'easeOut' }} />}
                <motion.span
                  key={me ? poke.n : 0}
                  className="sb-ghost-art"
                  animate={me ? (poke.g === i ? { rotate: [0, -12, 10, -6, 3, 0], scale: [1, 1.1, 1] } : { y: [0, -18, 0, -5, 0] }) : {}}
                  transition={{ duration: poke.g === i ? 0.7 : 0.6, ease: 'easeInOut', delay: me && poke.g < 0 ? i * 0.09 : 0 }}
                >
                  <ArtSticker art={g.art} seed={g.seed} ghost />
                </motion.span>
              </motion.span>
            )
          })}
        </div>
      </div>

      {/* 去玩：豆豆的腳印從他腳下一路走到門前（左 → 右），接著是三堂課的門；被點一下腳印再走一次、門跳一下 */}
      <div className="sb-go">
        <span className="sb-trail" aria-hidden="true">
          {Array.from({ length: STEPS }, (_, i) => (
            <motion.span
              key={`${poke.n}-${i}`}
              className="sb-step"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: [0, 0.95, 0.4], scale: [0.6, 1.1, 1] }}
              transition={{ duration: 0.9, delay: (poke.n ? 0.1 : 2.2) + i * 0.16, ease: 'easeOut' }}
            >
              <Foot />
            </motion.span>
          ))}
        </span>
        <div className="sb-go-row">
          {SUBJECTS.map((s, i) => {
            const d = LESSONS[s]
            const t = TINT[d.host]
            return (
              <motion.button
                key={s}
                className="sb-door"
                data-go={s}
                aria-label={d.title}
                style={{ '--door': t.door, '--door-deep': t.deep, '--glass': t.glass } as CSSProperties}
                initial={{ y: 30, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 160, damping: 17, delay: 0.5 + i * 0.1 }}
                {...tap(`go-${s}`, () => open(s))}
              >
                <motion.span
                  key={poke.n}
                  className="sb-door-arch"
                  animate={poke.n ? { y: [0, -16, 0, -5, 0] } : {}}
                  transition={{ duration: 0.6, ease: 'easeOut', delay: 0.35 + i * 0.09 }}
                >
                  <span className="sb-door-glass">
                    <Dino who={d.host} mood="idle" size="100%" flip={i === 2} />
                  </span>
                </motion.span>
                {/* 示範的手指指著豆豆的門（說話的是豆豆） */}
                <AnimatePresence>
                  {i === 0 && hand > 0 && (
                    <span className="sb-hand" aria-hidden="true">
                      <Hand x={58} y={58} tap={hand - 1} beckon={hand > 1} size="46%" cuff="#F2C9A8" />
                    </span>
                  )}
                </AnimatePresence>
              </motion.button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** 豆豆的腳印（三趾）：顏色跟紙上的線一樣淡 */
function Foot() {
  return (
    <svg viewBox="0 0 40 44" width="100%" aria-hidden="true">
      <ellipse cx="20" cy="30" rx="11" ry="12" fill="currentColor" />
      <ellipse cx="8" cy="12" rx="4.6" ry="6.5" transform="rotate(-22 8 12)" fill="currentColor" />
      <ellipse cx="20" cy="7" rx="4.6" ry="6.5" fill="currentColor" />
      <ellipse cx="32" cy="12" rx="4.6" ry="6.5" transform="rotate(22 32 12)" fill="currentColor" />
    </svg>
  )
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
  if (r.voice === 'act') {
    const cat = art ? artOf(art)?.cat : undefined
    return cat && hasLine(`stk.act.${cat}`) ? [`stk.act.${cat}`] : []
  }
  const keys = s.def.lines.filter(hasLine)
  const zh = stickerZh(art)
  if (art && zh && keys.length && hasLine(stickerBridge(art)) && zhClipReady(zh)) keys.push(stickerBridge(art))
  return keys
}

/** 首頁牆上的貼紙板裡面：最新的幾張貼紙疊成一小把（最新的在中間、最上面；還沒有就是一張虛線的剪影） */
export function BoardStickers() {
  const list = useStickers()
  const peek = list.slice(0, BOARD_PEEK)
  if (!peek.length)
    return (
      <span className="sbd-stk is-ghost">
        <ArtSticker art={GHOSTS[0].art} seed={GHOSTS[0].seed} ghost />
      </span>
    )
  return (
    <>
      {peek.map((s, i) => (
        <span key={s.key} className="sbd-stk" style={{ '--tilt': `${tiltOf(s.key) * 1.6}deg`, zIndex: BOARD_PEEK - i, order: i === 0 ? 1 : i === 1 ? 0 : 2 } as CSSProperties}>
          <Sticker def={s.def} />
        </span>
      ))}
    </>
  )
}
