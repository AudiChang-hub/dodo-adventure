// 恐龍推倒塔（T-185，設計稿 T-181 點子 A）：自由蓋按綠勾勾、拍好照以後，Free.tsx 把整座塔交給這裡。
// 一隻恐龍走到塔旁邊說 Tap me!，他點恐龍，恐龍用自己的方式把塔推倒（吼、衝、噴嚏、坐下、甩尾巴、吹喇叭），
// 偶爾（約 1/6）是恐龍寶寶推不倒、叫媽媽來，或是打嗝嗝倒。倒完說一句，交回 Free.tsx 停在「再蓋一個／回首頁」。
// 純玩：沒有對錯、不數倒了幾塊、不給星星貼紙。一輪記一筆 phase: explore（不進熟練判斷）。
// 獨立的一層：不碰自由蓋的拖曳、座標換算、吸附；只用 geometry.ts 已經算好的底板位置畫積木。
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion, type TargetAndTransition, type Transition } from 'motion/react'
import { Hand } from '../Demo'
import { useIdle } from '../idle'
import { wait, within } from '../lines'
import { firstFinger } from '../NotYet'
import { useLive } from '../logic/kit'
import { SPECIES } from '../draw/pictures-dino'
import { say, sfx, stopSpeech } from '../../lib/audio'
import { getKV, setKV } from '../../lib/db'
import { logAttempt } from '../../lib/record'
import { BrickShape, INK, U, darker } from './BrickArt'
import type { Brick } from './bricks'
import { toPx, type FreeGeo } from './geometry'
import {
  BIG_ROWS,
  DINO_VIEW,
  FADE_S,
  MOVES,
  STILL_FADE_S,
  STYLE_LINE,
  TOPPLE_KEY,
  WALK_S,
  babyOnBack,
  dinoBox,
  dinoOf,
  endLine,
  fallPlan,
  fallTotal,
  nextMemo,
  normalizeMemo,
  pickRound,
  rowsOf,
  toppleAttempt,
  type Box,
  type Surprise,
  type ToppleDino,
} from './topple-plan'
import './topple.css'

/** 恐龍（著色本的輪廓，面向左邊、看著塔）。baby：眼睛大一點 */
function DinoArt({ dino, baby }: { dino: ToppleDino; baby?: boolean }) {
  const sp = SPECIES.find((s) => s.id === dino.id) ?? SPECIES[0]
  const fill = (id: string) =>
    id === 'belly'
      ? dino.belly
      : /^(plate|spike|horn|frill|sail|crest|club|spot|dome|feather)/.test(id)
        ? dino.accent
        : id === 'legA' || id === 'legC' || id === 'wingL'
          ? darker(dino.body, 0.14)
          : dino.body
  return (
    <svg className="tp-dino-art" viewBox={`${DINO_VIEW.x} ${DINO_VIEW.y} ${DINO_VIEW.w} ${DINO_VIEW.h}`} width="100%" height="100%" aria-hidden="true">
      <g transform="translate(340 0) scale(-1 1)" strokeLinejoin="round" strokeLinecap="round">
        {sp.regions.map((r) => (
          <path key={r.id} d={r.d} fill={fill(r.id)} stroke={INK} strokeWidth={baby ? 7 : 5} />
        ))}
        {sp.deco.map((d, i) =>
          sp.ink.includes(i) ? (
            <path key={i} d={d} fill={INK} stroke={INK} strokeWidth={baby ? 6 : 2} />
          ) : (
            <path key={i} d={d} fill="none" stroke={INK} strokeWidth={4} />
          ),
        )}
      </g>
    </svg>
  )
}

