import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MotionConfig, motion, useReducedMotion, type TargetAndTransition, type Transition } from 'motion/react'
import { onSpeakLevel, say, sfx } from '../lib/audio'
import { logAttempt } from '../lib/record'
import { finishBreak } from '../lib/session'
import type { MoveId } from '../content/lines-eyebreak'
import { friendByKey } from '../lib/achievements'
import { currentBuddy, getPal, together } from '../lib/pals-store'
import { PalSticker } from './PalSticker'
import { DIM_OPACITY, SECONDS, TIMES, moveAttempt, moveHint, nextMove } from './eyebreak-plan'
import '../art/dino.css'
import '../games/coplay.css'
import './eyebreak.css'

/**
 * 護眼休息：恐龍動一動（T-195，T-193 設計稿方向二 B）。每 10 分鐘（家長區可改）在首頁出現一次，20 秒：
 * - 豆豆說 Stand up, buddy!，接著用大圖做一次今天的動作（伸懶腰、小聲吼、拍翅膀、慢慢走轉一圈、慢慢蹲下、搖尾巴輪流），先教。
 *   全部是安靜的動作：家裡住高樓層，跺腳、跳、蹦會吵到樓下（家長 2026-12-16），豆豆自己也不跳。
 * - 約 2～3 秒後畫面變暗：不用看螢幕，眼睛一樣休息；豆豆說 Again!、One more time!，他跟大人一起再做兩次。
 * - 時間到畫面亮回來，豆豆歡呼、說他做了什麼，回到首頁。記一筆 explore 的學習紀錄（哪個動作、多久）。
 * - 今天的夥伴站在豆豆旁邊一起做（T-206）：小朋友、大朋友跟著做一樣的動作（身體的部分），寶寶還小，在旁邊搖搖拍手；做完算一次陪伴。
 * 中文只給大人看（左下角的陪玩小字），倒數是小字下面的一排小點。
 * 減少動態：豆豆不跳、不走、不晃，只擺出那個動作的樣子；畫面變暗只用淡入淡出。
 */

type Phase = 'intro' | 'show' | 'dim' | 'done'

// ── 豆豆（DodoArt 的造型，手、腳、頭、尾巴分開畫，才能做動作）──────────
const INK = '#2E2A25'
const BODY = '#8FCBAA'
const DEEP = '#5FA883'
const BELLY = '#D5EEDF'
const ACCENT = '#6DB591'
/** 後面那隻手、那隻腳：比身體暗一點，看得出在後面 */
const BODY_FAR = '#7DBB99'
const CHEEK = '#F2A9A0'
const stroke = { stroke: DEEP, strokeWidth: 3.5, strokeLinejoin: 'round' as const }

/** 手：一段二次曲線（肩膀 → 手肘 → 手掌）＋手掌。各姿勢的指令結構相同，motion 才能補間 */
type ArmShape = { d: string; paw: [number, number, number, number] }
const NEAR = {
  rest: { d: 'M158 136 Q168 142 176 142', paw: [176, 142, 9, 6.5] },
  stretch: { d: 'M158 132 Q236 108 222 18', paw: [222, 14, 10, 9] },
  cheer: { d: 'M158 132 Q232 102 230 32', paw: [230, 28, 10, 9] },
  // 小聲吼：手舉到胸前、像爪子
  claw: { d: 'M158 132 Q208 122 224 98', paw: [226, 94, 11, 9] },
  // 拍翅膀：手臂往上、往下慢慢拍
  wingUp: { d: 'M158 132 Q206 104 236 76', paw: [238, 74, 10, 8] },
  wingDown: { d: 'M158 136 Q200 150 232 160', paw: [234, 161, 10, 8] },
  // 慢慢走：手前後擺
  swingA: { d: 'M158 136 Q186 146 204 136', paw: [206, 135, 9, 7] },
  swingB: { d: 'M158 136 Q162 158 150 168', paw: [148, 170, 9, 7] },
} satisfies Record<string, ArmShape>
const FAR = {
  tucked: { d: 'M128 134 Q122 140 118 142', paw: [118, 142, 8, 6] },
  up: { d: 'M128 122 Q104 84 80 34', paw: [78, 30, 10, 9] },
  wingUp: { d: 'M128 126 Q98 102 72 82', paw: [70, 80, 10, 8] },
  wingDown: { d: 'M128 132 Q100 146 74 156', paw: [72, 157, 10, 8] },
} satisfies Record<string, ArmShape>

