import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { Shell } from '../Shell'
import { Hand } from '../Demo'
import { firstFinger } from '../NotYet'
import { useIdle } from '../idle'
import { wait, within } from '../lines'
import { DoneChoices } from '../draw/DoneChoices'
import { saveDrawing, svgThumb } from '../draw/save'
import { ANSWER_TAP, useTaps } from '../../ui/tap'
import { say, sfx } from '../../lib/audio'
import { logExplore } from '../../lib/explore'
import { go } from '../../lib/nav'
import { bedtimeIfDue } from '../../lib/session'
import { useLive, useStopInside } from '../logic/kit'
import { BH, BW, Board, PalAt, boardPoint, useGamePal, type Pt } from '../kit/Board'
import { gameSfx } from '../kit/sound'
import { DrivePickArt, Garage, Ground, Pic, PropArt, Road, WeatherOver } from './art'
import { FRESH, MIN_ROAD, PROPS, PROP_SLOTS, START, STONES, addPoint, afterDrive, atGarage, driveMs, driveRound, finishRoad, poseAt, roadLength, smooth, type DriveRound, type DriveState, type PropId } from './plan'
import { loadDrive, saveDrive } from './progress'
import '../draw/tools.css'
import '../kit/board.css'
import './drive.css'

/**
 * 畫一條路給車開（T-188，家長 2026-12-22 選定）：選一台車（今天的夥伴坐上去）→ 手指畫路（隨便畫都是一條路；點小石頭也會接過去）
 * → 按出發，車子照他畫的路開，經過水坑、小橋、小山坡，最後開進車庫：Night night, car!
 * 沒有對錯、沒有關卡、不計時，開完停在「再畫一條／回首頁」。車子是畫面上唯一在動的；減少動態時一格一格跳。
 * 沒有陪玩小字：孩子一個人就能玩（家長 2026-12-22）。作答紀錄一局一筆 explore，不進熟練判斷。
 */
export function Drive() {
  const [n, setN] = useState(0)
  return (
    <Shell station="logic" mood="idle" onExit={() => go({ name: 'logic' }, { back: true })} hideHost hint={false}>
      <DriveRoundView
        key={n}
        onAgain={() => {
          if (!bedtimeIfDue()) setN((k) => k + 1)
        }}
      />
    </Shell>
  )
}

type Phase = 'pick' | 'draw' | 'go' | 'end' | 'rest'
/** 停下來等的時間：小動物過馬路、恐龍上車 */
const STOP_MS = 1700
/** 減少動態：每隔多久跳一格 */
const HOP_MS = 420