/** 恐龍的動作 → motion 的 animate（x、y 是框的倍數） */
type Act = 'enter' | 'stand' | 'windup' | 'hit' | 'push' | 'hic' | 'giggle'
function actOf(act: Act, d: ToppleDino, box: Box, still: boolean): { animate: TargetAndTransition; transition: Transition } {
  const m = MOVES[d.style]
  const px = (v: number) => v * box.w
  const py = (v: number) => v * box.h
  switch (act) {
    case 'enter':
      return { animate: { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 }, transition: { x: { duration: still ? 0 : WALK_S, ease: 'easeOut' }, opacity: { duration: still ? 0.3 : 0.25 }, default: { duration: 0.2 } } }
    case 'windup':
      return { animate: { x: px(m.windup.x), y: py(m.windup.y), rotate: m.windup.rotate, scaleX: m.windup.scaleX, scaleY: m.windup.scaleY, opacity: 1 }, transition: { duration: 0.35, ease: 'easeOut' } }
    case 'hit':
      return { animate: { x: m.hit.x.map(px), y: m.hit.y.map(py), rotate: m.hit.rotate, scaleX: m.hit.scaleX, scaleY: m.hit.scaleY, opacity: 1 }, transition: { duration: m.hitS, ease: 'easeInOut' } }
    case 'push':
      // 寶寶推：往塔那邊靠過去、用力（晃兩下）
      return { animate: { x: [0, px(-0.12), px(-0.08), px(-0.13), px(-0.08)], y: 0, rotate: [0, -8, -5, -9, -5], scaleX: 1, scaleY: [1, 0.95, 1, 0.95, 1], opacity: 1 }, transition: { duration: 1.4, ease: 'easeInOut' } }
    case 'hic':
      return { animate: { x: 0, y: [0, py(-0.08), 0], rotate: [0, 5, 0], scaleX: 1, scaleY: [1, 1.06, 1], opacity: 1 }, transition: { duration: 0.35, ease: 'easeOut' } }
    case 'giggle':
      return { animate: { x: 0, y: [0, py(-0.06), 0, py(-0.04), 0], rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 }, transition: { duration: 0.6 } }
    default:
      return { animate: { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 }, transition: { duration: 0.35, ease: 'easeOut' } }
  }
}

function Actor({ dino, box, act, baby, riding, walkFrom, still, onTap, tag }: { dino: ToppleDino; box: Box; act: Act; baby?: boolean; riding?: boolean; walkFrom: number; still: boolean; onTap: (e: ReactPointerEvent<HTMLDivElement>) => void; tag: string }) {
  const { animate, transition } = actOf(act, dino, box, still)
  // 框（位置、大小）也用動畫換：寶寶跳到媽媽背上
  const frame = { left: box.x, top: box.y, width: box.w, height: box.h }
  const move = { duration: still ? 0 : 0.6, ease: 'easeOut' as const }
  return (
    <motion.div
      className={`tp-dino${act === 'enter' && !still ? ' is-walking' : ''}${riding ? ' is-riding' : ''}`}
      data-topple-dino={tag}
      data-act={act}
      role="button"
      aria-label={baby ? '恐龍寶寶' : '恐龍'}
      style={{ originX: 0.5, originY: 1 }}
      initial={{ ...frame, x: walkFrom, opacity: 0 }}
      animate={{ ...animate, ...frame }}
      transition={{ ...transition, left: move, top: move, width: move, height: move }}
      onPointerDown={onTap}
    >
      <div className="tp-dino-bob">
        <DinoArt dino={dino} baby={baby} />
      </div>
    </motion.div>
  )
}

type Phase = 'enter' | 'ready' | 'push' | 'fall' | 'after' | 'rest'

/**
 * 推倒塔這一層：蓋在自由蓋的底板上（同一個作答區、同一套 geo）。
 * bricks 是存好照片的那座塔；onEnd 在倒完、說完以後呼叫（Free.tsx 接著停在「再蓋一個／回首頁」）。
 * 返回鍵隨時可以按：這一層卸載時所有計時、說話都停（useLive）。
 * two（T-196 你一下、我一下）：恐龍說 Tap me together!，點了說 Ready... go! 才推（打嗝照舊打嗝）；紀錄記成兩個人玩、換了幾次。
 */