const EASE = [0.22, 1, 0.36, 1] as const

/**
 * 一隻手：shapes 只有一個就慢慢擺到那個姿勢；兩個以上就來回擺（loop 秒一輪）。
 * still（減少動態）：直接擺到那個姿勢，沒有過渡（T-198）。手是路徑變形（d、cx、cy），MotionConfig 的 reducedMotion 只停 transform，管不到這裡。
 */
function Arm({ shapes, fill, loop, still }: { shapes: ArmShape[]; fill: string; loop?: number; still: boolean }) {
  const many = shapes.length > 1 && loop && !still
  const t: Transition = still ? { duration: 0 } : many ? { duration: loop, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.8, ease: EASE }
  const pick = <T,>(f: (s: ArmShape) => T) => (many ? [...shapes, shapes[0]].map(f) : f(shapes[0]))
  return (
    <g>
      <motion.path initial={false} animate={{ d: pick((s) => s.d) }} transition={t} fill="none" stroke={DEEP} strokeWidth={17} strokeLinecap="round" />
      <motion.path initial={false} animate={{ d: pick((s) => s.d) }} transition={t} fill="none" stroke={fill} strokeWidth={10} strokeLinecap="round" />
      <motion.ellipse
        initial={false}
        animate={{ cx: pick((s) => s.paw[0]), cy: pick((s) => s.paw[1]), rx: pick((s) => s.paw[2]), ry: pick((s) => s.paw[3]) }}
        transition={t}
        fill={fill}
        {...stroke}
      />
    </g>
  )
}

/** 說話時嘴巴跟著開合（跟原本的豆豆一樣）；小聲吼的時候嘴巴一直張開 */
function Mouth({ roar }: { roar: boolean }) {
  const smile = useRef<SVGPathElement>(null)
  const open = useRef<SVGGElement>(null)
  useEffect(
    () =>
      onSpeakLevel((s, level) => {
        const lv = s === 'dodo' ? level : 0
        if (open.current) open.current.style.transform = `scaleY(${Math.max(0.001, lv)})`
        if (smile.current) smile.current.style.opacity = lv > 0.06 ? '0' : '1'
      }),
    [],
  )
  if (roar)
    return (
      <g className="mv-mouth" data-mouth="roar">
        <path d="M172 96 Q190 92 206 94 Q204 120 188 122 Q174 120 172 96 Z" fill="#7A3E3A" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
        <path d="M176 98 l4 7 l4 -7 M194 96 l4 7 l4 -7" fill="#fff" stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
        <ellipse cx={189} cy={115} rx={7} ry={3.6} fill="#E9908C" />
      </g>
    )
  return (
    <g className="mv-mouth">
      <path ref={smile} d="M175 101 Q188 113.75 201 100" fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      <g ref={open} style={{ transformOrigin: '188px 102px', transformBox: 'view-box', transform: 'scaleY(0.001)' }}>
        <ellipse cx={188} cy={108} rx={11} ry={9.75} fill="#7A3E3A" />
        <ellipse cx={189} cy={115} rx={6.5} ry={3.6} fill="#E9908C" />
      </g>
    </g>
  )
}

/** 每個動作：身體、頭、兩隻腳、尾巴怎麼動（一輪的關鍵影格）；still 是減少動態時擺好的樣子 */
type Part = { body: TargetAndTransition; head: TargetAndTransition; near: TargetAndTransition; far: TargetAndTransition; tail: TargetAndTransition }
const ZERO: TargetAndTransition = { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 }
const LOOP_S: Record<MoveId, number> = { stretch: 2.2, roar: 1.8, wings: 1.6, walk: 3.6, squat: 3, tail: 1.2 }

