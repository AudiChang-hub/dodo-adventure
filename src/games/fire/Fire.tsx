import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { Sparkles } from '../../ui/Sparkles'
import { Shell } from '../Shell'
import { Hand } from '../Demo'
import { firstFinger } from '../NotYet'
import { useIdle } from '../idle'
import { wait, within } from '../lines'
import { DoneChoices } from '../draw/DoneChoices'
import { useTaps } from '../../ui/tap'
import { say, sfx } from '../../lib/audio'
import { logExplore } from '../../lib/explore'
import { go } from '../../lib/nav'
import { bedtimeIfDue } from '../../lib/session'
import { useLive, useStopInside } from '../logic/kit'
import { BH, BW, Board, PalAt, boardPoint, useGamePal, type Pt } from '../kit/Board'
import { gameSfx } from '../kit/sound'
import { FirePickArt, Ladder, PlaceArt, SmokeArt, Station, Truck } from './art'
import { FRESH, NOZZLE, SCENES, WET_PER_SEC, WET_TAP, allClear, arcD, fireRound, ladderTo, nextSmoke, spray, type FireRound, type Smoke } from './plan'
import { loadFire, saveFire } from './progress'
import '../draw/tools.css'
import '../kit/board.css'
import '../drive/drive.css'
import './fire.css'

/**
 * 消防車救援（家長 2026-12-22 選定，溫和版）：鈴叮一聲，點消防車出發（警笛小聲、短短一下）→ 按住噴水，煙變小、不見
 * → 點梯子，梯子升上去，朋友滑下來說 Thank you! → 開回去喝水休息。被幫忙的是今天的夥伴；偶爾是一隻小貓、一顆大西瓜。
 * 冒煙的是烤肉、蠟燭、營火；不燒房子、沒有人受傷。煙不會變大、不計時、沒有失敗。沒有陪玩小字（孩子一個人就能玩）。
 */
export function Fire() {
  const [n, setN] = useState(0)
  return (
    <Shell station="logic" mood="idle" onExit={() => go({ name: 'logic' }, { back: true })} hideHost hint={false}>
      <FireView
        key={n}
        onAgain={() => {
          if (!bedtimeIfDue()) setN((k) => k + 1)
        }}
      />
    </Shell>
  )
}

type Phase = 'station' | 'leave' | 'spray' | 'ladder' | 'save' | 'home' | 'rest'
const PAL = 150