export function ToppleStage({ geo, bricks, buildMs, onEnd, two }: { geo: FreeGeo; bricks: readonly Brick[]; buildMs: number; onEnd: () => void; two?: { turns: number } }) {
  const hiLine = two ? 'bk.two.tap' : 'bk.tp.hi'
  const live = useLive()
  const idle = useIdle()
  const still = !!useReducedMotion()
  const boxes = useMemo(() => dinoBox(geo), [geo])
  const rows = rowsOf(bricks)
  const bounds = useMemo(() => ({ min: (geo.board.x - geo.ox) / geo.u, max: (geo.board.x + geo.board.w - geo.ox) / geo.u }), [geo])
  const [round, setRound] = useState<{ dino: string; surprise: Surprise } | null>(null)
  const dino = round ? dinoOf(round.dino) : null
  const plan = useMemo(() => (dino ? fallPlan(bricks, dino.style, bounds, still) : []), [bricks, dino, bounds, still])
  const [phase, setPhase] = useState<Phase>('enter')
  /** 誰在台上：mom 是一般的恐龍（寶寶叫來的媽媽也是這一隻）；baby 是寶寶 */
  const [cast, setCast] = useState<{ mom: boolean; baby: 'none' | 'ground' | 'back' }>({ mom: false, baby: 'none' })
  const [act, setAct] = useState<{ mom: Act; baby: Act }>({ mom: 'enter', baby: 'enter' })
  const [tower, setTower] = useState<{ k: number; kind: 'none' | 'wobble' | 'hop' | 'nudge' }>({ k: 0, kind: 'none' })
  const [falling, setFalling] = useState(false)
  const [dust, setDust] = useState(false)
  const [hand, setHand] = useState<{ x: number; y: number; tap: number } | null>(null)
  const tapWake = useRef<(() => void) | null>(null)
  const taps = useRef(0)
  const t0 = useRef(performance.now())
  const ended = useRef(false)

  /** 等他點恐龍 */
  const waitTap = (box: Box) =>
    new Promise<void>((res) => {
      tapWake.current = () => {
        tapWake.current = null
        res()
      }
      setPhase('ready')
      void say(hiLine).then(() => {
        if (!live.current || !tapWake.current) return
        idle.start({
          repeat: () => void say(hiLine),
          hint: () => setHand({ x: ((box.x + box.w * 0.5) / geo.w) * 100, y: ((box.y + box.h * 0.45) / geo.h) * 100, tap: Date.now() }),
        })
      })
    })

  const tapDino = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    if (!firstFinger(e.nativeEvent)) return
    idle.poke()
    if (tapWake.current) {
      taps.current++
      idle.stop()
      setHand(null)
      stopSpeech()
      tapWake.current()
      return
    }
    // 倒完以後再點：咯咯笑、跳一下（每次觸碰都有回應，TOUCH-6）
    if (phase === 'rest') {
      sfx.boing()
      setAct((a) => ({ ...a, mom: 'giggle' }))
      void say('bk.tp.giggle').then(() => live.current && setAct((a) => ({ ...a, mom: 'stand' })))
    }
  }

  /** 等的時候點到塔（不是恐龍）：塔晃一下、手指給他看恐龍在哪 */
  const tapTower = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    if (!firstFinger(e.nativeEvent) || !tapWake.current) return
    idle.poke()
    sfx.tap()
    setTower((t) => ({ k: t.k + 1, kind: 'nudge' }))
    const box = cast.baby === 'ground' && !cast.mom ? boxes.baby : boxes.dino
    setHand({ x: ((box.x + box.w * 0.5) / geo.w) * 100, y: ((box.y + box.h * 0.45) / geo.h) * 100, tap: Date.now() })
  }

  useEffect(() => {
    const ok = () => live.current && !ended.current
    const run = async () => {
      // 這一輪是誰：先記下來（中途按返回也會輪到下一隻）
      const memo = normalizeMemo(await within(getKV<unknown>(TOPPLE_KEY, null), 800, null))
      const r = pickRound(memo)
      void within(setKV(TOPPLE_KEY, nextMemo(memo, r)), 800, undefined).catch(() => {})
      if (!ok()) return
      setRound(r)
      const d = dinoOf(r.dino)
      const big = rows >= BIG_ROWS
      // 走進來
      sfx.chug()
      if (r.surprise === 'baby') {
        setCast({ mom: false, baby: 'ground' })
        await wait(still ? 300 : WALK_S * 1000)
        if (!ok()) return
        setAct((a) => ({ ...a, baby: 'stand' }))
        await waitTap(boxes.baby)
        if (!ok()) return
        // 寶寶推不倒：塔晃兩下、寶寶說太重了，叫媽媽來
        setPhase('push')
        setAct((a) => ({ ...a, baby: 'push' }))
        setTower((t) => ({ k: t.k + 1, kind: 'wobble' }))
        sfx.boing()
        await within(say('bk.tp.baby.push'), 4000, undefined)
        if (!ok()) return
        setAct((a) => ({ ...a, baby: 'stand' }))
        await within(say('bk.tp.baby.mom'), 3000, undefined)
        if (!ok()) return
        sfx.chug()
        setCast({ mom: true, baby: 'ground' })
        await wait(still ? 300 : WALK_S * 1000)
        if (!ok()) return
        setCast({ mom: true, baby: 'back' })
        setAct({ mom: 'stand', baby: 'stand' })
        await within(say('bk.tp.mom'), 3000, undefined)
        if (!ok()) return
        await waitTap(boxes.dino)
      } else {
        setCast({ mom: true, baby: 'none' })
        await wait(still ? 300 : WALK_S * 1000)
        if (!ok()) return
        setAct((a) => ({ ...a, mom: 'stand' }))
        await waitTap(boxes.dino)
      }
      if (!ok()) return
      setPhase('push')
      if (r.surprise === 'hiccup') {
        // 打嗝：嗝一下塔跳一下，第三下才倒
        for (let i = 0; i < 2; i++) {
          setAct((a) => ({ ...a, mom: 'hic' }))
          setTower((t) => ({ k: t.k + 1, kind: 'hop' }))
          sfx.pop()
          await within(say('bk.tp.hic'), 2000, undefined)
          if (!ok()) return
          setAct((a) => ({ ...a, mom: 'stand' }))
          await wait(450)
          if (!ok()) return
        }
        setAct((a) => ({ ...a, mom: 'windup' }))
        await wait(350)
        await within(say('bk.tp.hic'), 2000, undefined)
      } else {
        // 擺好姿勢、說話（Roar!、Ah… ah… ah-choo! …；兩個人玩是一起喊 Ready... go!），說完一下子推
        setAct((a) => ({ ...a, mom: 'windup' }))
        const talk = say(two ? 'bk.two.go' : STYLE_LINE[d.style])
        await wait(350)
        await within(talk, 3500, undefined)
      }
      if (!ok()) return
      const m = MOVES[d.style]
      setAct((a) => ({ ...a, mom: 'hit' }))
      if (d.style === 'honk') sfx.toot()
      await wait(still ? 0 : m.hitS * m.impact * 1000)
      if (!ok()) return
      // 倒下去
      setPhase('fall')
      setFalling(true)
      sfx.whoosh()
      const total = fallTotal(plan.length ? plan : fallPlan(bricks, d.style, bounds, still), still)
      await wait(Math.max(0, total - FADE_S) * 1000)
      if (!ok()) return
      sfx.clack()
      if (big) {
        sfx.crack()
        if (!still) setDust(true)
      }
      setAct((a) => ({ ...a, mom: 'stand' }))
      await wait(FADE_S * 1000)
      if (!ok()) return
      void logAttempt(toppleAttempt({ dino: d.id, surprise: r.surprise, bricks: bricks.length, rows, buildMs, toppleMs: performance.now() - t0.current, taps: taps.current, two })).catch(() => {})
      setPhase('after')
      await within(say(endLine(rows)), 4000, undefined)
      if (!ok()) return
      ended.current = true
      setPhase('rest')
      onEnd()
    }
    void run()
    return () => {
      idle.stop()
      tapWake.current = null
    }
    // 一座塔只跑一次（Free.tsx 再蓋一個會整個重來）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 積木：照底板的位置一塊一塊畫（跟 Free.tsx 的 BrickSet 同一個座標），倒的時候每一塊自己飛
  const land = plan.length ? Math.max(...plan.map((f) => f.delay + f.dur)) : 0
  const order = bricks.map((b, i) => ({ b, i })).sort((p, q) => p.b.z - q.b.z || p.b.x - q.b.x)
  const towerAnim: TargetAndTransition =
    tower.kind === 'wobble'
      ? { rotate: [0, -3, 2.5, -2, 1.5, 0], y: 0, transition: { duration: 1.3, ease: 'easeInOut' } }
      : tower.kind === 'hop'
        ? { y: [0, -0.3 * U, 0], rotate: 0, transition: { duration: 0.32, ease: 'easeOut' } }
        : tower.kind === 'nudge'
          ? { rotate: [0, -1.5, 1, 0], y: 0, transition: { duration: 0.4 } }
          : { rotate: 0, y: 0 }
  // 點得到塔的範圍（等他點恐龍的時候）
  const tb = useMemo(() => {
    if (!bricks.length) return null
    const x0 = Math.min(...bricks.map((b) => b.x))
    const x1 = Math.max(...bricks.map((b) => b.x + b.w))
    const a = toPx(geo, false, x0, rowsOf(bricks) + 0.25, 0)
    const b = toPx(geo, false, x1, 0, 0)
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }
  }, [bricks, geo])
  const walkFrom = geo.w - boxes.dino.x + 24
  const babyBox = cast.baby === 'back' ? babyOnBack(boxes.dino) : boxes.baby

  return (
    <div className="tp" data-topple={phase} data-topple-two={two ? '1' : undefined} data-topple-dino-id={round?.dino} data-topple-surprise={round?.surprise}>
      <svg className="tp-bricks" width={geo.w} height={geo.h} viewBox={`0 0 ${geo.w} ${geo.h}`} aria-hidden="true">
        <g transform={`translate(${geo.ox} ${geo.gy}) scale(${geo.u / U})`}>
          <motion.g key={tower.k} animate={falling ? { rotate: 0, y: 0 } : towerAnim} style={{ originX: 0.5, originY: 1 }}>
            {order.map(({ b, i }) => {
              const f = plan[i]
              const fall: TargetAndTransition | undefined =
                falling && f
                  ? still
                    ? { opacity: 0, transition: { duration: STILL_FADE_S } }
                    : {
                        x: [0, f.dx * 0.45 * U, f.dx * U],
                        y: [0, -(Math.max(0, f.dz) + f.lift) * U, -f.dz * U],
                        rotate: [0, f.rot * 0.55, f.rot],
                        opacity: 0,
                        transition: {
                          default: { duration: f.dur, delay: f.delay, times: [0, 0.4, 1], ease: ['easeOut', 'easeIn'] },
                          opacity: { duration: FADE_S, delay: land, ease: 'easeIn' },
                        },
                      }
                  : undefined
              return (
                <motion.g key={i} className="tp-brick" data-brick={i} initial={false} animate={fall ?? { x: 0, y: 0, rotate: 0, opacity: 1 }}>
                  <BrickShape b={b} v="flat" />
                </motion.g>
              )
            })}
          </motion.g>
        </g>
      </svg>
      {dust && tb && (
        <div className="tp-dust" aria-hidden="true" style={{ left: Math.max(geo.board.x, tb.x - tb.h * 0.6), top: geo.gy - 40, width: Math.max(160, tb.h * 1.2) }}>
          {[0, 1, 2, 3, 4].map((k) => (
            <span key={k} style={{ left: `${k * 22}%`, animationDelay: `${k * 0.05}s` }} />
          ))}
        </div>
      )}
      {/* 吼、噴嚏、喇叭：從恐龍的嘴巴吹出幾道風到塔那邊（看得出是恐龍弄倒的，CG-2 因果） */}
      {falling && !still && dino && (dino.style === 'roar' || dino.style === 'sneeze' || dino.style === 'honk') && (
        <div className="tp-gust" aria-hidden="true" style={{ left: Math.max(0, boxes.dino.x - boxes.dino.w * 0.45), top: boxes.dino.y + boxes.dino.h * 0.12, width: boxes.dino.w * 0.6, height: boxes.dino.h * 0.4 }}>
          {[0, 1, 2].map((k) => (
            <span key={k} style={{ top: `${18 + k * 28}%`, animationDelay: `${k * 0.08}s` }} />
          ))}
        </div>
      )}
      {phase === 'ready' && tb && <div className="tp-tower-hit" data-topple-tower="" style={{ left: tb.x, top: tb.y, width: tb.w, height: tb.h }} onPointerDown={tapTower} />}
      {dino && cast.mom && <Actor dino={dino} box={boxes.dino} act={act.mom} walkFrom={walkFrom} still={still} onTap={tapDino} tag="mom" />}
      {dino && cast.baby !== 'none' && <Actor dino={dino} box={babyBox} act={act.baby} baby riding={cast.baby === 'back'} walkFrom={geo.w - boxes.baby.x + 24} still={still} onTap={tapDino} tag="baby" />}
      <AnimatePresence>{hand && <Hand key="tp-hand" x={hand.x} y={hand.y} tap={hand.tap} size={`${Math.round(Math.min(110, Math.max(70, geo.h * 0.13)))}px`} cuff="#F1D27C" />}</AnimatePresence>
    </div>
  )
}

/** 拍照（喀嚓）：按綠勾勾存作品的那一下，整個底板閃一下白光 */
export function SnapFlash({ at }: { at: number }) {
  if (!at) return null
  return <div key={at} className="tp-flash" aria-hidden="true" />
}
