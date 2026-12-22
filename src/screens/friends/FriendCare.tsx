import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion, type TargetAndTransition } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { BackButton } from '../../ui/Back'
import { PalSticker } from '../../ui/PalSticker'
import { Sparkles } from '../../ui/Sparkles'
import { ANSWER_TAP, useTaps } from '../../ui/tap'
import { firstFinger } from '../../games/NotYet'
import { go, type Care } from '../../lib/nav'
import { say, sfx } from '../../lib/audio'
import { useLive } from '../../games/logic/kit'
import { logExplore } from '../../lib/explore'
import { holdBedtime } from '../../lib/session'
import { friendByKey, type OwnedSticker } from '../../lib/achievements'
import { catOfArt, menuFor, palSeed, personaOf, tasteOf, type Persona, type Taste } from '../../lib/pals'
import { getPal, setCorner, together } from '../../lib/pals-store'
import type { FoodId } from '../../content/pal-foods'
import { foodOf } from '../../content/pal-foods'
import { BedArt, CORNER_N, LampArt, QuiltArt, SleepSpot, TOYS, palHex, safeCorner, type CornerPart } from './Corner'
import '../../games/coplay.css'
import './friends.css'
import './pals-screens.css'

const HINT: Record<Care, string> = {
  feed: '請朋友吃東西：拖一樣到它嘴邊，點一下也行；每位朋友喜歡的不一樣，不喜歡也只是好笑',
  wash: '幫朋友洗澡：用手指搓出泡泡，再點蓮蓬頭沖掉',
  corner: '大朋友的床邊小角落：選床、被子、夜燈、玩具，隨時能換；晚安的時候會看到',
}

/**
 * 照顧朋友（T-206 養成設計 1-3、1-5）：餵、洗、床邊小角落。從今天的夥伴的朋友卡進來，孩子一個人就能玩。
 * 朋友只會高興：沒有飢餓、髒髒、心情；不照顧什麼事都沒有。做了算一次陪伴（同一種一天算一次），可以一直玩。
 * 作答紀錄 phase explore、skill friend:feed／friend:wash，不進熟練判斷。
 */