function FireView({ onAgain }: { onAgain: () => void }) {
  const pal = useGamePal()
  const live = useLive()
  const idle = useIdle()
  useStopInside()
  const still = !!useReducedMotion()
  const tap = useTaps()
  const board = useRef<HTMLDivElement>(null)
  const [round, setRound] = useState<FireRound | null>(null)
  const [phase, setPhaseState] = useState<Phase>('station')
  const phaseRef = useRef<Phase>('station')
  /** 現在是不是這一步（等語音回來以後再看一次） */
  const at = (p: Phase) => phaseRef.current === p
  const setPhase = (p: Phase) => {
    phaseRef.current = p
    setPhaseState(p)
  }
  const [smokes, setSmokes] = useState<Smoke[]>([])
  const smokesRef = useRef<Smoke[]>([])
  const [aim, setAim] = useState<Pt | null>(null)
  const aimRef = useRef<Pt | null>(null)
  const finger = useRef<number | null>(null)
  const [hand, setHand] = useState<Pt | null>(null)
  const [down, setDown] = useState(false)
  const [poke, setPoke] = useState(0)
  const t0 = useRef(performance.now())
  const logged = useRef(false)
  const sprays = useRef(0)
  const hushed = useRef(0)

  useEffect(() => {
    let on = true
    void within(loadFire(), 1500, FRESH).then((s) => {
      if (!on || !live.current) return
      const r = fireRound(s, !!pal)
      setRound(r)
      const list = SCENES[r.place].smokes.map((p) => ({ ...p, hp: 1 }))
      smokesRef.current = list
      setSmokes(list)
      void saveFire({ place: r.place, rounds: s.rounds + 1 }).catch(() => {})
      gameSfx.bridge()
      void say('fr.bell')
      idle.start({ repeat: () => live.current && void say('fr.bell'), hint: () => setHand({ x: 560, y: 380 }) }, { repeat: 9000, hint: 4000 })
    })
    return () => {
      on = false
      idle.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const record = (done: boolean) => {
    if (logged.current || (!done && phaseRef.current === 'station')) return
    logged.current = true
    logExplore({ game: 'logic-fire', skill: 'fire:rescue', itemId: round?.place ?? 'none', answer: round?.who, ms: performance.now() - t0.current, metrics: { done: done ? 1 : 0, sprays: sprays.current, pal: round?.who === 'pal' ? 1 : 0, helped: hushed.current } })
  }
  const recordRef = useRef(record)
  recordRef.current = record
  useEffect(() => () => recordRef.current(false), [])

  const leave = async () => {
    // 手還按著、另一隻手已經離開：在淡出的舊畫面放開、移動都不算（T-207，下面每個動作都一樣）
    if (!live.current || phaseRef.current !== 'station' || !round) return
    idle.stop()
    setHand(null)
    setPhase('leave')
    gameSfx.siren()
    await Promise.all([say('fr.go'), wait(still ? 700 : 1900)])
    if (!live.current) return
    setPhase('spray')
    await say(`fr.${round.place}`, 'fr.spray')
    if (!live.current || !at('spray')) return
    if (!sprays.current) pointAt()
    idle.start(
      {
        repeat: () => live.current && void say('fr.spray'),
        // 發呆：煙自己小一點，手再指一次（不會卡住）
        hint: () => {
          if (!live.current) return
          const s = nextSmoke(smokesRef.current)
          if (!s) return
          hushed.current++
          wet(s, 0.34)
          pointAt()
        },
      },
      { repeat: 10_000, hint: 6000, again: 9000 },
    )
  }
  const pointAt = () => {
    const s = nextSmoke(smokesRef.current)
    if (s && phaseRef.current === 'spray') setHand({ x: s.x, y: s.y - 60 })
  }

  const wet = (p: Pt, amount: number) => {
    if (phaseRef.current !== 'spray') return
    const was = smokesRef.current
    const now = spray(was, p, amount)
    if (now.some((s, i) => s.hp !== was[i].hp)) {
      smokesRef.current = now
      setSmokes(now)
      if (now.some((s, i) => s.hp === 0 && was[i].hp > 0)) gameSfx.puff()
    }
    if (allClear(now)) void cleared()
  }
  const cleared = async () => {
    setPhase('ladder')
    idle.stop()
    setHand(null)
    sfx.star()
    // 手還按著的話水停一下
    window.setTimeout(() => live.current && stopWater(), 250)
    await say('fr.clear', 'fr.ladder')
    if (!live.current || phaseRef.current !== 'ladder') return
    idle.start({ repeat: () => live.current && void say('fr.ladder'), hint: () => setHand({ x: 170, y: 300 }) }, { repeat: 9000, hint: 4000 })
  }
  const climb = async () => {
    if (!live.current || phaseRef.current !== 'ladder' || !round) return
    idle.stop()
    setHand(null)
    setPhase('save')
    gameSfx.ladder()
    await Promise.all([say('fr.up'), wait(still ? 300 : 1300)])
    if (!live.current) return
    setDown(true)
    gameSfx.slide()
    await wait(still ? 200 : 1100)
    if (!live.current) return
    sfx.milestone()
    await say(...(round.who === 'pal' ? [] : [`fr.${round.who}`]), 'fr.thanks')
    if (!live.current) return
    setPhase('home')
    record(true)
    await say('fr.home')
    await wait(600)
    if (live.current) setPhase('rest')
  }

  // 按住噴水：每一格時間煙小一點
  useEffect(() => {
    if (!aim) return
    let last = performance.now()
    const id = window.setInterval(() => {
      // 手還按著就離開：淡出的時候不再噴
      if (!live.current) return
      const now = performance.now()
      const p = aimRef.current
      if (p) {
        gameSfx.spray()
        wet(p, ((now - last) / 1000) * WET_PER_SEC)
      }
      last = now
    }, 90)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!aim])
  const stopWater = () => {
    finger.current = null
    aimRef.current = null
    setAim(null)
  }
  const water = (e: RPointerEvent<HTMLDivElement>) => {
    const p = boardPoint(board.current, e)
    // 車子這邊不噴（噴自己的車頭）
    aimRef.current = { x: Math.max(NOZZLE.x + 160, Math.min(BW - 20, p.x)), y: Math.max(40, Math.min(BH - 30, p.y)) }
    setAim(aimRef.current)
  }
  const press = (e: RPointerEvent<HTMLDivElement>) => {
    if (!live.current) return
    if (phaseRef.current === 'rest') return setPoke((k) => k + 1)
    if (phaseRef.current !== 'spray' || !firstFinger(e)) return
    finger.current = e.pointerId
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* 抓不住就照一般的 */
    }
    idle.poke()
    setHand(null)
    sprays.current++
    water(e)
    if (aimRef.current) wet(aimRef.current, WET_TAP)
  }
  const drag = (e: RPointerEvent<HTMLDivElement>) => {
    if (!live.current || finger.current !== e.pointerId || phaseRef.current !== 'spray') return
    idle.poke()
    water(e)
  }
  const lift = (e: RPointerEvent<HTMLDivElement>) => {
    if (finger.current === e.pointerId) window.setTimeout(stopWater, 160)
  }

  if (!round) return null
  const sc = SCENES[round.place]
  const lad = ladderTo(sc)
  const out = phase !== 'station' && phase !== 'leave'
  // 朋友滑下來、喝水的時候梯子收回車上
  const up = phase === 'save'
  const spot = down ? { x: 500, y: 470 } : sc.perch
  return (
    <div className={`fr-view${phase === 'rest' ? ' is-rest' : ''}`} data-phase={phase} data-place={round.place} data-who={round.who} data-left={smokes.filter((s) => s.hp > 0).length}>
      <Board boardRef={board} className="fr" onPointerDown={press} onPointerMove={drag} onPointerUp={lift} onPointerCancel={lift}>
        {!out ? (
          <>
            <svg viewBox={`0 0 ${BW} ${BH}`} aria-hidden="true">
              <Station />
            </svg>
            <motion.button
              type="button"
              className="fr-truck-btn"
              aria-label="消防車出發"
              initial={false}
              animate={phase === 'leave' ? { x: still ? 0 : 900 } : { x: 0 }}
              transition={{ duration: still ? 0 : 1.7, ease: 'easeIn' }}
              {...tap('truck', () => void leave())}
            >
              <svg viewBox="-6 10 310 182" width="100%" height="100%" aria-hidden="true">
                <g transform="translate(20 58)">
                  <Ladder len={130} />
                </g>
                <Truck blink={phase === 'leave'} />
              </svg>
            </motion.button>
          </>
        ) : (
          <>
            <svg viewBox={`0 0 ${BW} ${BH}`} aria-hidden="true">
              <PlaceArt place={round.place} night={round.night} />
              {smokes.map((s, i) => s.hp > 0 && (
                <g key={i} transform={`translate(${s.x} ${s.y})`} data-smoke={i}>
                  <SmokeArt hp={s.hp} />
                </g>
              ))}
            </svg>
            <div className="fr-friend" style={{ left: spot.x - PAL / 2, top: spot.y - PAL / 2, transition: still ? 'none' : undefined }} data-down={down ? '1' : undefined}>
              {round.who === 'pal' ? <PalAt pal={pal} x={PAL / 2} y={PAL / 2} size={PAL} /> : <Emoji name={round.who === 'cat' ? 'cat' : 'watermelon'} />}
              {down && (
                <span className="fr-spark" aria-hidden="true">
                  <Sparkles count={14} />
                </span>
              )}
            </div>
            <svg viewBox={`0 0 ${BW} ${BH}`} aria-hidden="true" className="fr-front">
              {/* 梯子：平常收在車上，點了升到朋友旁邊 */}
              <g className={`fr-lad${still ? ' is-still' : ''}`} style={{ transform: up ? `translate(${sc.foot.x}px, ${sc.foot.y}px) rotate(${lad.deg}deg) scaleX(1)` : `translate(70px, 420px) rotate(0deg) scaleX(${(150 / lad.len).toFixed(3)})` }} data-up={up ? '1' : undefined}>
                <Ladder len={lad.len} />
              </g>
              <g transform="translate(50 366)">
                <Truck blink />
              </g>
              {aim && (
                <g fill="none" strokeLinecap="round" data-water="">
                  <path d={arcD(aim)} stroke="#7DB3DA" strokeWidth={22} />
                  <path d={arcD(aim)} stroke="#CBE3F3" strokeWidth={9} strokeDasharray="22 16" className={still ? undefined : 'fr-flow'} />
                  <g fill="#7DB3DA">
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <circle key={i} cx={aim.x + Math.cos(i * 1.05) * 34} cy={aim.y + Math.sin(i * 1.05) * 26} r={8 - (i % 3)} />
                    ))}
                  </g>
                </g>
              )}
              {(phase === 'home' || phase === 'rest') && (
                <g data-drinks="">
                  {[430, 610].map((x) => (
                    <g key={x} transform={`translate(${x} 508)`} stroke="#2E2A25" strokeWidth={4} strokeLinejoin="round">
                      <path d="M-20 -26H20L15 28H-15Z" fill="#EAF4FA" />
                      <path d="M-17.5 -6H17.5L15 28H-15Z" fill="#8FC1E3" stroke="none" />
                    </g>
                  ))}
                </g>
              )}
            </svg>
            <AnimatePresence>
              {phase === 'ladder' && (
                <motion.button type="button" className="gb-btn fr-ladder" aria-label="升梯子" initial={{ scale: 0.4 }} animate={{ scale: 1 }} exit={{ scale: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }} {...tap('ladder', () => void climb())}>
                  <svg viewBox="-8 -70 90 90" width="100%" height="100%" aria-hidden="true">
                    <g transform="translate(6 10) rotate(-48) scale(.62)">
                      <Ladder len={150} />
                    </g>
                  </svg>
                </motion.button>
              )}
            </AnimatePresence>
          </>
        )}
        {hand && <Hand x={(hand.x / BW) * 100} y={(hand.y / BH) * 100} beckon size="13%" cuff="#F2C9A8" />}
      </Board>
      {phase === 'rest' && <DoneChoices again={onAgain} againArt={<FirePickArt />} againLabel="再幫忙一次" line="fr.again" home={() => go({ name: 'home' }, { back: true })} poke={poke} />}
    </div>
  )
}
