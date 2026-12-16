// 挖恐龍化石的圖（T-186）：骨頭、骨架、長出顏色的恐龍、驚喜的東西、遊戲角選單的卡片。
// 恐龍的形狀沿用著色本（draw/pictures-dino.ts）自己畫的輪廓：區塊大、線條粗，跟 App 其他恐龍同一種畫風。
// 座標都是恐龍框（x 0～340、地面 y 245，面向右邊）。
import { useId, type ReactNode } from 'react'
import { FOSSIL_DINOS, boneBox, partColor, pathBox, speciesOf, SURPRISE_SIZE, type FossilDino, type Place, type Surprise } from './plan'
import { ell } from '../draw/shapes'

export const INK = '#2E2A25'
const BONE = '#F4ECD8'
const BONE_LINE = '#6E5A42'
const BONE_STRIPE = '#D9C8A5'

/**
 * 一個部位畫成骨頭：骨頭白、深褐色外框，裡面一節一節（橫的骨頭直紋、直的骨頭橫紋）。
 * 腿骨兩端加圓圓的骨頭頭（一看就是「骨頭」）；拼好長出顏色時骨架整個藏起來，骨頭頭不會露在恐龍外面。
 */
function BonePart({ d, uid, knobs }: { d: string; uid: string; knobs: boolean }) {
  const b = pathBox(d)
  const tall = b.h > b.w * 1.15
  const step = 15
  const lines: ReactNode[] = []
  if (tall) for (let y = b.y + step; y < b.y + b.h; y += step) lines.push(<line key={y} x1={b.x - 4} x2={b.x + b.w + 4} y1={y} y2={y} />)
  else for (let x = b.x + step; x < b.x + b.w; x += step) lines.push(<line key={x} x1={x} x2={x} y1={b.y - 4} y2={b.y + b.h + 4} />)
  const r = Math.min(b.w * 0.3, 11)
  const ends = knobs && tall ? [b.y + r * 0.5, b.y + b.h - r * 0.5].flatMap((y) => [b.x + b.w * 0.27, b.x + b.w * 0.73].map((x) => ({ x, y }))) : []
  return (
    <g>
      <clipPath id={uid}>
        <path d={d} />
      </clipPath>
      <path d={d} fill={BONE} />
      <g clipPath={`url(#${uid})`} stroke={BONE_STRIPE} strokeWidth={4}>
        {lines}
      </g>
      <path d={d} fill="none" stroke={BONE_LINE} strokeWidth={4} strokeLinejoin="round" />
      {ends.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={r} fill={BONE} stroke={BONE_LINE} strokeWidth={4} />
      ))}
      {/* 骨頭頭跟腿骨接起來的地方不要有線 */}
      {ends.map((p, i) => (
        <circle key={`f${i}`} cx={p.x} cy={p.y + (p.y < b.y + b.h / 2 ? r * 0.9 : -r * 0.9)} r={r * 0.75} fill={BONE} />
      ))}
    </g>
  )
}

/** 眼睛的位置（著色本 deco 裡塗成墨色的那一個橢圓） */
function eyeOf(dino: FossilDino) {
  const sp = speciesOf(dino.id)
  const d = sp.deco[sp.ink[0]]
  const b = pathBox(d)
  return { d, cx: b.x + b.w / 2, cy: b.y + b.h / 2, rx: b.w / 2, ry: b.h / 2 }
}

