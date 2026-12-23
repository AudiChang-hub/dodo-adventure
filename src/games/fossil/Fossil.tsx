import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Shell } from '../Shell'
import { Hand } from '../Demo'
import { firstFinger, localPoint, useNotYet } from '../NotYet'
import { useIdle } from '../idle'
import { wait, within } from '../lines'
import { DoneChoices } from '../draw/DoneChoices'
import { saveDrawing, svgThumb } from '../draw/save'
import { say, sfx } from '../../lib/audio'
import { logAttempt } from '../../lib/record'
import { go } from '../../lib/nav'
import { bedtimeIfDue } from '../../lib/session'
import { useLive, useStopInside } from '../logic/kit'
import { BoneArt, DinoParts, FossilPickArt, PLACE_LOOK, SkeletonParts, SurpriseArt, type EggStep, type PlaceLook } from './art'
import { FOSSIL_COPLAY } from './coplay'
import { BONE_KEYS, introKey, nameKey, surpriseKey } from './lines'
import {
  SURPRISE_SIZE,
  afterFossil,
  allOut,
  assembleFrame,
  assembledCenter,
  assist,
  boneBox,
  companionAt,
  dig,
  digRadius,
  digState,
  fossilRecord,
  fossilRound,
  nearestHidden,
  pathBox,
  speciesOf,
  strokePoints,
  buryLayout,
  type Buried,
  type DigEvent,
  type DigState,
  type EraseOp,
  type FossilRound,
  type FossilState,
} from './plan'
import { loadFossil, saveFossil } from './progress'
import { fossilSfx } from './sound'
import '../draw/tools.css'
import './fossil.css'

// 挖恐龍化石（T-186，T-181 設計稿點子 B；家長 2026-12-15 同意）：遊戲角選單進來就是一片沙地，1 秒內就能動手（設計稿 G4）。
// 點哪裡、刷哪裡都對，沒有失敗（準則 DRAW-1、DRAW-3）；挖到骨頭「叮」，骨頭全部出來以後自動拼起來（不是拼圖），
// 長出顏色、吼一聲、走一走、趴下睡覺，存一張「我挖到的恐龍」到作品裡，停在「再挖一次／回首頁」，不自動接下一局（TIME-2）。
// 返回鍵一點就回遊戲角選單（lib/nav.ts 的 parentOf）。挖的規則、埋在哪裡、拼起來的位置都在 ./plan.ts。

/** 一局：恐龍 → 停在恐龍上（再挖一次／回首頁） */
export function Fossil() {
  const [n, setN] = useState(0)
  const [resting, setResting] = useState(false)
  return (
    <Shell station="logic" mood="idle" onExit={() => go({ name: 'logic' }, { back: true })} hideHost hintText={resting ? FOSSIL_COPLAY.now : FOSSIL_COPLAY.play}>
      <FossilView
        key={n}
        resting={resting}
        onDone={() => setResting(true)}
        onAgain={() => {
          if (bedtimeIfDue()) return
          setResting(false)
          setN((k) => k + 1)
        }}
      />
    </Shell>
  )
}

type Phase = 'dig' | 'fly' | 'show' | 'end'
type Look = 'bones' | 'skeleton' | 'color' | 'walk' | 'nap'

