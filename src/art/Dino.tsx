import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { onSpeakLevel } from '../lib/audio'
import { useNotYetBeat } from '../games/NotYet'
import type { Speaker } from '../content/lines'
import { cheerPose, useCheerMove, type CheerMove, type CheerPart } from './dino-cheer'
import './dino.css'

export type Mood = 'idle' | 'happy' | 'cheer' | 'sleep' | 'peek'

const INK = '#2E2A25'
const CHEEK = '#F2A9A0'
const MOUTH = '#7A3E3A'
const TONGUE = '#E9908C'

const PAL = {
  dodo: { body: '#8FCBAA', deep: '#5FA883', belly: '#D5EEDF', accent: '#6DB591' },
  bobo: { body: '#F0B088', deep: '#D38A5E', belly: '#F9DCC6', accent: '#F7D0AF', horn: '#FFF4E2', dot: '#E8A47C' },
  momo: { body: '#A3C4E4', deep: '#6F9CC8', belly: '#D8E7F5', accent: '#C6DCF0' },
}

/** 嘴巴：說話時依音量張開，平常是微笑。still：只畫微笑（故事插畫：不跟著旁白開合） */
function Mouth({ who, x, y, w, still }: { who: Speaker; x: number; y: number; w: number; still?: boolean }) {
  if (still) return <path d={`M${x - w} ${y - 3} Q${x} ${y + w * 0.75} ${x + w} ${y - 4}`} fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
  return <TalkingMouth who={who} x={x} y={y} w={w} />
}

function TalkingMouth({ who, x, y, w }: { who: Speaker; x: number; y: number; w: number }) {
  const smile = useRef<SVGPathElement>(null)
  const open = useRef<SVGGElement>(null)
  useEffect(
    () =>
      onSpeakLevel((s, level) => {
        const lv = s === who ? level : 0
        if (open.current) open.current.style.transform = `scaleY(${Math.max(0.001, lv)})`
        if (smile.current) smile.current.style.opacity = lv > 0.06 ? '0' : '1'
      }),
    [who],
  )
  return (
    <g>
      <path ref={smile} d={`M${x - w} ${y - 3} Q${x} ${y + w * 0.75} ${x + w} ${y - 4}`} fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      <g ref={open} style={{ transformOrigin: `${x}px ${y - 2}px`, transformBox: 'view-box', transform: 'scaleY(0.001)' }}>
        <ellipse cx={x} cy={y + 4} rx={w * 0.85} ry={w * 0.75} fill={MOUTH} />
        <ellipse cx={x + 1} cy={y + w * 0.55 + 4} rx={w * 0.5} ry={w * 0.28} fill={TONGUE} />
      </g>
    </g>
  )
}

function Eye({ x, y, r, mood, still }: { x: number; y: number; r: number; mood: Mood; still?: boolean }) {
  if (mood === 'sleep')
    return <path d={`M${x - r} ${y} Q${x} ${y + r} ${x + r} ${y}`} fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
  if (mood === 'cheer')
    return <path d={`M${x - r} ${y + 2} Q${x} ${y - r * 1.3} ${x + r} ${y + 2}`} fill="none" stroke={INK} strokeWidth={4.5} strokeLinecap="round" />
  return (
    <g className={still ? undefined : 'dino-blink'} style={still ? undefined : { transformOrigin: `${x}px ${y}px` }}>
      <ellipse cx={x} cy={y} rx={r * 0.82} ry={r} fill={INK} />
      <circle cx={x + r * 0.3} cy={y - r * 0.38} r={r * 0.32} fill="#fff" />
    </g>
  )
}

interface ArtProps {
  mood: Mood
  still?: boolean
  /** 這一次慶祝的動作（T-212，./dino-cheer.ts） */
  move?: CheerMove | null
}

const REST = { rotate: 0 }

/**
 * 慶祝時會自己轉的部位（頭、尾巴），(x, y) 是轉的軸、整張圖的座標。平常不動，看起來跟沒有這一層一樣；
 * 靜止的圖（still）不包這一層。
 */