/** 骨頭的這幾個部位（照著色本的前後順序畫）；有頭的那一塊畫眼窩 */
export function BoneParts({ dino, parts, uid }: { dino: FossilDino; parts: readonly string[]; uid: string }) {
  const sp = speciesOf(dino.id)
  const eye = parts.includes('head') ? eyeOf(dino) : null
  return (
    <>
      {sp.regions
        .filter((r) => parts.includes(r.id))
        .map((r) => (
          <BonePart key={r.id} d={r.d} uid={`${uid}-${r.id}`} knobs={/^leg/.test(r.id)} />
        ))}
      {/* 頭骨：眼窩、嘴巴和牙齒的線（著色本 deco 裡不是眼睛的那幾條） */}
      {eye && <ellipse cx={eye.cx} cy={eye.cy} rx={eye.rx + 2.5} ry={eye.ry + 2.5} fill={BONE_LINE} />}
      {eye && sp.deco.map((d, i) => (i === sp.ink[0] ? null : <path key={i} d={d} fill="none" stroke={BONE_LINE} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />))}
    </>
  )
}

/** 一塊骨頭（埋在沙裡、飛過去的那一塊）：viewBox 剛好是它的外框 */
export function BoneArt({ dino, bone }: { dino: FossilDino; bone: number }) {
  const uid = `fsb${useId().replace(/:/g, '')}`
  const b = boneBox(dino, bone)
  return (
    <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} width="100%" height="100%" overflow="visible" aria-hidden="true">
      <BoneParts dino={dino} parts={dino.bones[bone]} uid={uid} />
    </svg>
  )
}

/** 整副骨架（拼好以後）：每個部位照著色本的順序畫，前後才對 */
export function SkeletonParts({ dino }: { dino: FossilDino }) {
  const uid = `fss${useId().replace(/:/g, '')}`
  return <BoneParts dino={dino} parts={dino.bones.flat()} uid={uid} />
}

/** 長出肉和顏色的恐龍；sleep：閉上眼睛 */
export function DinoParts({ dino, sleep = false }: { dino: FossilDino; sleep?: boolean }) {
  const sp = speciesOf(dino.id)
  const eye = eyeOf(dino)
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {sp.regions.map((r) => (
        <path key={r.id} d={r.d} fill={partColor(dino, r.id)} stroke={INK} strokeWidth={4} />
      ))}
      {sp.deco.map((d, i) =>
        i === sp.ink[0] ? (
          sleep ? (
            <path key={i} d={`M${eye.cx - eye.rx - 2} ${eye.cy} Q${eye.cx} ${eye.cy + eye.ry + 3} ${eye.cx + eye.rx + 2} ${eye.cy}`} fill="none" stroke={INK} strokeWidth={3.5} />
          ) : (
            <g key={i}>
              <path d={d} fill={INK} />
              <circle cx={eye.cx + eye.rx * 0.35} cy={eye.cy - eye.ry * 0.35} r={1.8} fill="#fff" />
            </g>
          )
        ) : (
          <path key={i} d={d} fill="none" stroke={INK} strokeWidth={3} />
        ),
      )}
    </g>
  )
}

// ── 驚喜的東西（座標 0～70 × 0～64） ──

/** 恐龍蛋：whole 完整的、cracked 裂開、hatched 孵出小恐龍 */
function Egg({ step, dino }: { step: 'whole' | 'cracked' | 'hatched'; dino: FossilDino }) {
  const shell = '#FBF5E6'
  if (step === 'hatched')
    return (
      <g strokeLinejoin="round" strokeLinecap="round">
        {/* 小恐龍：跟這一局的大恐龍同一個顏色 */}
        <path d="M22 40 C16 22 22 6 38 6 C52 6 58 18 54 28 L48 30 C46 36 42 40 36 42 Z" fill={dino.color.main} stroke={INK} strokeWidth={3.5} />
        <circle cx={42} cy={17} r={3.6} fill={INK} />
        <circle cx={43.2} cy={15.8} r={1.1} fill="#fff" />
        <path d="M44 27 Q49 29 53 26" fill="none" stroke={INK} strokeWidth={2.5} />
        <path d="M14 38 L20 46 L26 38 L32 46 L38 38 L44 46 L50 38 L56 46 L56 60 Q35 66 14 60 Z" fill={shell} stroke={INK} strokeWidth={3.5} />
      </g>
    )
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d={`M35 4 C50 4 58 30 58 42 C58 56 48 62 35 62 C22 62 12 56 12 42 C12 30 20 4 35 4 Z`} fill={shell} stroke={INK} strokeWidth={3.5} />
      <circle cx={26} cy={30} r={4} fill="#9FC7A6" />
      <circle cx={42} cy={44} r={5} fill="#9FC7A6" />
      <circle cx={38} cy={20} r={3} fill="#9FC7A6" />
      {step === 'cracked' && <path d="M14 36 L22 30 L28 38 L35 29 L42 38 L48 30 L57 36" fill="none" stroke={INK} strokeWidth={3} />}
    </g>
  )
}

