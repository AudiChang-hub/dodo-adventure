import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Dino } from '../art/Dino'
import { GatePanel, ParentCorner } from '../ui/ParentGate'
import { overlay, overlayPanel } from '../ui/motion'
import { go, useBack } from '../lib/nav'
import { say, sfx } from '../lib/audio'
import { grantExtra, isTimeUp } from '../lib/session'
import { album, friendByKey, type OwnedSticker } from '../lib/achievements'
import { today } from '../lib/db'
import { logExplore } from '../lib/explore'
import { catOfArt, palSeed, personaOf } from '../lib/pals'
import { babyToday, currentBuddy, getPal, together } from '../lib/pals-store'
import { firstFinger } from '../games/NotYet'
import { useLive } from '../games/logic/kit'
import { HomeIcon } from '../games/Shell'
import { BackButton } from '../ui/Back'
import { PalSticker } from '../ui/PalSticker'
import { palHex, QuiltArt, safeCorner, SleepSpot } from './friends/Corner'
import './friends/pals-screens.css'

/** 手電筒的光圈（px）：找了一陣子沒找到就變大 */
const LIGHT = 150
const LIGHT_BIG = 300
/** 這麼久都沒動、沒找到：光圈變大，自己照到最近的一位旁邊 */
const HELP_MS = 30_000
/** 光圈中心離朋友這麼近就算找到 */
const FOUND_PX = 120
/** 時間用完、停在睡著的樣子：多久看一次是不是新的一天了 */
const DAY_CHECK_MS = 10_000
/** 今天的晚安做過了（平板本機）：再進來直接是大家睡著的樣子，不重玩 */
const DONE_KEY = 'dodo.bed.done'
const doneToday = () => {
  try {
    return localStorage.getItem(DONE_KEY) === today()
  } catch {
    return false
  }
}

/** 今天睡這裡的 2～3 位：今天的夥伴、今天的寶寶，再補最新的 */
function sleepersOf(): OwnedSticker[] {
  const recent = album()
    .sort((a, b) => b.ts - a.ts)
    .map((s) => s.key)
  const keys = [...new Set([currentBuddy(), babyToday(), ...recent].filter((k): k is string => !!k))]
  return keys.slice(0, 3).flatMap((k) => friendByKey(k) ?? [])
}

/**
 * 晚安（一天一次，T-206 養成設計 1-4）：每日時間到、或他在首頁點月亮、朋友卡點枕頭。家長按住右上角 3 秒可以延長。
 * 關燈 → 手指移動手電筒找到今天的夥伴和寶寶 → 拖被子蓋好（點一下也行）→ Night night, friends! → 停在大家睡著的樣子，不接下一件事。
 * 今天的時間還沒用完（他自己點月亮、枕頭進來的）：左上角有房子，隨時一步回首頁，Android 返回也一樣；時間真的用完才停在這裡，由家長延長。
 * 約 1 分鐘；沒有對錯，不做也沒關係（畫面就停在暗暗的房間）。大朋友睡自己的床邊小角落，小朋友睡大床墊，寶寶睡小籃子。
 */