function Joint({ who, part, x, y, still, move, children }: { who: Speaker; part: CheerPart; x: number; y: number; still?: boolean; move?: CheerMove | null; children: ReactNode }) {
  if (still) return <>{children}</>
  return (
    <motion.g style={{ originX: `${x}px`, originY: `${y}px`, transformBox: 'view-box' }} animate={(move && cheerPose(who, move)[part]) || REST}>
      {children}
    </motion.g>
  )
}

export function DodoArt({ mood, still, move }: ArtProps) {
  const p = PAL.dodo
  const s = { stroke: p.deep, strokeWidth: 3.5, strokeLinejoin: 'round' as const }
  const spike = (x: number, y: number) => <path key={x} d={`M${x} ${y + 6} l9 -17 l11 15 Z`} fill={p.accent} {...s} />
  const joint = { who: 'dodo' as const, still, move }
  // 頭上的刺畫在身體後面，跟頭同一個軸一起轉
  const head = { ...joint, part: 'head' as const, x: 136, y: 118 }
  const tail = { ...joint, part: 'tail' as const, x: 86, y: 138 }
  const arm = move && cheerPose('dodo', move).arm
  return (
    <g>
      <Joint {...tail}>{spike(58, 120)}</Joint>
      {spike(76, 106)}
      {spike(96, 98)}
      <Joint {...head}>
        {spike(116, 46)}
        {spike(134, 36)}
      </Joint>
      <Joint {...tail}>
        <path d="M80 150 C52 152 24 140 6 116 C30 128 54 130 82 126 Z" fill={p.body} {...s} />
      </Joint>
      <ellipse cx={92} cy={190} rx={20} ry={15} fill={p.deep} />
      <ellipse cx={138} cy={192} rx={19} ry={14} fill={p.body} {...s} />
      <g>
        <ellipse cx={114} cy={148} rx={56} ry={46} fill={p.body} {...s} />
        <ellipse cx={132} cy={158} rx={29} ry={31} fill={p.belly} />
      </g>
      {/* 原點是整張圖的座標：transformBox 要是 view-box（motion 對 SVG 預設 fill-box，原點會變成相對手臂自己的框，歡呼時手臂飛到身體外面） */}
      {still ? (
        // 故事插畫：手臂直接畫在最後的位置（不轉、不彈，紙感螢幕）
        <g transform={mood === 'cheer' ? 'rotate(-70 150 140)' : undefined}>
          <ellipse cx={156} cy={140} rx={11} ry={6.5} fill={p.body} {...s} />
        </g>
      ) : (
        <motion.g
          style={{ originX: '150px', originY: '140px', transformBox: 'view-box' }}
          // 揮手時換成長一點的那隻（下面），短的先縮起來，不會同一邊有兩隻
          animate={{ rotate: mood === 'cheer' ? -70 : 0, ...(arm && { scale: [1, 0, 0, 1] }) }}
          transition={{ type: 'spring', stiffness: 260, damping: 12, ...(arm && { scale: { duration: arm.transition.duration, times: [0, 0.12, 0.9, 1] } }) }}
        >
          <ellipse cx={156} cy={140} rx={11} ry={6.5} fill={p.body} {...s} />
        </motion.g>
      )}
      {/* 揮手：平常的手太短、舉起來被頭擋住，揮的時候伸一隻長一點的出來，揮完收回去 */}
      {arm && (
        <motion.g data-cheer-arm style={{ originX: '152px', originY: '142px', transformBox: 'view-box' }} initial={{ scale: 0 }} animate={arm}>
          {/* 肩膀那一頭不描邊，跟身體連在一起；前面圓圓的是手掌 */}
          <path d="M152 134 Q180 137 197 134 A11.5 11.5 0 1 1 199 151 Q178 152 152 150" fill={p.body} {...s} strokeLinecap="round" />
        </motion.g>
      )}
      <Joint {...head}>
        <ellipse cx={152} cy={82} rx={60} ry={48} fill={p.body} {...s} />
        <circle cx={204} cy={72} r={2.4} fill={p.deep} />
        <circle cx={196} cy={69} r={2.4} fill={p.deep} />
        <Eye x={168} y={70} r={10} mood={mood} still={still} />
        <ellipse cx={184} cy={98} rx={10} ry={6} fill={CHEEK} opacity={0.85} />
        <Mouth who="dodo" x={188} y={104} w={13} still={still} />
      </Joint>
    </g>
  )
}