/** 沙地：照地點鋪沙、撒小點點和沙裡的小東西（每局隨機，但一局裡不變） */
function paintSand(ctx: CanvasRenderingContext2D, W: number, H: number, look: PlaceLook) {
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = look.sand
  ctx.fillRect(0, 0, W, H)
  const n = Math.round((W * H) / 900)
  ctx.fillStyle = look.speck
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.35 + Math.random() * 0.4
    ctx.beginPath()
    ctx.arc(Math.random() * W, Math.random() * H, 1 + Math.random() * 2.2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  const bits = Math.round((W * H) / 26000)
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.strokeStyle = look.speck
  for (let i = 0; i < bits; i++) {
    const x = Math.random() * W
    const y = Math.random() * H
    const a = Math.random() * Math.PI
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(a)
    if (look.bits === 'pebble') {
      ctx.fillStyle = '#C9A26B'
      ctx.beginPath()
      ctx.ellipse(0, 0, 7 + Math.random() * 5, 5 + Math.random() * 3, 0, 0, Math.PI * 2)
      ctx.fill()
    } else if (look.bits === 'shell') {
      ctx.fillStyle = '#F6E3D6'
      ctx.beginPath()
      ctx.moveTo(0, 8)
      ctx.arc(0, 8, 11, Math.PI * 1.1, Math.PI * 1.9)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    } else if (look.bits === 'flake') {
      for (let k = 0; k < 3; k++) {
        ctx.rotate(Math.PI / 3)
        ctx.beginPath()
        ctx.moveTo(-7, 0)
        ctx.lineTo(7, 0)
        ctx.stroke()
      }
    } else {
      ctx.beginPath()
      ctx.moveTo(-14, 0)
      ctx.lineTo(14, 0)
      ctx.stroke()
    }
    ctx.restore()
  }
}

/** 擦掉沙：圓的邊軟軟的、有一點碎（像真的挖開）；方形是骨頭上剩下的沙整塊掉開 */
function eraseSand(ctx: CanvasRenderingContext2D, op: EraseOp) {
  ctx.globalCompositeOperation = 'destination-out'
  if (op.kind === 'disc') {
    const g = ctx.createRadialGradient(op.x, op.y, op.r * 0.6, op.x, op.y, op.r)
    g.addColorStop(0, 'rgba(0,0,0,1)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(op.x, op.y, op.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(0,0,0,1)'
    for (let k = 0; k < 3; k++) {
      const a = Math.random() * Math.PI * 2
      ctx.beginPath()
      ctx.arc(op.x + Math.cos(a) * op.r * 0.72, op.y + Math.sin(a) * op.r * 0.72, op.r * (0.14 + Math.random() * 0.12), 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    const b = op.box
    const pad = 10
    ctx.fillStyle = 'rgba(0,0,0,1)'
    ctx.beginPath()
    ctx.roundRect(b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad, 24)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
}

/** 存作品用的圖：地點的底色＋睡著的恐龍（＋驚喜） */
function ThumbPic({ round, svgRef, look, egg }: { round: FossilRound; svgRef: React.Ref<SVGSVGElement>; look: PlaceLook; egg: EggStep }) {
  return (
    <svg ref={svgRef} viewBox="-40 0 400 270" width={400} height={270} aria-hidden="true">
      <rect x={-40} y={0} width={400} height={270} fill={look.sand} />
      <rect x={-40} y={244} width={400} height={26} fill={look.under} />
      <DinoParts dino={round.dino} sleep />
      {round.surprise && (
        <svg x={-34} y={244 - SURPRISE_SIZE.h} width={SURPRISE_SIZE.w} height={SURPRISE_SIZE.h} overflow="visible">
          <SurpriseArt kind={round.surprise} dino={round.dino} egg={egg} />
        </svg>
      )}
    </svg>
  )
}

function FossilView({ resting, onDone, onAgain }: { resting: boolean; onDone: () => void; onAgain: () => void }) {
  const live = useLive()
  const idle = useIdle()
  useStopInside()
  const notYet = useNotYet()
  const still = !!useReducedMotion()
  const box = useRef<HTMLDivElement | null>(null)
  const world = useRef<HTMLDivElement | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const thumbSvg = useRef<SVGSVGElement | null>(null)

  // ── 沙地多大：第一次量到的大小當這一局的座標；之後畫面變大變小整塊等比例縮放 ──
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [base, setBase] = useState<{ W: number; H: number } | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setSize({ w: el.offsetWidth, h: el.offsetHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (!base && size.w > 40 && size.h > 40) setBase({ W: size.w, H: size.h })
  }, [size, base])

  // ── 這一局：恐龍、地點、驚喜（讀進度，不跟最近幾隻一樣、地點輪流） ──
  const [round, setRound] = useState<FossilRound | null>(null)
  const progress = useRef<FossilState | null>(null)
  useEffect(() => {
    let off = false
    void within(loadFossil(), 1500, null).then((s) => {
      if (off) return
      const st = s ?? { recent: [], place: -1, surprised: false, rounds: 0 }
      const r = fossilRound(st)
      progress.current = afterFossil(st, r, false)
      void saveFossil(progress.current).catch(() => undefined)
      setRound(r)
    })
    return () => {
      off = true
    }
  }, [])

  // ── 埋好骨頭 ──
  const ds = useRef<DigState | null>(null)
  const [items, setItems] = useState<Buried[]>([])
  const [scale, setScale] = useState(1)
  const [found, setFound] = useState<number[]>([])
  const look = PLACE_LOOK[round?.place ?? 'desert']
  useEffect(() => {
    if (!round || !base || ds.current) return
    const L = buryLayout(base.W, base.H, round.dino, round.surprise != null)
    ds.current = digState(base.W, base.H, L.items)
    setItems(L.items)
    setScale(L.scale)
    setFound(L.items.map(() => 0))
  }, [round, base])
  // 沙：canvas 的大小跟著這一局的座標（高解析度螢幕畫細一點）
  useLayoutEffect(() => {
    const c = canvas.current
    if (!c || !base || !round) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = Math.round(base.W * dpr)
    c.height = Math.round(base.H * dpr)
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    paintSand(ctx, base.W, base.H, PLACE_LOOK[round.place])
  }, [base, round])

  const [phase, setPhase] = useState<Phase>('dig')
  const phaseRef = useRef<Phase>('dig')
  phaseRef.current = phase
  const [lookOf, setLookOf] = useState<Look>('bones')
  const [flown, setFlown] = useState<number[]>([])
  const [sandGone, setSandGone] = useState(false)
  const [companion, setCompanion] = useState(false)
  const [egg, setEgg] = useState<EggStep>('whole')
  const [pops, setPops] = useState<Record<number, number>>({})
  const [roar, setRoar] = useState(0)
  const [hand, setHand] = useState<{ x: number; y: number; tap: number; beckon?: boolean } | null>(null)
  const [poke, setPoke] = useState(0)
  const ended = useRef(false)
  const t0 = useRef(performance.now())
  const boneSaid = useRef(0)
  const speech = useRef<Promise<void>>(Promise.resolve())
  const eggBusy = useRef<Promise<void>>(Promise.resolve())
  const logged = useRef(false)

  const talk = (...keys: string[]) => {
    if (!live.current) return Promise.resolve()
    speech.current = say(...keys)
    return speech.current
  }

  /** 作答紀錄：一局一筆（中途離開也記，done 0）。沒有對錯（phase explore） */
  const record = (done: boolean) => {
    const s = ds.current
    if (logged.current || !round || !s || (!done && s.digs === 0)) return
    logged.current = true
    void logAttempt(
      fossilRecord(round, {
        digs: s.digs,
        assists: s.assistTotal,
        bones: round.dino.bones.length,
        surprise: round.surprise ? 1 : 0,
        place: round.placeIndex,
        done: done ? 1 : 0,
        ms: performance.now() - t0.current,
      }),
    ).catch(() => undefined)
  }
  useEffect(
    () => () => {
      if (!ended.current) record(false)
    },
    // 離開這一局時記一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [round],
  )

  // ── 開始：說一句（照地點），還沒動手就由手在最近的東西上輕輕點 ──
  const ready = items.length > 0 && !!round
  useEffect(() => {
    if (!ready || !round || !base) return
    t0.current = performance.now()
    const t = window.setTimeout(() => {
      void talk(introKey(round.place)).then(() => {
        if (!live.current || ended.current) return
        const s = ds.current
        if (s && s.digs === 0) {
          const k = nearestHidden(s, base.W / 2, base.H / 2)
          if (k != null) setHand({ x: (s.items[k].x / base.W) * 100, y: (s.items[k].y / base.H) * 100, tap: 0, beckon: true })
        }
        idle.start({
          repeat: () => void talk(introKey(round.place)),
          // 發呆：最近的那一樣自己露出一點，手在上面輕輕點（不說話）
          hint: () => {
            const s2 = ds.current
            if (!s2 || ended.current) return
            const k = nearestHidden(s2, base.W / 2, base.H / 2)
            if (k == null) return
            handle(assist(s2, k))
            setHand({ x: (s2.items[k].x / base.W) * 100, y: (s2.items[k].y / base.H) * 100, tap: Date.now(), beckon: true })
          },
        })
      })
    }, 0)
    return () => {
      clearTimeout(t)
      idle.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  /** 驚喜挖出來了：蛋先裂開再孵出小恐龍；螃蟹、輪子直接說 */
  const surpriseOut = () => {
    if (!round?.surprise) return
    if (round.surprise === 'egg') {
      setEgg('cracked')
      sfx.crack()
      eggBusy.current = wait(900).then(() => {
        if (!live.current) return
        setEgg('hatched')
        sfx.hatch()
        return talk(surpriseKey('egg'))
      })
    } else {
      sfx.pop()
      void talk(surpriseKey(round.surprise))
    }
  }

  /** 挖一下、自己露出一點以後：擦掉沙、叮、挖出來的說一句；全部出來就拼起來 */
  const handle = (ev: DigEvent) => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) for (const op of ev.ops) eraseSand(ctx, op)
    const s = ds.current
    if (!s) return
    if (ev.touched.length) fossilSfx.ding()
    if (ev.revealed.length) {
      fossilSfx.brush()
      setPops((p) => {
        const q = { ...p }
        for (const k of ev.revealed) q[k] = (q[k] ?? 0) + 1
        return q
      })
      const done = allOut(s)
      const surprise = ev.revealed.some((k) => s.items[k].kind === 'surprise')
      if (surprise) surpriseOut()
      else if (!done) void talk(BONE_KEYS[boneSaid.current++ % BONE_KEYS.length])
    }
    setFound([...s.state])
    if (allOut(s)) void finish()
  }

  // ── 挖：只算第一根手指；點一下挖一個洞，刷過去沿路挖 ──
  const active = useRef<{ id: number; x: number; y: number } | null>(null)
  const at = (e: { clientX: number; clientY: number }) => (world.current ? localPoint(world.current, e.clientX, e.clientY) : { x: 0, y: 0 })
  const radius = base ? digRadius(base.W, base.H) : 40
  const digPoints = (pts: { x: number; y: number }[]) => {
    const s = ds.current
    if (!s || ended.current) return
    const ev: DigEvent = { touched: [], revealed: [], assisted: null, ops: [] }
    for (const p of pts) {
      if (ended.current || allOut(s)) break
      const e = dig(s, p.x, p.y, radius)
      ev.touched.push(...e.touched)
      ev.revealed.push(...e.revealed)
      ev.ops.push(...e.ops)
    }
    fossilSfx.dig()
    handle(ev)
  }
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    idle.poke()
    const p = at(e)
    if (phaseRef.current === 'end') {
      setPoke((k) => k + 1)
      return
    }
    if (phaseRef.current !== 'dig' || !ds.current) {
      notYet.ping(p.x, p.y)
      return
    }
    if (!firstFinger(e.nativeEvent) || active.current) return
    setHand(null)
    active.current = { id: e.pointerId, ...p }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* 有些瀏覽器拿不到 */
    }
    digPoints([p])
  }
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const a = active.current
    if (!a || a.id !== e.pointerId) return
    const p = at(e)
    if (Math.hypot(p.x - a.x, p.y - a.y) < radius * 0.35) return
    active.current = { id: a.id, ...p }
    idle.poke()
    digPoints(strokePoints(a.x, a.y, p.x, p.y, radius))
  }
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (active.current?.id === e.pointerId) active.current = null
  }

  // ── 全部挖出來：骨頭一塊一塊飛到一起 → 骨架 → 長出顏色、吼 → 走一走 → 趴下睡覺 → 存作品、記一筆 ──
  const finish = async () => {
    if (ended.current || !round || !base) return
    ended.current = true
    active.current = null
    idle.stop()
    setHand(null)
    const ms = (k: number) => (still ? Math.min(k, 150) : k)
    await within(Promise.all([speech.current, eggBusy.current]).then(() => undefined), 4000, undefined)
    if (!live.current) return
    await wait(ms(400))
    if (!live.current) return
    setPhase('fly')
    void talk('fs.fly')
    setSandGone(true)
    await wait(ms(700))
    if (round.surprise) {
      setCompanion(true)
      await wait(ms(650))
    }
    // 從下面的骨頭（腳）先，頭最後
    const order = round.dino.bones.map((_, k) => k).sort((a, b) => {
      const A = boneBox(round.dino, a)
      const B = boneBox(round.dino, b)
      return B.y + B.h - (A.y + A.h)
    })
    for (const k of order) {
      if (!live.current) return
      setFlown((f) => [...f, k])
      await wait(ms(560))
      if (!live.current) return
      fossilSfx.click()
    }
    await within(speech.current, 3000, undefined)
    if (!live.current) return
    setPhase('show')
    setLookOf('skeleton')
    await wait(ms(300))
    if (!live.current) return
    await within(talk('fs.who'), 4000, undefined)
    if (!live.current) return
    setLookOf('color')
    await wait(ms(900))
    if (!live.current) return
    fossilSfx.roar()
    setRoar((k) => k + 1)
    await within(talk(nameKey(round.dino.id)), 5000, undefined)
    if (!live.current) return
    setLookOf('walk')
    void talk('fs.walk')
    for (let i = 0; i < 4; i++) {
      fossilSfx.stomp()
      await wait(ms(620))
      if (!live.current) return
    }
    await within(speech.current, 3000, undefined)
    if (!live.current) return
    setLookOf('nap')
    await wait(ms(1000))
    if (!live.current) return
    await within(talk('fs.nap'), 4000, undefined)
    if (!live.current) return
    // 存「我挖到的恐龍」（最多一局一張，跟畫畫的作品放在一起）、記一筆、記進度
    record(true)
    await within(
      Promise.resolve().then(async () => {
        const svg = thumbSvg.current
        if (svg) await saveDrawing('fossil', '我挖到的恐龍', await svgThumb(svg, 480, look.sand), { dino: round.dino.id, place: round.place, surprise: round.surprise })
        if (progress.current) await saveFossil({ ...progress.current, rounds: progress.current.rounds + 1 })
      }),
      3000,
      undefined,
    )
    if (!live.current) return
    await within(talk('fs.dug'), 4000, undefined)
    if (!live.current || bedtimeIfDue()) return
    setPhase('end')
    onDone()
  }

  // ── 畫面 ──
  const k = base && size.w ? Math.min(size.w / base.W, size.h / base.H) : 1
  const frame = round && base ? assembleFrame(base.W, base.H, round.dino) : null
  const ground = base ? base.H * 0.86 : 0
  const handSize = base ? `${Math.round(Math.min(110, Math.max(70, base.H * 0.14)))}px` : '90px'
  const showDino = lookOf !== 'bones'
  const head = round ? pathBox(speciesOf(round.dino.id).regions.find((r) => r.id === 'head')!.d) : null
  return (
    <div className={`fs fs-${round?.place ?? 'desert'}${resting ? ' is-resting' : ''}`} data-logic-game="fossil" data-phase={phase} data-dino={round?.dino.id} data-place={round?.place} data-surprise={round?.surprise ?? ''} data-found={found.filter((v) => v === 2).length} data-items={items.length} style={{ '--sand': look.sand, '--under': look.under } as CSSProperties}>
      <div className="fs-box" ref={box}>
        {base && (
          <div
            className="fs-world"
            ref={world}
            style={{ width: base.W, height: base.H, left: (size.w - base.W * k) / 2, top: (size.h - base.H * k) / 2, transform: `scale(${k})` }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          >
            {/* 挖開以後底下的地，結束時下面是一條地面 */}
            <div className={`fs-ground${sandGone ? ' is-on' : ''}`} style={{ top: ground }} aria-hidden="true" />
            {/* 埋著的東西（在沙底下）；拼起來時骨頭飛到恐龍的位置 */}
            {round &&
              frame &&
              items.map((it, i) => {
                const out = found[i] === 2
                if (it.kind === 'surprise') {
                  const c = companionAt(base.W, base.H, round.dino)
                  const to = companion ? { x: c.x - it.w / 2, y: c.y - it.h / 2, scale: frame.scale / scale } : { x: it.x - it.w / 2, y: it.y - it.h / 2, scale: 1 }
                  return (
                    <motion.div key={i} className={`fs-item is-surprise${out ? ' is-out' : ''}`} data-item={i} data-kind="surprise" data-state={found[i]} data-cx={Math.round(it.x)} data-cy={Math.round(it.y)} style={{ width: it.w, height: it.h }} initial={false} animate={to} transition={{ duration: still ? 0 : 0.6, ease: 'easeInOut' }}>
                      <SurpriseArt kind={round.surprise!} dino={round.dino} egg={egg} />
                    </motion.div>
                  )
                }
                const flying = flown.includes(it.bone)
                const c = assembledCenter(round.dino, it.bone, frame)
                const to = flying ? { x: c.x - it.w / 2, y: c.y - it.h / 2, rotate: 0, scale: frame.scale / scale } : { x: it.x - it.w / 2, y: it.y - it.h / 2, rotate: it.rot, scale: 1 }
                return (
                  <motion.div
                    key={i}
                    className={`fs-item${out ? ' is-out' : ''}${flying ? ' is-flown' : ''}`}
                    data-item={i}
                    data-kind="bone"
                    data-state={found[i]}
                    data-cx={Math.round(it.x)}
                    data-cy={Math.round(it.y)}
                    style={{ width: it.w, height: it.h, opacity: showDino ? 0 : 1 }}
                    initial={false}
                    animate={to}
                    transition={{ duration: still ? 0 : 0.55, ease: 'easeInOut' }}
                  >
                    <motion.div key={pops[i] ?? 0} className="fs-bone" animate={pops[i] && !still ? { scale: [1, 1.05, 1] } : {}} transition={{ duration: 0.4 }}>
                      <BoneArt dino={round.dino} bone={it.bone} />
                    </motion.div>
                  </motion.div>
                )
              })}
            {/* 拼好的恐龍：骨架 → 顏色 → 走一走 → 趴下（往地面下沉，腳藏到地面後面） */}
            {round && frame && showDino && (
              <div className="fs-stage" style={{ height: ground + 3 }} aria-hidden="true">
                <motion.div
                  key={roar}
                  className={`fs-dino is-${lookOf}`}
                  data-look={lookOf}
                  style={{ left: frame.ox, top: frame.oy, width: 345 * frame.scale, height: 250 * frame.scale }}
                  animate={roar && !still && lookOf === 'color' ? { scale: [1, 1.04, 1] } : {}}
                  transition={{ duration: 0.7 }}
                >
                  <div className="fs-walk">
                    <svg viewBox="0 0 345 250" width="100%" height="100%" overflow="visible">
                      <g className="fs-skel">
                        <SkeletonParts dino={round.dino} />
                      </g>
                      <g className="fs-color">
                        <DinoParts dino={round.dino} sleep={lookOf === 'nap'} />
                      </g>
                      {lookOf === 'nap' && head && (
                        // 睡覺的泡泡：從頭的右邊往右上冒（不蓋到頭上的頭冠、角）
                        <g className="fs-zz" fill="#FFFDF8" stroke="#2E2A25" strokeWidth={3}>
                          <circle cx={head.x + head.w + 8} cy={head.y + head.h * 0.15} r={6} />
                          <circle cx={head.x + head.w + 22} cy={head.y - 10} r={9} />
                          <circle cx={head.x + head.w + 42} cy={head.y - 38} r={13} />
                        </g>
                      )}
                    </svg>
                  </div>
                </motion.div>
              </div>
            )}
            {/* 沙（canvas）：蓋在骨頭上面，挖的地方擦掉 */}
            <canvas className={`fs-sand${sandGone ? ' is-gone' : ''}`} ref={canvas} aria-hidden="true" />
            <AnimatePresence>{hand && <Hand key="hand" x={hand.x} y={hand.y} tap={hand.tap} beckon={hand.beckon} size={handSize} cuff="#F1D27C" />}</AnimatePresence>
            {notYet.view}
          </div>
        )}
      </div>
      {round && (
        <div className="fs-thumb" aria-hidden="true">
          <ThumbPic round={round} svgRef={thumbSvg} look={look} egg={egg} />
        </div>
      )}
      {resting && <DoneChoices again={onAgain} againArt={<FossilPickArt />} againLabel="再挖一次" line="fs.again" home={() => go({ name: 'home' }, { back: true })} poke={poke} />}
    </div>
  )
}