function Crab() {
  const red = '#E57D6E'
  return (
    <g strokeLinejoin="round" strokeLinecap="round" stroke={INK} strokeWidth={3.5}>
      {[18, 26, 34].map((y, i) => (
        <g key={y}>
          <path d={`M20 ${y + 14} L${8 - i} ${y + 22}`} fill="none" />
          <path d={`M50 ${y + 14} L${62 + i} ${y + 22}`} fill="none" />
        </g>
      ))}
      <path d="M16 24 C6 20 4 8 12 4 C12 12 18 14 22 14 Z" fill={red} />
      <path d="M54 24 C64 20 66 8 58 4 C58 12 52 14 48 14 Z" fill={red} />
      <ellipse cx={35} cy={38} rx={22} ry={16} fill={red} />
      <line x1={28} y1={24} x2={27} y2={14} />
      <line x1={42} y1={24} x2={43} y2={14} />
      <circle cx={27} cy={12} r={4} fill="#fff" strokeWidth={3} />
      <circle cx={43} cy={12} r={4} fill="#fff" strokeWidth={3} />
      <circle cx={27} cy={12} r={1.5} fill={INK} stroke="none" />
      <circle cx={43} cy={12} r={1.5} fill={INK} stroke="none" />
      <path d="M28 42 Q35 47 42 42" fill="none" strokeWidth={2.5} />
    </g>
  )
}

/** 古老的石頭輪子（他喜歡車子） */
function Wheel() {
  const stone = '#B9AE9C'
  return (
    <g strokeLinejoin="round" stroke={INK} strokeWidth={3.5}>
      <circle cx={35} cy={33} r={27} fill={stone} />
      <circle cx={35} cy={33} r={18} fill="#CFC6B6" strokeWidth={3} />
      <circle cx={35} cy={33} r={6} fill="#8E8371" />
      <path d="M17 20 l6 3 M50 50 l5 2 M20 47 l5 -2" fill="none" strokeWidth={2.5} />
    </g>
  )
}

export type EggStep = 'whole' | 'cracked' | 'hatched'

/** 驚喜的東西（沒轉、跟骨頭同一個比例尺） */
export function SurpriseArt({ kind, dino, egg = 'whole' }: { kind: Surprise; dino: FossilDino; egg?: EggStep }) {
  return (
    <svg viewBox={`0 0 ${SURPRISE_SIZE.w} ${SURPRISE_SIZE.h}`} width="100%" height="100%" overflow="visible" aria-hidden="true">
      {kind === 'egg' ? <Egg step={egg} dino={dino} /> : kind === 'crab' ? <Crab /> : <Wheel />}
    </svg>
  )
}

// ── 地點：沙的顏色、挖開以後底下的顏色、沙裡的小東西 ──

export interface PlaceLook {
  /** 上面的沙 */
  sand: string
  /** 沙上的小點點 */
  speck: string
  /** 挖開以後看到的（比較濕、比較深） */
  under: string
  /** 沙裡的小東西：小石頭、貝殼、雪花、樹枝 */
  bits: 'pebble' | 'shell' | 'flake' | 'twig'
}

