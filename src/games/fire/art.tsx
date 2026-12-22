import { BH, BW } from '../kit/Board'
import { Pic } from '../drive/art'
import type { Place } from './plan'

const INK = '#2E2A25'

/** 消防車（自己畫的，朝右）：左上角在 (0, 0)，約 300×190。背上的梯子另外畫（會升上去） */
export function Truck({ blink = false }: { blink?: boolean }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round" stroke={INK} strokeWidth={5}>
      <rect x={8} y={62} width={186} height={92} rx={12} fill="#E2574C" />
      <path d="M194 42H252Q264 42 270 54L292 98Q296 104 296 114V154H194Z" fill="#E2574C" />
      <path d="M212 58H246Q252 58 255 64L270 96H212Z" fill="#CFE5F2" />
      <rect x={8} y={112} width={288} height={12} fill="#FBF3E2" strokeWidth={3} />
      <rect x={28} y={78} width={42} height={26} rx={5} fill="#F6C6A8" strokeWidth={4} />
      <rect x={82} y={78} width={42} height={26} rx={5} fill="#F6C6A8" strokeWidth={4} />
      {/* 警示燈：不閃，亮著就好 */}
      <rect x={216} y={24} width={30} height={18} rx={7} fill={blink ? '#7DB3DA' : '#B7CBD9'} strokeWidth={4} />
      <circle cx={286} cy={128} r={8} fill="#F6DE95" strokeWidth={3} />
      {/* 水管架 */}
      <path d="M150 62V34H178" fill="none" strokeWidth={11} />
      <path d="M150 62V34H178" fill="none" stroke="#F1D27C" strokeWidth={6} />
      {[64, 236].map((x) => (
        <g key={x}>
          <circle cx={x} cy={158} r={27} fill="#4A443C" />
          <circle cx={x} cy={158} r={11} fill="#E6DECF" strokeWidth={3} />
        </g>
      ))}
    </g>
  )
}

/** 梯子：從 (0,0) 往右長 len */
export function Ladder({ len }: { len: number }) {
  const n = Math.max(1, Math.floor(len / 34))
  return (
    <g strokeLinecap="round" stroke={INK}>
      <path d={`M0 -15H${len}M0 15H${len}`} strokeWidth={12} />
      <path d={Array.from({ length: n }, (_, i) => `M${17 + i * 34} -15V15`).join('')} strokeWidth={9} />
      <path d={`M0 -15H${len}M0 15H${len}`} stroke="#E9E1D2" strokeWidth={6} />
      <path d={Array.from({ length: n }, (_, i) => `M${17 + i * 34} -15V15`).join('')} stroke="#E9E1D2" strokeWidth={4} />
    </g>
  )
}

/** 一團煙（中心在底部 (0,0)，往上飄），大小跟著 hp */
export function SmokeArt({ hp }: { hp: number }) {
  const k = 0.35 + 0.65 * hp
  return (
    <g transform={`scale(${k})`} opacity={0.55 + 0.4 * hp}>
      <g fill="#C9C5BE" stroke="#9A958C" strokeWidth={4}>
        <circle cx={-26} cy={-62} r={34} />
        <circle cx={26} cy={-78} r={40} />
        <circle cx={-14} cy={-122} r={36} />
        <circle cx={30} cy={-146} r={28} />
      </g>
      <g fill="#DAD7D1">
        <circle cx={-22} cy={-66} r={26} />
        <circle cx={22} cy={-82} r={32} />
        <circle cx={-12} cy={-124} r={28} />
      </g>
      {/* 只有一點點的小火苗 */}
      <path d="M-15 0Q-20 -20 -4 -36Q2 -22 9 -28Q18 -14 14 0Z" fill="#F0A24A" stroke="#C9772A" strokeWidth={3} strokeLinejoin="round" />
      <path d="M-6 0Q-8 -11 0 -18Q8 -9 6 0Z" fill="#F6DE95" />
    </g>
  )
}