export function BoboArt({ mood, still, move }: ArtProps) {
  const p = PAL.bobo
  const joint = { who: 'bobo' as const, still, move }
  const s = { stroke: p.deep, strokeWidth: 3.5, strokeLinejoin: 'round' as const }
  const dots = [-150, -120, -90, -60, -30, 0, 30].map((a) => {
    const r = (a * Math.PI) / 180
    return [160 + Math.cos(r) * 42, 88 + Math.sin(r) * 42]
  })
  return (
    <g>
      <Joint {...joint} part="tail" x={76} y={141}>
        <path d="M70 150 C44 152 22 142 8 124 C28 134 50 136 72 132 Z" fill={p.body} {...s} />
      </Joint>
      <ellipse cx={84} cy={190} rx={15} ry={13} fill={p.deep} />
      <ellipse cx={158} cy={192} rx={15} ry={13} fill={p.deep} />
      <ellipse cx={108} cy={192} rx={16} ry={14} fill={p.body} {...s} />
      <ellipse cx={184} cy={190} rx={16} ry={14} fill={p.body} {...s} />
      <g>
        <ellipse cx={126} cy={150} rx={72} ry={44} fill={p.body} {...s} />
        <ellipse cx={138} cy={166} rx={40} ry={19} fill={p.belly} />
      </g>
      <Joint {...joint} part="head" x={146} y={122}>
        <circle cx={160} cy={88} r={54} fill={p.accent} {...s} />
        {dots.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={6} fill={p.dot} />
        ))}
        <path d="M176 76 L168 30 L192 72 Z" fill={p.horn} {...s} />
        <path d="M200 78 L210 34 L218 82 Z" fill={p.horn} {...s} />
        <ellipse cx={192} cy={108} rx={48} ry={38} fill={p.body} {...s} />
        <path d="M228 98 L250 84 L236 112 Z" fill={p.horn} {...s} />
        <Eye x={200} y={100} r={9.5} mood={mood} still={still} />
        <ellipse cx={216} cy={124} rx={10} ry={6} fill={CHEEK} opacity={0.85} />
        <Mouth who="bobo" x={214} y={130} w={12} still={still} />
      </Joint>
    </g>
  )
}

export function MomoArt({ mood, still, move }: ArtProps) {
  const p = PAL.momo
  const joint = { who: 'momo' as const, still, move }
  const neckMove = move && cheerPose('momo', move).neck
  const s = { stroke: p.deep, strokeWidth: 3.5, strokeLinejoin: 'round' as const }
  const neck = 'M146 170 C164 132 166 92 178 60'
  return (
    <g>
      <Joint {...joint} part="tail" x={66} y={182}>
        <path d="M60 190 C36 194 16 186 4 172 C22 178 42 178 62 174 Z" fill={p.body} {...s} />
      </Joint>
      <ellipse cx={80} cy={222} rx={14} ry={12} fill={p.deep} />
      <ellipse cx={140} cy={224} rx={14} ry={12} fill={p.deep} />
      <ellipse cx={100} cy={224} rx={15} ry={13} fill={p.body} {...s} />
      <ellipse cx={162} cy={222} rx={15} ry={13} fill={p.body} {...s} />
      <g>
        <ellipse cx={114} cy={188} rx={62} ry={38} fill={p.body} {...s} />
        <ellipse cx={124} cy={202} rx={36} ry={16} fill={p.belly} />
        <circle cx={90} cy={176} r={8} fill={p.accent} />
        <circle cx={112} cy={166} r={6} fill={p.accent} />
        <circle cx={72} cy={192} r={5} fill={p.accent} />
      </g>
      <motion.g
        style={{ originX: '146px', originY: '170px', transformBox: 'view-box' }}
        animate={!still && neckMove ? neckMove : { rotate: !still && mood === 'peek' ? [0, -4, 0] : 0 }}
        // 探頭：歪一下頭就停（不一直晃）；故事插畫（still）不動
        transition={{ duration: still ? 0 : mood === 'peek' ? 3 : 0.8, ease: 'easeInOut' }}
      >
        <path d={neck} fill="none" stroke={p.deep} strokeWidth={41} strokeLinecap="round" />
        <path d={neck} fill="none" stroke={p.body} strokeWidth={34} strokeLinecap="round" />
        <circle cx={162} cy={124} r={5} fill={p.accent} />
        <circle cx={170} cy={96} r={4} fill={p.accent} />
        <Joint {...joint} part="head" x={178} y={58}>
          <ellipse cx={190} cy={52} rx={36} ry={25} fill={p.body} {...s} />
          <ellipse cx={180} cy={28} rx={5} ry={8} fill={p.body} {...s} />
          <Eye x={196} y={44} r={8} mood={mood} still={still} />
          <ellipse cx={210} cy={60} rx={8} ry={5} fill={CHEEK} opacity={0.85} />
          <Mouth who="momo" x={208} y={64} w={9} still={still} />
        </Joint>
      </motion.g>
    </g>
  )
}