export function Bedtime() {
  const [gate, setGate] = useState(false)
  const [menu, setMenu] = useState(false)
  const [pals] = useState(sleepersOf)
  const [phase, setPhase] = useState<'find' | 'tuck' | 'night'>(() => (doneToday() || !pals.length ? 'night' : 'find'))
  const [found, setFound] = useState<string[]>([])
  const [tucked, setTucked] = useState<string[]>([])
  const [help, setHelp] = useState(false)
  const [drag, setDrag] = useState<{ k: string; dx: number; dy: number } | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const dark = useRef<HTMLDivElement>(null)
  const spots = useRef(new Map<string, HTMLElement>())
  const grab = useRef<{ k: string; id: number; x: number; y: number } | null>(null)
  const started = useRef(performance.now())
  const moved = useRef(performance.now())
  const live = useLive()
  const still = useReducedMotion()
  const looks = useMemo(
    () =>
      pals.map((s) => {
        const me = personaOf(palSeed(s.key, s.def.seed), catOfArt(s.def.art))
        const p = getPal(s.key)
        return { s, hex: palHex(me.color), corner: safeCorner(p.corner, me), kind: (['basket', 'mat', 'bed'] as const)[p.shownStage] }
      }),
    [pals],
  )

  useEffect(() => {
    void say('bedtime', ...(phase === 'find' ? ['pal.bed.hi'] : []))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // 今天的時間用完了沒：用完才沒有回首頁的房子。平板放著過了一夜再打開，是新的一天就又有了
  const [up, setUp] = useState(isTimeUp)
  useEffect(() => {
    const vis = () => document.visibilityState === 'visible' && setUp(isTimeUp())
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [])
  // 螢幕一直亮著過了午夜（不會有 visibilitychange）：房子、小字、家長選單也要換（T-207）
  useEffect(() => {
    if (!up) return
    const id = window.setInterval(() => setUp(isTimeUp()), DAY_CHECK_MS)
    return () => clearInterval(id)
  }, [up])
  useBack(() => {
    if (isTimeUp()) return false
    go({ name: 'home' }, { back: true })
  })
  // 很久沒動：光圈變大
  useEffect(() => {
    if (phase !== 'find') return
    const id = window.setInterval(() => performance.now() - moved.current > HELP_MS && setHelp(true), 1000)
    return () => clearInterval(id)
  }, [phase])

  const shine = (e: RPointerEvent) => {
    if (phase !== 'find' || !firstFinger(e) || gate || menu) return
    const r = root.current?.getBoundingClientRect()
    if (!r) return
    moved.current = performance.now()
    dark.current?.style.setProperty('--x', `${e.clientX - r.left}px`)
    dark.current?.style.setProperty('--y', `${e.clientY - r.top}px`)
    for (const { s } of looks) {
      const b = spots.current.get(s.key)?.getBoundingClientRect()
      if (!b || found.includes(s.key)) continue
      if (Math.hypot(b.left + b.width / 2 - e.clientX, b.top + b.height * 0.42 - e.clientY) > Math.max(FOUND_PX, b.width * 0.42)) continue
      const next = [...found, s.key]
      setFound(next)
      setHelp(false)
      sfx.chime(next.length + 1)
      const all = next.length === looks.length
      void say('pal.bed.found', ...(all ? ['pal.bed.tuck'] : []))
      if (all) window.setTimeout(() => live.current && setPhase('tuck'), 700)
      return
    }
  }

  const tuck = (k: string) => {
    if (tucked.includes(k)) return
    const next = [...tucked, k]
    setTucked(next)
    setDrag(null)
    sfx.chime(next.length + 2)
    together(k, 'bed')
    if (next.length < looks.length) return
    try {
      localStorage.setItem(DONE_KEY, today())
    } catch {
      /* 記不住就下次再玩一次 */
    }
    logExplore({ game: 'friend-bed', skill: 'friend:bed', itemId: looks[0].s.key, answer: 'bed', ms: performance.now() - started.current, metrics: { n: next.length } })
    window.setTimeout(() => {
      if (!live.current) return
      setPhase('night')
      void say('pal.bed.night')
    }, 900)
  }
  const drop = (e: RPointerEvent) => {
    const g = grab.current
    if (!g || g.id !== e.pointerId) return
    grab.current = null
    const moved = Math.hypot(e.clientX - g.x, e.clientY - g.y)
    // 點一下、或往上拖就蓋好；往別的地方拖就回原位（沒有錯）
    if (moved < 24 || e.clientY < g.y - 30) tuck(g.k)
    else setDrag(null)
  }

  return (
    <div
      className="screen bedtime"
      ref={root}
      data-phase={phase}
      data-found={found.length}
      data-time={up ? 'up' : 'left'}
      onPointerDown={shine}
      onPointerMove={shine}
    >
      <svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden="true">
        {Array.from({ length: 26 }, (_, i) => (
          <circle key={i} cx={(i * 137) % 1200} cy={(i * 89) % 420} r={(i % 3) + 2} fill="#F3EEE4" opacity={0.25 + (i % 4) * 0.15} />
        ))}
        <circle cx={960} cy={160} r={70} fill="#F6DE95" />
        <circle cx={990} cy={140} r={62} fill="#3b4560" />
        <path d="M0 640 Q600 590 1200 640 V800 H0 Z" fill="#2F374D" />
      </svg>
      {/* 睡覺的畫面整個靜止：恐龍不起伏，z 飄上去一次就停在那裡（不一直淡入淡出） */}
      <div className="bed-dodo">
        <svg className="bed-cloud" viewBox="0 0 240 90" aria-hidden="true">
          <path d="M34 84C10 84 6 58 26 50C24 30 52 20 68 34C82 12 122 10 134 32C152 18 186 26 188 48C214 44 230 66 214 80C210 84 206 84 200 84Z" fill="#7C89AC" />
        </svg>
        <Dino who="dodo" mood="sleep" size="100%" />
      </div>
      <div className="bed-row" data-n={looks.length}>
        {looks.map(({ s, hex, corner, kind }, i) => {
          const inBed = phase === 'night' || tucked.includes(s.key)
          const up = found.includes(s.key) && !inBed
          return (
            <div
              key={s.key}
              className="bed-spot"
              data-spot={s.key}
              data-found={found.includes(s.key) ? '1' : undefined}
              data-tucked={inBed ? '1' : undefined}
              style={{ marginBottom: [0, 46, 14][i % 3] }}
              ref={(el) => {
                if (el) spots.current.set(s.key, el)
                else spots.current.delete(s.key)
              }}
            >
              <SleepSpot kind={kind} corner={corner} hex={hex} tucked={inBed}>
                <motion.span className="bed-pal" animate={up && !still ? { scale: [1, 1.12, 0.98, 1.05, 1], rotate: [0, -5, 5, 0, 0] } : {}} transition={{ duration: 1 }}>
                  <PalSticker k={s.key} def={s.def} />
                </motion.span>
              </SleepSpot>
              {phase === 'tuck' && !inBed && (
                <button
                  type="button"
                  className="bed-quilt"
                  data-quilt={s.key}
                  aria-label={`幫${s.def.zh}蓋被子`}
                  onPointerDown={(e) => {
                    if (!firstFinger(e)) return
                    grab.current = { k: s.key, id: e.pointerId, x: e.clientX, y: e.clientY }
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId)
                    } catch {
                      /* 抓不住就照點一下 */
                    }
                    setDrag({ k: s.key, dx: 0, dy: 0 })
                  }}
                  onPointerMove={(e) => {
                    const g = grab.current
                    if (g && g.id === e.pointerId) setDrag({ k: g.k, dx: e.clientX - g.x, dy: e.clientY - g.y })
                  }}
                  onPointerUp={drop}
                  onPointerCancel={() => {
                    grab.current = null
                    setDrag(null)
                  }}
                  onClick={(e) => e.detail === 0 && tuck(s.key)}
                >
                  <span className="bed-quilt-art" style={drag?.k === s.key ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}>
                    <QuiltArt kind={corner.quilt} hex={kind === 'bed' ? undefined : hex} />
                  </span>
                </button>
              )}
            </div>
          )
        })}
      </div>
      {/* 關燈：只有手電筒照到的地方看得到；都找到了燈亮一點，睡著了再暗一點 */}
      <div ref={dark} className="bed-dark" data-phase={phase} style={{ ['--r' as string]: `${help ? LIGHT_BIG : LIGHT}px` }} aria-hidden="true" />
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          style={{ position: 'absolute', left: '55%', top: '20%', fontFamily: 'Fredoka', fontSize: 40 + i * 10, color: '#F3EEE4' }}
          initial={{ y: 0, x: 0, opacity: 0 }}
          animate={{ y: -40 - i * 40, x: 14 + i * 13, opacity: 1 - i * 0.25 }}
          transition={{ duration: 2.4, delay: 0.6 + i * 0.7, ease: 'easeOut' }}
          aria-hidden="true"
        >
          z
        </motion.span>
      ))}
      {!up && !gate && !menu && (
        <div className="bed-home">
          <BackButton label="回首頁">
            <HomeIcon />
          </BackButton>
        </div>
      )}
      {!gate && !menu && <ParentCorner onOpen={() => setGate(true)} color="rgba(243,238,228,0.5)" />}
      <div className="note">{up ? '家長：按住右上角 3 秒可以延長時間' : '還有時間：點左上角的房子回首頁'}</div>
      {/* 閘門 → 延長時間的選單：同一層遮罩，只換面板（遮罩不會淡出又淡入） */}
      <AnimatePresence>
        {(gate || menu) && (
          <motion.div key="gate" className="gate-backdrop" variants={overlay} initial="initial" animate="enter" exit="exit" onPointerDown={(e) => gate && e.target === e.currentTarget && setGate(false)}>
            {gate ? (
              <GatePanel
                key="q"
                title={up ? '延長遊戲時間' : '家長'}
                onCancel={() => setGate(false)}
                onPass={() => {
                  setGate(false)
                  setMenu(true)
                }}
              />
            ) : (
              <motion.div key="menu" className="gate" variants={overlayPanel} initial="initial" animate="enter">
                <h2>要怎麼做呢？</h2>
                <p>{up ? '今天的時間已經用完了' : '今天的時間還沒用完，孩子點左上角的房子就能回去'}</p>
                <div className="row stack">
                  {!up && (
                    <button className="primary" onClick={() => go({ name: 'home' })}>
                      回首頁
                    </button>
                  )}
                  {(up ? [10, 20] : []).map((m) => (
                    <button
                      key={m}
                      className="primary"
                      onClick={() => {
                        grantExtra(m)
                        go({ name: 'home' })
                      }}
                    >
                      再玩 {m} 分鐘
                    </button>
                  ))}
                  <button onClick={() => go({ name: 'parent' })}>進入家長區</button>
                  <button onClick={() => setMenu(false)}>維持休息</button>
                </div>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
