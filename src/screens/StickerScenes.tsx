import { memo, type JSX } from 'react'
import type { SceneId } from './sticker-play'

/**
 * 貼貼樂（T-187）的五張場景大圖：恐龍谷、馬路、海邊、天空、花園。
 * 跟首頁同一套紙感配色：低對比、全部靜止（準則 MOTION-2），留大片空地給他貼貼紙；
 * 不畫像貼紙、像按鈕的東西（彩色小圓點、方塊），孩子才不會以為那也可以點。
 * viewBox 是 16:9（screens/sticker-play.ts 的 SCENE_RATIO），場景框也是 16:9，所以存的位置在每個裝置上都對得上同一個地方。
 */
const W = 1600
const H = 900

function Sky({ id, top, bottom }: { id: string; top: string; bottom: string }) {
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id})`} />
    </>
  )
}

function Cloud({ x, y, s = 1, fill = '#FFFFFF', o = 0.85 }: { x: number; y: number; s?: number; fill?: string; o?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill} opacity={o}>
      <ellipse cx={0} cy={0} rx={70} ry={34} />
      <ellipse cx={-52} cy={12} rx={46} ry={26} />
      <ellipse cx={56} cy={10} rx={50} ry={28} />
      <ellipse cx={8} cy={-22} rx={40} ry={30} />
    </g>
  )
}

function Tree({ x, y, s = 1, leaf = '#9ACDAF', leaf2 = '#8FC5A5', trunk = '#B99B7A' }: { x: number; y: number; s?: number; leaf?: string; leaf2?: string; trunk?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x={-12} y={-30} width={24} height={110} rx={10} fill={trunk} />
      <circle cx={0} cy={-70} r={80} fill={leaf} />
      <circle cx={-48} cy={-36} r={50} fill={leaf2} />
      <circle cx={52} cy={-42} r={56} fill={leaf2} />
    </g>
  )
}

function Palm({ x, y, s = 1, flip }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <path d="M-10 0 C-4 -90 18 -180 40 -250 L58 -246 C36 -176 18 -90 14 0 Z" fill="#C9A982" />
      {[-150, -110, -60, -20, 20].map((a, i) => (
        <path key={i} d="M48 -250 C90 -290 160 -290 200 -250 C150 -262 100 -258 48 -240 Z" fill={i % 2 ? '#8FC5A5' : '#9ACDAF'} transform={`rotate(${a + 80} 48 -248)`} />
      ))}
    </g>
  )
}

function DinoValley({ u }: { u: string }) {
  return (
    <>
      <Sky id={`sp-sky-dino${u}`} top="#F6E3CC" bottom="#FBF1E2" />
      <Cloud x={260} y={130} s={1.1} o={0.7} />
      <Cloud x={1320} y={100} s={0.9} o={0.7} />
      {/* 遠山和火山（不冒煙、不動） */}
      <path d="M0 470 L220 300 L380 420 L560 260 L760 450 V600 H0 Z" fill="#E7CDB5" />
      <path d="M900 470 L1080 210 H1180 L1380 470 Z" fill="#D9B497" />
      <path d="M1080 210 H1180 L1158 240 Q1130 232 1104 242 Z" fill="#E9A27F" />
      <Cloud x={1130} y={170} s={0.55} fill="#EFE5DA" o={0.9} />
      <path d="M1250 480 L1420 330 L1600 450 V600 H1250 Z" fill="#E7CDB5" />
      {/* 草原，一層一層往前 */}
      <path d="M0 520 Q400 460 800 520 T1600 500 V900 H0 Z" fill="#CFE3B9" />
      <path d="M0 640 Q500 590 1000 650 T1600 630 V900 H0 Z" fill="#C2DCA8" />
      {/* 小水塘 */}
      <ellipse cx={1180} cy={760} rx={230} ry={58} fill="#BBD9E3" />
      <ellipse cx={1150} cy={748} rx={120} ry={18} fill="#D4E8EE" />
      {/* 大蕨葉、樹 */}
      <Palm x={120} y={700} s={1.1} />
      <Palm x={1500} y={640} s={0.9} flip />
      <g fill="#A9CF95">
        <path d="M420 900 C430 820 470 780 520 760 C490 800 470 850 470 900 Z" />
        <path d="M470 900 C480 830 540 800 600 790 C560 830 520 860 510 900 Z" />
      </g>
    </>
  )
}

function Road({ u }: { u: string }) {
  return (
    <>
      <Sky id={`sp-sky-road${u}`} top="#DCEBF3" bottom="#F2F1EA" />
      <Cloud x={300} y={110} o={0.8} />
      <Cloud x={1250} y={140} s={0.8} o={0.8} />
      {/* 遠遠的房子：淡淡的剪影，沒有窗格（不像可以點的方塊） */}
      <g fill="#D6DFE6">
        <rect x={80} y={300} width={150} height={200} rx={10} />
        <rect x={250} y={250} width={110} height={250} rx={10} />
        <rect x={980} y={280} width={170} height={220} rx={10} />
        <rect x={1170} y={330} width={120} height={170} rx={10} />
        <rect x={1310} y={260} width={140} height={240} rx={10} />
      </g>
      <g fill="#E3D3C3">
        <rect x={420} y={360} width={200} height={140} rx={8} />
        <path d="M400 370 L520 290 L640 370 Z" />
        <rect x={700} y={380} width={170} height={120} rx={8} />
        <path d="M684 390 L785 320 L886 390 Z" />
      </g>
      <Tree x={940} y={440} s={0.6} />
      <Tree x={1500} y={430} s={0.7} />
      {/* 人行道、馬路、斑馬線、對面的草地 */}
      <rect x={0} y={480} width={W} height={60} fill="#E9E1D2" />
      <rect x={0} y={540} width={W} height={230} fill="#C9C4BC" />
      <path d={`M0 655 H${W}`} stroke="#F3EEDD" strokeWidth={10} strokeDasharray="70 60" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={i} x={1180} y={552 + i * 36} width={150} height={20} rx={4} fill="#E6E1D6" />
      ))}
      <rect x={0} y={770} width={W} height={130} fill="#CFE3B9" />
    </>
  )
}

function Beach({ u }: { u: string }) {
  return (
    <>
      <Sky id={`sp-sky-beach${u}`} top="#D5EAF2" bottom="#F1F2EA" />
      <Cloud x={420} y={120} s={0.9} o={0.85} />
      <Cloud x={1180} y={90} s={1.1} o={0.85} />
      {/* 太陽不畫：天空有「太陽」貼紙，讓他自己貼 */}
      {/* 海：一層一層的淡藍，波浪是靜止的線 */}
      <rect x={0} y={330} width={W} height={330} fill="#B9DCE6" />
      <rect x={0} y={330} width={W} height={40} fill="#C9E4EC" />
      {[430, 500, 570].map((y, i) => (
        <path key={y} d={`M${i * 60} ${y} q 40 -16 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0`} fill="none" stroke="#D7ECF2" strokeWidth={6} strokeLinecap="round" />
      ))}
      {/* 沙灘 */}
      <path d="M0 640 Q400 610 800 650 T1600 630 V900 H0 Z" fill="#F3E2C2" />
      <path d="M0 700 Q500 670 1000 710 T1600 690 V900 H0 Z" fill="#F0DAB4" />
      <Palm x={140} y={760} s={1.2} />
      <Palm x={1480} y={720} s={0.9} flip />
    </>
  )
}

function SkyScene({ u }: { u: string }) {
  return (
    <>
      <Sky id={`sp-sky-sky${u}`} top="#C7E0EE" bottom="#EEF3EF" />
      <Cloud x={220} y={170} s={1.3} />
      <Cloud x={760} y={110} s={0.9} />
      <Cloud x={1330} y={200} s={1.2} />
      <Cloud x={520} y={420} s={1.1} o={0.7} />
      <Cloud x={1120} y={470} s={0.8} o={0.7} />
      {/* 最下面一點點山和屋頂：看得出是在天上 */}
      <path d="M0 800 Q300 720 600 790 T1200 770 T1600 780 V900 H0 Z" fill="#CFE3B9" />
      <path d="M0 850 Q400 810 800 850 T1600 840 V900 H0 Z" fill="#C2DCA8" />
    </>
  )
}

function Garden({ u }: { u: string }) {
  return (
    <>
      <Sky id={`sp-sky-garden${u}`} top="#E1EEDF" bottom="#F6F3E6" />
      <Cloud x={340} y={120} o={0.8} />
      <Cloud x={1300} y={110} s={0.8} o={0.8} />
      <path d="M0 430 Q400 370 800 420 T1600 400 V900 H0 Z" fill="#D2E6BE" />
      {/* 木頭籬笆 */}
      <g fill="#E8D6BC">
        <rect x={0} y={470} width={W} height={18} rx={6} />
        <rect x={0} y={520} width={W} height={18} rx={6} />
        {Array.from({ length: 17 }, (_, i) => (
          <path key={i} d={`M${20 + i * 96} 560 V448 L${42 + i * 96} 426 L${64 + i * 96} 448 V560 Z`} />
        ))}
      </g>
      <Tree x={1380} y={470} s={1.1} />
      <path d="M0 560 Q500 530 1000 570 T1600 550 V900 H0 Z" fill="#C6DFAE" />
      {/* 花：幾叢低低的、顏色很淡，貼紙才會跳出來 */}
      {[
        [130, 640],
        [250, 700],
        [520, 820],
        [880, 650],
        [1080, 800],
        [1450, 700],
      ].map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <path d="M0 0 V38" stroke="#A9CF95" strokeWidth={6} strokeLinecap="round" />
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx={0} cy={-12} rx={9} ry={13} fill={['#F3D1C4', '#F6E3A8', '#E5D5EE'][i % 3]} transform={`rotate(${a})`} />
          ))}
          <circle r={7} fill="#F2D39A" />
        </g>
      ))}
      {/* 小路 */}
      <path d="M640 900 C700 780 760 700 820 600 L880 600 C860 700 860 800 900 900 Z" fill="#EEDFC6" />
    </>
  )
}

const ART: Record<SceneId, (p: { u: string }) => JSX.Element> = { dino: DinoValley, road: Road, beach: Beach, sky: SkyScene, garden: Garden }

/** 一張場景（大圖、下面的小圖都用它）。uid：同一頁有好幾張同一個場景時，漸層的 id 才不會撞在一起 */
export const SceneArt = memo(function SceneArt({ scene, uid = '' }: { scene: SceneId; uid?: string }) {
  const Art = ART[scene]
  return (
    <svg className="sp-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <Art u={uid} />
    </svg>
  )
})