export const DINO_BOX: Record<Speaker, { w: number; h: number }> = {
  dodo: { w: 230, h: 210 },
  bobo: { w: 258, h: 210 },
  momo: { w: 236, h: 240 },
}

export const DINO_NAME: Record<Speaker, string> = { dodo: '豆豆', bobo: '波波', momo: '莫莫' }
/** 英文名字（台詞裡叫的，T-137 名牌用） */
export const DINO_EN: Record<Speaker, string> = { dodo: 'Dodo', bobo: 'Bobo', momo: 'Momo' }

/** still：完全靜止（故事插畫用，T-127：不眨眼、嘴巴不跟著旁白開合、手臂不轉；紙感螢幕一句只有一個角色動） */
export function DinoArt({ who, ...art }: ArtProps & { who: Speaker }) {
  if (who === 'bobo') return <BoboArt {...art} />
  if (who === 'momo') return <MomoArt {...art} />
  return <DodoArt {...art} />
}

interface DinoProps {
  who: Speaker
  mood?: Mood
  size?: number | string
  flip?: boolean
  onTap?: () => void
  style?: CSSProperties
  className?: string
}

/** 單獨一隻恐龍：出現時眨一次眼、說話時嘴巴會動；開心時跳兩下就停（不一直動）；慶祝的動作每次換一種（T-212，./dino-cheer.ts） */
export function Dino({ who, mood = 'idle', size = 220, flip, onTap, style, className }: DinoProps) {
  const box = DINO_BOX[who]
  const move = useCheerMove(who, mood === 'cheer')
  // 還不能動手時被點了，點一下頭：平常換 key 重來一次；慶祝到一半不能換（整隻會重頭播），key 不動、只把點頭的動作再給一次
  const nod = useNotYetBeat()
  const [seen, setSeen] = useState({ nod, key: nod })
  const beat = seen.nod === nod ? seen : { nod, key: move ? seen.key : nod }
  if (beat !== seen) setSeen(beat)
  return (
    <motion.svg
      className={className}
      viewBox={`0 0 ${box.w} ${box.h}`}
      width={size}
      // 慶祝時整隻的動作以腳底為軸，腳不離地
      style={{ display: 'block', overflow: 'visible', originX: 0.5, originY: 1, ...style }}
      animate={
        move
          ? { y: 0, ...cheerPose(who, move).body }
          : mood === 'happy'
            ? { y: [0, -10, 0], transition: { duration: 1.4, repeat: 1, ease: 'easeInOut' } }
            : { y: 0 }
      }
      onPointerDown={onTap}
      role={onTap ? 'button' : 'img'}
      aria-label={DINO_NAME[who]}
      data-cheer-move={move ?? undefined}
    >
      <g transform={flip ? `translate(${box.w} 0) scale(-1 1)` : undefined}>
        {/* 還不能動手時被點了：點一下頭（「等一下、先看我」，games/NotYet 的 useNotYetBeat），一次就停 */}
        <motion.g
          key={beat.key}
          style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
          // 數值差一點點，motion 才知道要再點一次
          animate={nod ? { rotate: [0, -5, 3 + ((nod - beat.key) % 2) / 100, 0] } : {}}
          transition={{ duration: 0.55, ease: 'easeInOut' }}
        >
          <DinoArt who={who} mood={mood} move={move} />
        </motion.g>
      </g>
    </motion.svg>
  )
}