function DriveRoundView({ onAgain }: { onAgain: () => void }) {
  const pal = useGamePal()
  const live = useLive()
  const idle = useIdle()
  useStopInside()
  const still = !!useReducedMotion()
  const tap = useTaps()
  const board = useRef<HTMLDivElement>(null)
  const scene = useRef<SVGSVGElement>(null)
  const carEl = useRef<HTMLDivElement>(null)
  const bodyEl = useRef<HTMLDivElement>(null)
  const seatEl = useRef<HTMLDivElement>(null)
  const [round, setRound] = useState<DriveRound | null>(null)
  const state = useRef<DriveState>(FRESH)
  const [phase, setPhase] = useState<Phase>('pick')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const [car, setCar] = useState('')
  const [road, setRoad] = useState<Pt[]>([])
  const roadRef = useRef(road)
  const [props, setProps] = useState<(PropId | null)[]>(PROP_SLOTS.map(() => null))
  const nextSlot = useRef(0)
  const [hand, setHand] = useState<{ x: number; y: number; tap: number } | null>(null)
  const [bang, setBang] = useState<{ n: number; x: number; y: number; kind: PropId } | null>(null)
  const [guestAt, setGuestAt] = useState<'wait' | 'busy' | 'done'>('wait')
  const [door, setDoor] = useState(0)
  const [poke, setPoke] = useState(0)
  const drawing = useRef<number | null>(null)
  const askedGo = useRef(false)
  const logged = useRef(false)
  const t0 = useRef(performance.now())
  const raf = useRef(0)

  useEffect(() => {
    let on = true
    void within(loadDrive(), 1500, FRESH).then((s) => {
      if (!on || !live.current) return
      state.current = s
      setRound(driveRound(s))
      void say('drv.pick')
    })
    return () => {
      on = false
      cancelAnimationFrame(raf.current)
      idle.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const record = (done: boolean) => {
    if (logged.current || (!done && phaseRef.current === 'pick')) return
    logged.current = true
    logExplore({
      game: 'logic-drive',
      skill: 'drive:road',
      itemId: carRef.current || 'none',
      ms: performance.now() - t0.current,
      metrics: { done: done ? 1 : 0, len: Math.round(roadLength(roadRef.current)), props: props.filter(Boolean).length, pal: pal ? 1 : 0 },
    })
  }
  const carRef = useRef('')
  const recordRef = useRef(record)
  recordRef.current = record
  useEffect(() => () => recordRef.current(false), [])

  const choose = (c: string) => {
    // 手還按著、另一隻手已經離開：在淡出的舊畫面放開、移動都不算（T-207，下面每個動作都一樣）
    if (!live.current || phaseRef.current !== 'pick' || !round) return
    carRef.current = c
    setCar(c)
    setPhase('draw')
    sfx.pop()
    gameSfx.beep()
    state.current = afterDrive(state.current, c, round.weather)
    void saveDrive(state.current).catch(() => {})
    void say('drv.draw')
    // 手從車子畫到第一顆石頭，做一次給他看（他一動手就收）
    const show = () => {
      setHand({ x: (START.x / BW) * 100, y: (START.y / BH) * 100, tap: 0 })
      window.setTimeout(() => live.current && setHand((h) => h && { x: (STONES[0].x / BW) * 100, y: (STONES[0].y / BH) * 100, tap: 1 }), 900)
      window.setTimeout(() => live.current && setHand(null), 2900)
    }
    window.setTimeout(() => live.current && !roadRef.current.length && phaseRef.current === 'draw' && show(), 900)
    idle.start({ repeat: () => live.current && void say(roadLength(roadRef.current) >= MIN_ROAD ? 'drv.go.ask' : 'drv.draw'), hint: () => live.current && show() }, { repeat: 12_000 })
  }

  const put = (r: Pt[]) => {
    roadRef.current = r
    setRoad(r)
    if (!askedGo.current && atGarage(r)) {
      askedGo.current = true
      sfx.chime(4)
      void say('drv.go.ask')
    }
  }
  const locked = () => phaseRef.current !== 'draw' || atGarage(roadRef.current)
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (!live.current) return
    if (phaseRef.current === 'rest') return setPoke((k) => k + 1)
    if ((e.target as Element).closest('button') || !firstFinger(e) || locked()) return
    drawing.current = e.pointerId
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* 抓不住就照一般的 */
    }
    idle.poke()
    setHand(null)
    const p = boardPoint(board.current, e)
    const stone = STONES.find((s) => Math.hypot(s.x - p.x, s.y - p.y) < 62)
    sfx.ink()
    put(addPoint(roadRef.current, stone ?? p))
  }
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!live.current || drawing.current !== e.pointerId || locked()) return
    idle.poke()
    put(addPoint(roadRef.current, boardPoint(board.current, e)))
  }
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    if (drawing.current === e.pointerId) drawing.current = null
  }

  const addProp = (id: PropId) => {
    if (!live.current) return
    idle.poke()
    const i = nextSlot.current++ % PROP_SLOTS.length
    setProps((ps) => ps.map((p, j) => (j === i ? id : p)))
    sfx.pop()
  }
  const redo = () => {
    if (!live.current) return
    idle.poke()
    askedGo.current = false
    sfx.whoosh()
    put([])
  }

  const full = useMemo(() => smooth(phase === 'pick' || phase === 'draw' ? (atGarage(road) ? finishRoad(road) : road) : finishRoad(road)), [road, phase])
  const ready = phase === 'draw' && roadLength(road) >= MIN_ROAD

  const place = (f: number, was: boolean) => {
    const p = poseAt(fullRef.current, f, was)
    if (carEl.current) carEl.current.style.transform = `translate(${p.x}px, ${p.y}px)`
    if (bodyEl.current) bodyEl.current.style.transform = p.left ? `rotate(${-p.tilt}deg)` : `rotate(${p.tilt}deg) scaleX(-1)`
    if (seatEl.current) seatEl.current.style.transform = `rotate(${p.left ? -p.tilt : p.tilt}deg)`
    if (carEl.current) carEl.current.dataset.left = p.left ? '1' : ''
    return p
  }
  const fullRef = useRef(full)
  fullRef.current = full

  const start = () => {
    if (!live.current || phaseRef.current !== 'draw' || roadLength(roadRef.current) < MIN_ROAD || !round) return
    idle.stop()
    setHand(null)
    setPhase('go')
    phaseRef.current = 'go'
    const r = finishRoad(roadRef.current)
    roadRef.current = r
    fullRef.current = smooth(r)
    sfx.star()
    gameSfx.beep()
    void say('drv.go')
    void drive()
  }

  const drive = async () => {
    const g = round!.guest
    const events: { at: number; run: () => Promise<void> | void }[] = props.flatMap((id, i) =>
      id
        ? [
            {
              at: PROP_SLOTS[i],
              run: () => {
                const p = poseAt(fullRef.current, PROP_SLOTS[i])
                setBang((b) => ({ n: (b?.n ?? 0) + 1, x: p.x, y: p.y, kind: id }))
                ;({ puddle: gameSfx.splash, bridge: gameSfx.bridge, ramp: gameSfx.ramp })[id]()
                void say(`drv.${id}`)
              },
            },
          ]
        : [],
    )
    if (g)
      events.push({
        // 停在客人前面一點點
        at: g.at - 60 / Math.max(300, roadLength(fullRef.current)),
        run: async () => {
          gameSfx.beep()
          setGuestAt('busy')
          await say(g.kind === 'cross' ? 'drv.cross' : 'drv.ride')
          await wait(STOP_MS / 2)
          if (!live.current) return
          setGuestAt('done')
          sfx.pop()
        },
      })
    events.sort((a, b) => a.at - b.at)
    const ms = driveMs(roadLength(fullRef.current))
    let f = 0
    let left = false
    let k = 0
    let last = performance.now()
    let hop = 0
    await wait(500)
    last = performance.now()
    while (f < 1) {
      if (!live.current) return
      const now = await new Promise<number>((r) => (raf.current = requestAnimationFrame(r)))
      if (!live.current) return
      // 切到背景再回來：不要一下跳很遠
      f = Math.min(1, f + Math.min(64, now - last) / ms)
      last = now
      if (!still || now - hop > HOP_MS || f >= 1) {
        hop = now
        left = place(f, left).left
      }
      if (k < events.length && f >= events[k].at) {
        await events[k++].run()
        last = performance.now()
      }
    }
    if (!live.current) return
    setPhase('end')
    gameSfx.bridge()
    await say('drv.done')
    for (let i = 1; i <= 8; i++) {
      if (!live.current) return
      setDoor(i / 8)
      await wait(still ? 10 : 90)
    }
    if (!live.current) return
    record(true)
    await say('drv.night')
    if (!live.current) return
    if (scene.current) void svgThumb(scene.current).then((t) => saveDrawing('drive-road', '我畫的路', t, [])).catch(() => {})
    setPhase('rest')
  }

  // 還沒出發：車子停在起點
  useEffect(() => {
    if (phase !== 'draw') return
    if (carEl.current) carEl.current.style.transform = `translate(${START.x}px, ${START.y}px)`
    if (bodyEl.current) bodyEl.current.style.transform = 'scaleX(-1)'
  }, [phase])

  if (!round) return null
  const g = round.guest
  const gp = g ? poseAt(full, g.at) : null
  return (
    <div className={`drv-view${phase === 'rest' ? ' is-rest' : ''}`} data-phase={phase} data-weather={round.weather} data-len={Math.round(roadLength(road))} data-guest={g ? `${g.kind}-${guestAt}` : undefined}>
      <Board boardRef={board} className="drv" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <svg ref={scene} viewBox={`0 0 ${BW} ${BH}`} aria-hidden="true">
          <Ground weather={round.weather} />
          <Road ps={full} weather={round.weather} />
          <Garage door={door} />
          {full.length > 8 &&
            props.map((id, i) => {
              if (!id) return null
              const p = poseAt(full, PROP_SLOTS[i])
              return (
                <g key={i} transform={`translate(${p.x} ${p.y})`} data-prop={id}>
                  <PropArt id={id} />
                </g>
              )
            })}
          {phase !== 'pick' &&
            STONES.map((s, i) => (
              <g key={i} transform={`translate(${s.x} ${s.y})`} opacity={road.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < 40) ? 0 : 1} data-stone={i}>
                <ellipse cy={6} rx={34} ry={24} fill="rgba(46,42,37,.18)" />
                <ellipse rx={32} ry={23} fill="#CFC6B8" stroke="#8D8478" strokeWidth={4} />
                <ellipse cx={-9} cy={-7} rx={11} ry={5} fill="#F3EEE4" />
              </g>
            ))}
          {/* 只給存起來的作品看：車子停在路的起點（畫面上的車子已經在車庫裡睡覺了） */}
          <g className="drv-thumb-car">{car && <Pic name={car} x={START.x} y={START.y - 20} size={110} flip />}</g>
          <WeatherOver weather={round.weather} />
        </svg>

        {/* 小動物過馬路、恐龍搭便車：車子開到了才看得到 */}
        {g && gp && phase === 'go' && guestAt !== 'done' && (
          <motion.span
            className="drv-guest"
            style={{ left: gp.x - 38, top: gp.y - 46 }}
            initial={{ y: g.kind === 'cross' ? -110 : -78 }}
            animate={g.kind === 'cross' && guestAt === 'busy' ? { y: 120 } : { y: g.kind === 'cross' ? -110 : -78 }}
            transition={{ duration: still ? 0 : 2 }}
            aria-hidden="true"
          >
            <Emoji name={g.art} />
          </motion.span>
        )}

        {phase !== 'pick' && phase !== 'end' && phase !== 'rest' && (
          <div className="drv-car" ref={carEl} data-car={car} aria-hidden="true">
            {round.weather === 'night' && <span className="drv-light" />}
            <div className="drv-seat" ref={seatEl}>
              <PalAt pal={pal} x={42} y={42} size={84} />
              {g?.kind === 'ride' && guestAt === 'done' && (
                <span className="drv-rider">
                  <Emoji name={g.art} />
                </span>
              )}
            </div>
            <div className="drv-body" ref={bodyEl}>
              <Emoji name={car} />
            </div>
          </div>
        )}
        {(phase === 'end' || phase === 'rest') && <PalAt pal={pal} x={818} y={250} size={116} />}
        {bang && (
          <span key={bang.n} className={`drv-bang is-${bang.kind}`} style={{ left: bang.x, top: bang.y }} aria-hidden="true">
            {Array.from({ length: 7 }, (_, i) => (
              <i key={i} style={{ ['--a' as string]: `${-165 + i * 25}deg` }} />
            ))}
          </span>
        )}

        {phase === 'pick' && (
          <div className="drv-pick">
            {round.cars.map((c) => (
              <button key={c} type="button" className="drv-card" data-car={c} aria-label={c} {...tap(`car:${c}`, () => choose(c))}>
                <span className="drv-flip">
                  <Emoji name={c} />
                </span>
              </button>
            ))}
            <PalAt pal={pal} x={BW / 2} y={476} size={150} />
          </div>
        )}
        {phase === 'draw' && (
          <>
            <div className="drv-tray">
              {PROPS.map((id) => (
                <button key={id} type="button" className="gb-btn drv-prop" data-prop-btn={id} aria-label={{ puddle: '水坑', bridge: '小橋', ramp: '小山坡' }[id]} {...tap(`prop:${id}`, () => addProp(id), ANSWER_TAP)}>
                  <svg viewBox="-80 -80 160 140" width="100%" height="100%" aria-hidden="true">
                    <PropArt id={id} />
                  </svg>
                </button>
              ))}
            </div>
            {road.length > 1 && (
              <button type="button" className="gb-btn drv-redo" aria-label="重畫一條路" {...tap('redo', redo)}>
                <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
                  <path d="M36 15A16 16 0 1 0 40 26" fill="none" stroke="#5B6B7E" strokeWidth={5.5} strokeLinecap="round" />
                  <path d="M38 5V17H26" fill="none" stroke="#5B6B7E" strokeWidth={5.5} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
            {ready && (
              <motion.button type="button" className="gb-btn drv-go" aria-label="出發" initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 15 }} {...tap('go', start)}>
                <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
                  <path d="M8 24H38M26 11L39 24L26 37" fill="none" stroke="#fff" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </motion.button>
            )}
          </>
        )}
        {hand && phase === 'draw' && <Hand x={hand.x} y={hand.y} tap={hand.tap} size="13%" cuff="#F2C9A8" />}
      </Board>
      {phase === 'rest' && <DoneChoices again={onAgain} againArt={<DrivePickArt car={car} />} againLabel="再畫一條路" line="drv.again" home={() => go({ name: 'home' }, { back: true })} poke={poke} />}
    </div>
  )
}