function partsOf(move: MoveId, moving: boolean, still: boolean): Part {
  const rest: Part = { body: ZERO, head: ZERO, near: ZERO, far: ZERO, tail: ZERO }
  if (!moving) return rest
  if (still) {
    // 減少動態：不動，只擺出那個動作的樣子
    switch (move) {
      case 'stretch':
        return { ...rest, head: { ...ZERO, y: -8 } }
      case 'roar':
        return { ...rest, head: { ...ZERO, rotate: -6 } }
      case 'walk':
        return { ...rest, far: { ...ZERO, y: -12 } }
      case 'wings':
        return rest
      case 'squat':
        return { ...rest, body: { ...ZERO, scaleY: 0.86, scaleX: 1.05 } }
      case 'tail':
        return { ...rest, tail: { ...ZERO, rotate: 14 } }
    }
  }
  switch (move) {
    case 'stretch':
      // 長脖子恐龍伸懶腰：整個拉高、頭往上
      return { body: { scaleY: [1, 1.07, 1.07, 1], y: [0, -4, -4, 0] }, head: { y: [0, -12, -12, 0] }, near: ZERO, far: ZERO, tail: { rotate: [0, 6, 6, 0] } }
    case 'roar':
      // 頭往上抬一下、小小聲地吼
      return { body: { y: [0, -3, 0] }, head: { rotate: [0, -8, -8, 0] }, near: ZERO, far: ZERO, tail: { rotate: [0, 8, 8, 0] } }
    case 'walk':
      // 輕輕地、慢慢走，轉一圈：腳輪流抬一點點（不踩），中間轉過去再轉回來
      return {
        body: { scaleX: [1, 1, -1, -1, 1], rotate: [0, -1.5, 0, 1.5, 0] },
        head: { rotate: [0, 2, 0, -2, 0] },
        near: { y: [0, -12, 0, -12, 0] },
        far: { y: [0, 0, -12, 0, 0] },
        tail: { rotate: [0, -6, 0, 6, 0] },
      }
    case 'wings':
      // 手臂當翅膀慢慢拍（腳不離地）
      return { body: { rotate: [0, -1, 0] }, head: { rotate: [0, -3, 0] }, near: ZERO, far: ZERO, tail: { rotate: [0, 5, 0] } }
    case 'squat':
      // 慢慢蹲下（整隻壓低）、停一下、再慢慢站起來
      return { body: { scaleY: [1, 0.84, 0.84, 1], scaleX: [1, 1.05, 1.05, 1] }, head: ZERO, near: ZERO, far: ZERO, tail: { rotate: [0, 6, 6, 0] } }
    case 'tail':
      // 扭屁股、甩尾巴
      return { body: { rotate: [0, -3, 0, 3, 0] }, head: { rotate: [0, 2, 0, -2, 0] }, near: ZERO, far: ZERO, tail: { rotate: [0, -16, 0, 16, 0] } }
  }
}