export const PLACE_LOOK: Record<Place, PlaceLook> = {
  desert: { sand: '#EBC98E', speck: '#D4A964', under: '#C99A5E', bits: 'pebble' },
  beach: { sand: '#F1DDB0', speck: '#DCC28C', under: '#C8AC7C', bits: 'shell' },
  snow: { sand: '#F4F7FA', speck: '#C9D8E6', under: '#B9C3C4', bits: 'flake' },
  nest: { sand: '#D9B987', speck: '#A7834F', under: '#A88660', bits: 'twig' },
}

// ── 遊戲角選單的卡片：沙堆裡露出恐龍的骨頭，旁邊插著一支小鏟子 ──

/** dino：選單上今天露出哪一隻的頭骨（T-184 G3，../logic/day-look.ts）；沒給是暴龍 */
export function FossilPickArt({ dino = FOSSIL_DINOS[0] }: { dino?: FossilDino } = {}) {
  const uid = `fsp${useId().replace(/:/g, '')}`
  // 頭骨（有 head 的那一塊）放進沙堆左上的框裡：每一隻的頭大小不一樣，照外框縮放
  const head = Math.max(0, dino.bones.findIndex((b) => b.includes('head')))
  const hb = boneBox(dino, head)
  return (
    <svg viewBox="0 0 240 200" width="100%" height="100%" aria-hidden="true">
      {/* 後面的沙堆 */}
      <path d="M6 178 C26 112 84 88 130 92 C180 96 216 128 234 178 Z" fill="#EBC98E" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      {/* 一根大骨頭斜斜插在沙裡（兩端圓圓的） */}
      <g transform="translate(150 108) rotate(-32)" strokeLinejoin="round">
        <circle cx={-38} cy={-9} r={11} fill={BONE} stroke={BONE_LINE} strokeWidth={4.5} />
        <circle cx={-38} cy={9} r={11} fill={BONE} stroke={BONE_LINE} strokeWidth={4.5} />
        <circle cx={38} cy={-9} r={11} fill={BONE} stroke={BONE_LINE} strokeWidth={4.5} />
        <circle cx={38} cy={9} r={11} fill={BONE} stroke={BONE_LINE} strokeWidth={4.5} />
        <rect x={-40} y={-9} width={80} height={18} fill={BONE} stroke={BONE_LINE} strokeWidth={4.5} />
        <rect x={-42} y={-6} width={84} height={12} fill={BONE} />
      </g>
      {/* 今天那一隻的頭骨：眼窩、牙齒 */}
      <svg x={22} y={62} width={110} height={96} viewBox={`${hb.x - 4} ${hb.y - 4} ${hb.w + 8} ${hb.h + 8}`} overflow="visible" data-dino={dino.id}>
        <BoneParts dino={dino} parts={dino.bones[head]} uid={`${uid}-h`} />
      </svg>
      {/* 前面的沙：蓋住骨頭的下半截 */}
      <path d="M4 178 C30 150 70 140 112 146 C150 152 196 140 236 156 L236 178 Z" fill="#EBC98E" />
      <path d="M4 178 C30 150 70 140 112 146 C150 152 196 140 236 156" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <path d="M4 178 H236" stroke={INK} strokeWidth={5} strokeLinecap="round" />
      {/* 小鏟子 */}
      <g transform="translate(204 46) rotate(24)" strokeLinejoin="round">
        <rect x={-6} y={-40} width={12} height={58} rx={6} fill="#E7C35A" stroke={INK} strokeWidth={4.5} />
        <path d="M-18 18 H18 V34 Q18 54 0 60 Q-18 54 -18 34 Z" fill="#8DB2DA" stroke={INK} strokeWidth={4.5} />
      </g>
      {/* 沙粒 */}
      {[
        [40, 166],
        [84, 160],
        [150, 164],
        [192, 168],
        [120, 170],
      ].map(([x, y]) => (
        <path key={`${x}`} d={ell(x, y, 4, 3)} fill="#D4A964" />
      ))}
    </svg>
  )
}