/** 地點：樹、屋頂、大蛋糕、露營。全部靜止 */
export function PlaceArt({ place, night }: { place: Place; night: boolean }) {
  const sky = night ? '#56698A' : '#DCEBF2'
  const ground = night ? '#5E7A6B' : '#BFD9A4'
  return (
    <g>
      <rect width={BW} height={BH} fill={sky} />
      {night ? (
        <g fill="#F3EEE4">
          <path d="M120 60A42 42 0 1 0 154 128A35 35 0 1 1 120 60Z" fill="#F6DE95" />
          {[250, 380, 520, 700, 880, 1040].map((x, i) => (
            <circle key={x} cx={x} cy={46 + (i % 3) * 34} r={4} />
          ))}
        </g>
      ) : (
        <g fill="#FFFFFF" opacity={0.8}>
          <ellipse cx={210} cy={92} rx={66} ry={22} />
          <ellipse cx={250} cy={76} rx={40} ry={24} />
          <ellipse cx={520} cy={66} rx={52} ry={16} />
        </g>
      )}
      <path d={`M0 470Q560 420 ${BW} 470V${BH}H0Z`} fill={ground} />
      <path d={`M0 552H${BW}V${BH}H0Z`} fill={night ? '#6C7489' : '#A79B8A'} />
      {place === 'tree' && (
        <g strokeLinejoin="round" stroke={INK} strokeWidth={5}>
          <path d="M776 490Q786 380 770 300H836Q822 380 838 490Z" fill="#A67C52" />
          <path d="M700 322C640 316 640 236 700 232C700 160 800 140 826 188C890 162 950 220 920 268C960 316 890 350 850 324Q780 350 700 322Z" fill="#7DB36C" />
          <Bbq x={640} y={490} />
          <Bbq x={960} y={486} />
        </g>
      )}
      {place === 'roof' && (
        <g strokeLinejoin="round" stroke={INK} strokeWidth={5}>
          <rect x={640} y={324} width={260} height={170} fill="#F2D9B0" />
          <path d="M612 330L770 214L928 330Z" fill="#8DB2DA" />
          <rect x={742} y={404} width={58} height={90} rx={6} fill="#A67C52" />
          <rect x={668} y={366} width={48} height={44} rx={6} fill="#CFE5F2" />
          <rect x={826} y={366} width={48} height={44} rx={6} fill="#CFE5F2" />
          <Bbq x={560} y={496} />
          <Bbq x={980} y={490} />
        </g>
      )}
      {place === 'cake' && (
        <g strokeLinejoin="round" stroke={INK} strokeWidth={5}>
          <path d="M540 512H1090" strokeWidth={14} strokeLinecap="round" />
          <rect x={574} y={392} width={480} height={116} rx={20} fill="#F6C6CF" />
          <path d="M574 420Q604 462 634 420T694 420T754 420T814 420T874 420T934 420T994 420T1054 420V404Q1054 392 1034 392H594Q574 392 574 404Z" fill="#FFFDF8" strokeWidth={4} />
          <rect x={924} y={284} width={150} height={112} rx={16} fill="#E9B6CB" />
          {[640, 760, 880].map((x, i) => (
            <rect key={x} x={x - 11} y={296} width={22} height={98} rx={6} fill={['#9DBFE0', '#F1D27C', '#A9CDA6'][i]} strokeWidth={4} />
          ))}
        </g>
      )}
      {place === 'camp' && (
        <g strokeLinejoin="round" stroke={INK} strokeWidth={5}>
          <path d="M850 494Q838 400 884 330Q910 276 958 290Q1030 300 1046 380Q1062 440 1060 494Z" fill="#B5ADA0" />
          <path d="M900 372Q930 350 960 366M990 430Q1010 420 1030 432" fill="none" strokeWidth={4} strokeLinecap="round" />
          {[610, 740].map((x) => (
            <g key={x}>
              <path d={`M${x - 40} 492L${x + 36} 470M${x + 40} 492L${x - 36} 470`} strokeWidth={18} strokeLinecap="round" />
              <path d={`M${x - 40} 492L${x + 36} 470M${x + 40} 492L${x - 36} 470`} stroke="#B98F5F" strokeWidth={10} strokeLinecap="round" />
            </g>
          ))}
          <path d="M420 494L500 350L580 494Z" fill="#EFC36A" transform="translate(-10 0)" />
          <path d="M470 494L490 400L516 494Z" fill="#4A443C" strokeWidth={4} />
        </g>
      )}
    </g>
  )
}
/** 烤肉架：上面兩串 */
function Bbq({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-22 -10L-34 34M22 -10L34 34" strokeWidth={8} strokeLinecap="round" />
      <path d="M-46 -40H46Q42 -6 0 -6Q-42 -6 -46 -40Z" fill="#7A6F62" />
      <path d="M-34 -48H-4M8 -48H36" stroke="#C9772A" strokeWidth={13} strokeLinecap="round" />
    </g>
  )
}

/** 消防局：車庫、鈴 */
export function Station() {
  return (
    <g strokeLinejoin="round" stroke={INK} strokeWidth={6}>
      <rect width={BW} height={BH} fill="#DCEBF2" stroke="none" />
      <path d={`M0 500H${BW}V${BH}H0Z`} fill="#A79B8A" stroke="none" />
      <rect x={250} y={150} width={620} height={352} fill="#F2D9B0" />
      <path d="M220 156H900L858 88H262Z" fill="#D9776B" />
      <rect x={330} y={232} width={460} height={270} rx={12} fill="#6B6357" />
      {/* 牆上的鈴 */}
      <g transform="translate(560 190)">
        <path d="M-26 22Q-20 14 -20 -4Q-18 -26 0 -26Q18 -26 20 -4Q20 14 26 22Z" fill="#F1D27C" strokeWidth={5} />
        <circle cy={28} r={7} fill="#F1D27C" strokeWidth={4} />
      </g>
      <g stroke="none">
        <Pic name="deciduous-tree" x={110} y={404} size={200} />
        <Pic name="deciduous-tree" x={1010} y={404} size={200} />
      </g>
    </g>
  )
}

/** 遊戲角選單上的圖 */
export function FirePickArt() {
  return (
    <svg viewBox="0 0 240 200" width="100%" height="100%" aria-hidden="true">
      <g transform="translate(14 58) scale(.6)">
        <g transform="translate(120 44) rotate(-36)">
          <Ladder len={170} />
        </g>
        <Truck />
      </g>
      <path d="M124 74Q160 26 206 70" fill="none" stroke="#7DB3DA" strokeWidth={11} strokeLinecap="round" strokeDasharray="4 17" />
      <g transform="translate(206 152) scale(.42)">
        <SmokeArt hp={1} />
      </g>
    </svg>
  )
}