function MoverDodo({ move, phase, still }: { move: MoveId; phase: Phase; still: boolean }) {
  const moving = phase === 'show'
  const p = partsOf(move, moving, still)
  const loop: Transition = moving && !still ? { duration: LOOP_S[move], repeat: Infinity, ease: 'easeInOut' } : { duration: 0.6, ease: EASE }
  const done = phase === 'done'
  const pose = done ? 'cheer' : !moving ? 'rest' : move
  const near: ArmShape[] =
    pose === 'cheer'
      ? [NEAR.cheer]
      : pose === 'stretch'
        ? [NEAR.stretch]
        : pose === 'roar'
          ? [NEAR.claw]
          : pose === 'wings'
            ? still
              ? [NEAR.wingUp]
              : [NEAR.wingUp, NEAR.wingDown]
            : pose === 'walk'
              ? still
                ? [NEAR.swingA]
                : [NEAR.swingA, NEAR.swingB]
              : [NEAR.rest]
  const far: ArmShape[] = pose === 'cheer' || pose === 'stretch' ? [FAR.up] : pose === 'wings' ? (still ? [FAR.wingUp] : [FAR.wingUp, FAR.wingDown]) : [FAR.tucked]
  const roar = moving && move === 'roar'
  const g = (anim: TargetAndTransition, origin: [number, number], extra?: Record<string, unknown>) => ({
    initial: false as const,
    animate: anim,
    transition: loop,
    style: { originX: origin[0], originY: origin[1] },
    ...extra,
  })
  return (
    <motion.g className={`mv-dodo${done ? ' is-done' : ''}`} data-pose={pose} {...g(p.body, [0.5, 1])}>
      <Arm shapes={far} fill={BODY_FAR} loop={LOOP_S[move]} still={still} />
      {[[58, 120], [76, 106], [96, 98]].map(([x, y], i) => (
        <path key={i} d={`M${x} ${y + 6} l9 -17 l11 15 Z`} fill={ACCENT} {...stroke} />
      ))}
      <motion.g {...g(p.tail, [1, 0.5])}>
        <path d="M80 150 C52 152 24 140 6 116 C30 128 54 130 82 126 Z" fill={BODY} {...stroke} />
      </motion.g>
      <motion.g {...g(p.far, [0.5, 1])}>
        <ellipse cx={92} cy={190} rx={20} ry={15} fill={DEEP} />
      </motion.g>
      <motion.g {...g(p.near, [0.5, 1])}>
        <ellipse cx={138} cy={192} rx={19} ry={14} fill={BODY} {...stroke} />
      </motion.g>
      <g>
        <ellipse cx={114} cy={148} rx={56} ry={46} fill={BODY} {...stroke} />
        <ellipse cx={132} cy={158} rx={29} ry={31} fill={BELLY} />
      </g>
      <motion.g {...g(p.head, [0.25, 0.9])}>
        {[[116, 46], [134, 36]].map(([x, y], i) => (
          <path key={i} d={`M${x} ${y + 6} l9 -17 l11 15 Z`} fill={ACCENT} {...stroke} />
        ))}
        <ellipse cx={152} cy={82} rx={60} ry={48} fill={BODY} {...stroke} />
        <circle cx={204} cy={72} r={2.4} fill={DEEP} />
        <circle cx={196} cy={69} r={2.4} fill={DEEP} />
        {done ? (
          <path d="M158 72 Q168 57 178 72" fill="none" stroke={INK} strokeWidth={4.5} strokeLinecap="round" />
        ) : (
          <g className="eb-eye">
            <ellipse cx={168} cy={70} rx={8.2} ry={10} fill={INK} />
            <circle cx={171} cy={66.2} r={3.2} fill="#fff" />
          </g>
        )}
        <ellipse cx={184} cy={98} rx={10} ry={6} fill={CHEEK} opacity={0.85} />
        <Mouth roar={roar} />
        {/* 小聲吼：嘴巴前面兩道很淡的小弧線（是「小聲」的吼，不畫大大的聲波） */}
        {roar && (
          <motion.g initial={{ opacity: 0.25 }} animate={{ opacity: still ? 0.55 : [0.15, 0.7, 0.15] }} transition={still ? { duration: 0.4 } : { duration: LOOP_S.roar, repeat: Infinity }}>
            <path d="M216 96 q8 8 0 16" fill="none" stroke={INK} strokeOpacity={0.45} strokeWidth={3.5} strokeLinecap="round" />
            <path d="M228 92 q11 12 0 24" fill="none" stroke={INK} strokeOpacity={0.3} strokeWidth={3.5} strokeLinecap="round" />
          </motion.g>
        )}
      </motion.g>
      <Arm shapes={near} fill={BODY} loop={LOOP_S[move]} still={still} />
    </motion.g>
  )
}

// ── 背景：一層比一層淡的遠山（只是恐龍谷的感覺，沒有會動的東西）────
function Distance() {
  return (
    <svg className="eb-land" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <path d="M0 470 L120 380 L230 430 L380 300 L520 410 L640 330 L800 420 L940 310 L1080 390 L1200 350 V800 H0 Z" fill="#D6E2DA" />
      <path d="M0 520 L180 400 L330 490 L520 330 L740 500 L900 400 L1200 540 V800 H0 Z" fill="#C9D9D0" />
      <path d="M0 600 Q300 540 620 590 T1200 570 V800 H0 Z" fill="#B7CFBF" />
      <path d="M0 690 Q400 650 800 690 T1200 680 V800 H0 Z" fill="#A9C6B3" />
      <g fill="#F4F6F1" opacity={0.7}>
        <ellipse cx={240} cy={170} rx={70} ry={16} />
        <ellipse cx={290} cy={158} rx={44} ry={18} />
        <ellipse cx={860} cy={120} rx={60} ry={13} />
        <ellipse cx={900} cy={110} rx={36} ry={15} />
      </g>
    </svg>
  )
}