export function FriendCare({ k, care }: { k: string; care: Care }) {
  const s = friendByKey(k)
  const cat = catOfArt(s?.def.art)
  const me = useMemo(() => personaOf(palSeed(k, s?.def.seed), cat), [k, s?.def.seed, cat])
  const started = useRef(performance.now())
  const count = useRef(0)
  const last = useRef('')

  useEffect(() => holdBedtime(), [])
  useEffect(
    () => () => {
      if (care === 'corner') return
      logExplore({ game: `friend-${care}`, skill: `friend:${care}`, itemId: k, answer: last.current || care, ms: performance.now() - started.current, metrics: { n: count.current } })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  if (!s) return <div className="screen care" />

  const did = (x?: string) => {
    count.current++
    if (x) last.current = x
    if (care !== 'corner') together(k, care, x)
  }
  return (
    <div className="screen care" data-care={care} data-key={k}>
      <div className="fc-back">
        <BackButton label="回朋友卡" onTap={() => go({ name: 'friend-card', key: k }, { back: true })}>
          <span className="fp-back-art">
            <PalSticker k={k} def={s.def} />
          </span>
        </BackButton>
      </div>
      {care === 'feed' && <Feed s={s} me={me} onAte={did} />}
      {care === 'wash' && <Wash s={s} me={me} onClean={() => did()} />}
      {care === 'corner' && <CornerPick s={s} me={me} />}
      <p className="coplay-hint fc-coplay" aria-hidden="true">
        <span className="coplay-tag">陪玩</span>
        {HINT[care]}
      </p>
    </div>
  )
}

// ── 請它吃飯 ─────────────────────────────────────────────────
const FACE: Record<Taste, string> = { love: 'smiling-face-with-heart-eyes', ok: 'face-savoring-food', yuck: 'squinting-face-with-tongue', hot: 'fire' }
const EAT: Record<Taste, { a: TargetAndTransition; dur: number }> = {
  love: { a: { y: [0, -40, 0, -26, 0], rotate: [0, -7, 7, -4, 0], scaleY: [1, 1.06, 0.92, 1.03, 1] }, dur: 1.2 },
  ok: { a: { scaleX: [1, 1.08, 0.96, 1.08, 0.96, 1], scaleY: [1, 0.93, 1.05, 0.93, 1.05, 1] }, dur: 1.1 },
  yuck: { a: { rotate: [0, 9, -9, 9, -9, 4, 0], scaleX: [1, 0.9, 0.9, 0.9, 0.9, 0.96, 1] }, dur: 1.1 },
  hot: { a: { x: [0, -9, 9, -9, 9, -9, 9, 0], scaleY: [1, 1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 1] }, dur: 1 },
}
/** 食物離朋友的中心這麼近放開就吃（半個朋友寬以上，三歲不用對準） */
const MOUTH = 0.72

function Feed({ s, me, onAte }: { s: OwnedSticker; me: Persona; onAte: (f: FoodId) => void }) {
  const [menu, setMenu] = useState<(FoodId | null)[]>(() => menuFor(me))
  const [drag, setDrag] = useState<{ i: number; dx: number; dy: number } | null>(null)
  const [fly, setFly] = useState<{ i: number; dx: number; dy: number } | null>(null)
  const [eat, setEat] = useState<{ n: number; t: Taste } | null>(null)
  const pal = useRef<HTMLDivElement>(null)
  const plates = useRef<(HTMLButtonElement | null)[]>([])
  const start = useRef<{ i: number; x: number; y: number; id: number; moved: boolean } | null>(null)
  const busy = useRef(false)
  const timers = useRef<number[]>([])
  const still = useReducedMotion()

  useEffect(() => {
    void say('pal.feed.hi')
    const ts = timers.current
    return () => ts.forEach(clearTimeout)
  }, [])
  const live = useLive()
  // 剛餵就離開：不在下一個畫面接著說
  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(() => live.current && fn(), ms))

  const bite = (i: number) => {
    const f = menu[i]
    if (!f || busy.current) return
    busy.current = true
    const p = plates.current[i]?.getBoundingClientRect()
    const m = pal.current?.getBoundingClientRect()
    if (p && m) setFly({ i, dx: m.left + m.width / 2 - p.left - p.width / 2, dy: m.top + m.height * 0.55 - p.top - p.height / 2 })
    setDrag(null)
    later(300, () => {
      const t = tasteOf(me, f)
      setMenu((x) => x.map((y, j) => (j === i ? null : y)))
      setFly(null)
      setEat((e) => ({ n: (e?.n ?? 0) + 1, t }))
      ;({ love: () => sfx.milestone(), ok: () => sfx.pop(), yuck: () => sfx.boing(), hot: () => sfx.whoosh() })[t]()
      onAte(f)
      void say(`pal.food.${f}`, `pal.feed.${t}`)
      later(700, () => (busy.current = false))
      // 吃完了的盤子換一樣新的（不會越吃越空；六樣都不重複）
      later(1500, () => setMenu((x) => x.map((y, j) => (j === i ? (menuFor(me).find((z) => !x.includes(z)) ?? null) : y))))
    })
  }

  const over = (dx: number, dy: number, i: number) => {
    const p = plates.current[i]?.getBoundingClientRect()
    const m = pal.current?.getBoundingClientRect()
    if (!p || !m) return false
    // 盤子的按鈕本身不動，只有裡面的食物跟著手
    return Math.hypot(p.left + p.width / 2 + dx - (m.left + m.width / 2), p.top + p.height / 2 + dy - (m.top + m.height / 2)) < m.width * MOUTH
  }
  const down = (i: number) => (e: RPointerEvent) => {
    if (!firstFinger(e) || busy.current || !menu[i]) return
    start.current = { i, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* 抓不住就照點一下 */
    }
    sfx.tap()
    setDrag({ i, dx: 0, dy: 0 })
  }
  const move = (e: RPointerEvent) => {
    const st = start.current
    if (!st || st.id !== e.pointerId) return
    const dx = e.clientX - st.x
    const dy = e.clientY - st.y
    if (Math.hypot(dx, dy) > 24) st.moved = true
    setDrag({ i: st.i, dx, dy })
  }
  const up = (e: RPointerEvent) => {
    const st = start.current
    if (!st || st.id !== e.pointerId) return
    start.current = null
    // 點一下也餵；拖到旁邊放開就回盤子（沒有錯）
    if (!st.moved || over(e.clientX - st.x, e.clientY - st.y, st.i)) return bite(st.i)
    setDrag(null)
  }
  const cancel = () => {
    start.current = null
    setDrag(null)
  }

  return (
    <>
      <div className="care-pal" ref={pal} data-taste={eat?.t} data-ate={eat?.n ?? 0}>
        <motion.span key={eat?.n ?? 0} className="care-pal-art" animate={eat && !still ? EAT[eat.t].a : {}} transition={{ duration: eat ? EAT[eat.t].dur : 0 }}>
          <PalSticker k={s.key} def={s.def} />
        </motion.span>
        <AnimatePresence>
          {eat && (
            <motion.span key={eat.n} className="care-face" aria-hidden="true" initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
              <Emoji name={FACE[eat.t]} />
            </motion.span>
          )}
        </AnimatePresence>
        {eat?.t === 'love' && (
          <span key={`s${eat.n}`} className="gu-spark" aria-hidden="true">
            <Sparkles count={12} />
          </span>
        )}
      </div>
      <div className="care-table">
        {menu.map((f, i) => (
          <button
            key={i}
            ref={(el) => {
              plates.current[i] = el
            }}
            type="button"
            className="care-plate"
            data-food={f ?? undefined}
            aria-label={f ? foodOf(f)!.zh : '空盤子'}
            onPointerDown={down(i)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={cancel}
            onClick={(e) => e.detail === 0 && bite(i)}
          >
            {f && (
              <motion.span
                key={f}
                className="care-food"
                initial={{ scale: 0.4, opacity: 0 }}
                animate={fly?.i === i ? { x: fly.dx, y: fly.dy, scale: 0.5, opacity: 1 } : drag?.i === i ? { x: drag.dx, y: drag.dy, scale: 1.2, opacity: 1 } : { x: 0, y: 0, scale: 1, opacity: 1 }}
                transition={drag?.i === i ? { duration: 0 } : { duration: 0.28 }}
                style={{ zIndex: drag?.i === i || fly?.i === i ? 5 : 1 }}
              >
                <Emoji name={f} />
              </motion.span>
            )}
          </button>
        ))}
      </div>
    </>
  )
}

// ── 幫它洗澡 ─────────────────────────────────────────────────
interface Bub {
  id: number
  x: number
  y: number
  r: number
}
/** 搓出幾個泡泡就叫他沖水（沖水隨時都能點） */
const ENOUGH = 16
const BUB_MAX = 70

function Wash({ s, me, onClean }: { s: OwnedSticker; me: Persona; onClean: () => void }) {
  const [bubs, setBubs] = useState<Bub[]>([])
  const [rinse, setRinse] = useState(0)
  const [shiny, setShiny] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const on = useRef(false)
  const id = useRef(0)
  const told = useRef(false)
  const timers = useRef<number[]>([])
  const wet = useRef(false)
  const tap = useTaps()
  const still = useReducedMotion()
  const tint = palHex(me.color)

  useEffect(() => {
    void say('pal.wash.hi')
    const ts = timers.current
    return () => ts.forEach(clearTimeout)
  }, [])

  const rub = (e: RPointerEvent, n = 1) => {
    const r = box.current?.getBoundingClientRect()
    if (!r || wet.current) return
    const x = ((e.clientX - r.left) / r.width) * 100
    const y = ((e.clientY - r.top) / r.height) * 100
    if (last.current && Math.hypot(x - last.current.x, y - last.current.y) < 5 && n === 1) return
    last.current = { x, y }
    const add = Array.from({ length: n + 1 }, () => ({ id: id.current++, x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 16, r: 5 + Math.random() * 7 }))
    if (id.current % 6 < 2) sfx.tap()
    setBubs((b) => [...b, ...add].slice(-BUB_MAX))
  }
  useEffect(() => {
    if (bubs.length < ENOUGH || told.current) return
    told.current = true
    void say('pal.wash.rinse')
  }, [bubs.length])

  const live = useLive()
  const shower = () => {
    if (wet.current) return
    wet.current = true
    setRinse((n) => n + 1)
    sfx.whoosh()
    const had = bubs.length
    timers.current.push(
      window.setTimeout(() => {
        if (!live.current) return
        setBubs([])
        if (had) {
          setShiny((n) => n + 1)
          sfx.milestone()
          void say('pal.wash.done')
          onClean()
        }
      }, 900),
      window.setTimeout(() => {
        wet.current = false
        told.current = false
      }, 1500),
    )
  }

  return (
    <>
      <div
        ref={box}
        className="care-pal is-wash"
        data-bubbles={bubs.length}
        data-clean={shiny || undefined}
        onPointerDown={(e) => {
          if (!firstFinger(e)) return
          on.current = true
          rub(e, 3)
        }}
        onPointerMove={(e) => on.current && firstFinger(e) && rub(e)}
        onPointerUp={() => (on.current = false)}
        onPointerCancel={() => (on.current = false)}
        onPointerLeave={() => (on.current = false)}
      >
        <motion.span key={shiny} className="care-pal-art" animate={shiny && !still ? { rotate: [0, -10, 10, -10, 10, 0], scale: [1, 1.05, 1.05, 1.05, 1.05, 1] } : {}} transition={{ duration: 0.8 }}>
          <PalSticker k={s.key} def={s.def} />
        </motion.span>
        {bubs.map((b) => (
          <motion.i
            key={b.id}
            className="care-bub"
            style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.r * 2}%`, background: `radial-gradient(circle at 32% 30%, #fff 0 16%, ${tint}66 40%, ${tint}aa 100%)` }}
            initial={still ? false : { scale: 0.2, opacity: 0 }}
            animate={{ scale: 1, opacity: 1, y: rinse && wet.current ? 160 : 0 }}
            transition={{ duration: wet.current ? 0.8 : 0.25 }}
          />
        ))}
        {shiny > 0 && (
          <span key={`s${shiny}`} className="gu-spark" aria-hidden="true">
            <Sparkles count={16} />
          </span>
        )}
        {rinse > 0 && !still && (
          <span key={`r${rinse}`} className="care-rain" aria-hidden="true">
            {Array.from({ length: 14 }, (_, i) => (
              <motion.i key={i} style={{ left: `${(i * 37) % 96}%` }} initial={{ y: -80, opacity: 0 }} animate={{ y: 420, opacity: [0, 1, 1, 0] }} transition={{ duration: 0.8, delay: (i % 5) * 0.12 }} />
            ))}
          </span>
        )}
      </div>
      <button type="button" className="care-shower" data-ready={bubs.length >= ENOUGH ? '1' : undefined} aria-label="沖水" {...tap('shower', shower)}>
        <Emoji name="shower" />
      </button>
    </>
  )
}

// ── 床邊小角落 ───────────────────────────────────────────────
const PARTS: { id: CornerPart; zh: string }[] = [
  { id: 'bed', zh: '床' },
  { id: 'quilt', zh: '被子' },
  { id: 'lamp', zh: '夜燈' },
  { id: 'toy', zh: '玩具' },
]
function CornerPick({ s, me }: { s: OwnedSticker; me: Persona }) {
  const [c, setC] = useState(() => safeCorner(getPal(s.key).corner, me))
  const [part, setPart] = useState<CornerPart>('bed')
  const tap = useTaps()
  useEffect(() => void say('pal.corner.hi'), [])
  const art = (p: CornerPart, i: number) =>
    p === 'bed' ? (
      <svg viewBox="0 0 240 180" width="100%" height="100%" aria-hidden="true">
        <BedArt kind={i} />
      </svg>
    ) : p === 'quilt' ? (
      <QuiltArt kind={i} w={100} h={80} />
    ) : p === 'lamp' ? (
      <LampArt kind={i} />
    ) : (
      <Emoji name={TOYS[i]} />
    )
  return (
    <div className="cp">
      <div className="cp-room">
        <SleepSpot kind="bed" corner={c} hex={palHex(me.color)} tucked>
          <PalSticker k={s.key} def={s.def} />
        </SleepSpot>
      </div>
      <div className="cp-side">
        <div className="cp-parts">
          {PARTS.map((p) => (
            <button key={p.id} type="button" className="cp-part" data-part={p.id} data-on={part === p.id ? '1' : undefined} aria-label={p.zh} {...tap(`p:${p.id}`, () => (sfx.tap(), setPart(p.id)))}>
              {art(p.id, c[p.id])}
            </button>
          ))}
        </div>
        <div className="cp-opts" data-for={part}>
          {Array.from({ length: CORNER_N[part] }, (_, i) => (
            <button
              key={`${part}${i}`}
              type="button"
              className="cp-opt"
              data-opt={i}
              data-on={c[part] === i ? '1' : undefined}
              aria-label={`${PARTS.find((p) => p.id === part)!.zh} ${i + 1}`}
              {...tap(
                `o:${part}${i}`,
                () => {
                  const next = { ...c, [part]: i }
                  setC(next)
                  setCorner(s.key, next)
                  sfx.chime(2 + i)
                },
                ANSWER_TAP,
              )}
            >
              {art(part, i)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