/** 今天的夥伴跟著動：身體的動作照豆豆的（sticker 沒有手腳）；寶寶不照做，左右搖著拍手 */
function PalMove({ move, phase, still, baby, children }: { move: MoveId; phase: Phase; still: boolean; baby: boolean; children: ReactNode }) {
  const go = phase === 'show' && !still
  const b = partsOf(move, go, still).body
  const h = partsOf(move, go, still).head
  const body: TargetAndTransition = baby ? { rotate: [0, -7, 0, 7, 0], scale: [1, 1.04, 1, 1.04, 1] } : move === 'roar' ? { ...b, rotate: h.rotate } : move === 'tail' ? { rotate: [0, -8, 0, 8, 0] } : move === 'wings' ? { rotate: [0, -6, 0, 6, 0] } : b
  return (
    <motion.div
      className="mv-pal-art"
      initial={false}
      animate={go ? body : phase === 'done' && !still ? { rotate: [0, -6, 5, 0] } : ZERO}
      transition={go ? { duration: LOOP_S[move], repeat: Infinity, ease: 'easeInOut' } : { duration: 0.8 }}
      style={{ originX: 0.5, originY: 1 }}
    >
      {children}
    </motion.div>
  )
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function EyeBreak({ onDone }: { onDone?: () => void }) {
  const [move] = useState(() => nextMove())
  const still = !!useReducedMotion()
  const [phase, setPhase] = useState<Phase>('intro')
  const [left, setLeft] = useState(SECONDS)
  const [pal] = useState(() => {
    const k = currentBuddy()
    const s = k ? friendByKey(k) : null
    return s ? { s, baby: getPal(s.key).shownStage === 0 } : null
  })
  const done = useRef(onDone)
  done.current = onDone

  // 倒數：只管 20 秒；時間到之後的那一句另外算
  useEffect(() => {
    const t0 = performance.now()
    const t = setInterval(() => setLeft(Math.max(0, SECONDS - Math.floor((performance.now() - t0) / 1000))), 250)
    return () => clearInterval(t)
  }, [])

  // 腳本：每一段用「從開始算起的時間」對齊，語音比預期長也不會把後面擠亂
  useEffect(() => {
    let alive = true
    const t0 = performance.now()
    const at = async (sec: number) => {
      const ms = sec * 1000 - (performance.now() - t0)
      if (ms > 0) await wait(ms)
      return alive
    }
    ;(async () => {
      // 站起來 → 豆豆用大圖做一次（先教）
      if (!(await at(TIMES.UP))) return
      void say('eye.mv.up', `eye.mv.${move}`)
      if (!(await at(TIMES.SHOW))) return
      setPhase('show')
      // 畫面變暗：不用看螢幕，跟大人一起做
      if (!(await at(TIMES.DIM))) return
      setPhase('dim')
      if (!(await at(TIMES.AGAIN))) return
      void say('eye.mv.again', `eye.mv.${move}`)
      if (!(await at(TIMES.LAST))) return
      void say('eye.mv.last', `eye.mv.${move}`)
      // 時間到：畫面亮回來、豆豆歡呼，說完才回到首頁
      if (!(await at(SECONDS))) return
      setPhase('done')
      sfx.star()
      await Promise.race([say('eye.mv.done'), wait(5000)])
      await wait(350)
      if (!alive) return
      together(pal?.s.key, 'move')
      void logAttempt(moveAttempt({ move, ms: performance.now() - t0 })).catch(() => {})
      finishBreak()
      done.current?.()
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <div className="screen eyebreak" style={{ zIndex: 120 }} data-move={move} data-phase={phase}>
        <Distance />
        <svg className="mv-stage" viewBox="0 0 600 500" aria-hidden="true">
          {/* 地上一圈淡淡的影子：豆豆站在這裡 */}
          <ellipse cx={300} cy={470} rx={150} ry={16} fill="rgba(46,42,37,.08)" />
          <g transform="translate(95 125) scale(1.65)">
            <MoverDodo move={move} phase={phase} still={still} />
          </g>
        </svg>

        {pal && (
          <div className="mv-pal" data-pal={pal.s.key} data-baby={pal.baby ? '1' : undefined} aria-hidden="true">
            <PalMove move={move} phase={phase} still={still} baby={pal.baby}>
              <PalSticker k={pal.s.key} def={pal.s.def} />
            </PalMove>
          </div>
        )}

        {/* 畫面變暗：不用看螢幕 */}
        <motion.div className="eb-veil" initial={{ opacity: 0 }} animate={{ opacity: phase === 'dim' ? DIM_OPACITY : 0 }} transition={{ duration: phase === 'dim' ? 1.6 : 1, ease: 'easeInOut' }} />

        {/* 給大人的小字＋低調的倒數 */}
        <motion.div className="eb-corner" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.4 }}>
          <p className="coplay-hint" aria-hidden="true">
            <span className="coplay-tag">動一動</span>
            {moveHint(move)}
          </p>
          <div className="eb-count" role="timer" aria-label={`還有 ${left} 秒`}>
            {Array.from({ length: SECONDS / 2 }, (_, i) => (
              <i key={i} className={i < Math.ceil(left / 2) ? 'on' : undefined} />
            ))}
          </div>
        </motion.div>
      </div>
    </MotionConfig>
  )
}
