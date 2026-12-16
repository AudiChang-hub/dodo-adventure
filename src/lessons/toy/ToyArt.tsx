// 去拿你的恐龍來（T-194）的圖：空箱子、手拿著玩具（「拿來了」）、畫面上的恐龍拿著玩具（「用畫面上的」）。
// 跟恐龍、示範的手同一套紙感粗線條（#2E2A25）。只有圖、沒有字（三歲不識字）。
import { Dino } from '../../art/Dino'
import { Emoji } from '../../art/Emoji'
import { HandArt } from '../../games/Demo'
import type { Speaker } from '../../content/registry'
import { TOY_ICON, type ToyKind } from './plan'

const INK = '#2E2A25'

/** 打開的空紙箱（恐龍抱著，等他把玩具放進來）；viewBox 0 0 200 150 */
export function BoxArt() {
  return (
    <svg className="toy-box-art" viewBox="0 0 200 150" aria-hidden="true">
      <g strokeLinejoin="round" strokeLinecap="round" stroke={INK} strokeWidth={5}>
        {/* 後面的兩片蓋子 */}
        <path d="M40 52 L22 18 L96 30 L100 52 Z" fill="#D9A86C" />
        <path d="M160 52 L178 18 L104 30 L100 52 Z" fill="#D9A86C" />
        {/* 箱子裡面（暗的） */}
        <path d="M40 52 H160 L150 70 H50 Z" fill="#8C6A4F" />
        {/* 箱身 */}
        <path d="M40 52 L50 140 H150 L160 52 L150 70 H50 Z" fill="#E7BC85" />
        <path d="M50 70 L50 140" fill="none" />
        <path d="M150 70 L150 140" fill="none" />
        {/* 前面的兩片蓋子（往外翻開） */}
        <path d="M50 70 L14 92 L40 52 Z" fill="#F0CB98" />
        <path d="M150 70 L186 92 L160 52 Z" fill="#F0CB98" />
      </g>
      {/* 膠帶 */}
      <path d="M92 70 H108 V140 H92 Z" fill="#F6E2C4" opacity={0.85} />
    </svg>
  )
}

/** 手拿著今天那一類的玩具（「拿來了」）：手從下面握住，玩具在上面 */
export function HandToyArt({ kind }: { kind: ToyKind }) {
  return (
    <div className="toy-hand-toy" aria-hidden="true">
      <div className="toy-hand-toy-thing">
        <Emoji name={TOY_ICON[kind]} />
      </div>
      <svg className="toy-hand-toy-hand" viewBox="0 0 64 84">
        <HandArt />
      </svg>
    </div>
  )
}

/** 畫面上的恐龍（這一課的主持）拿著小小的玩具（「用畫面上的」） */
export function ScreenToyArt({ kind, who }: { kind: ToyKind; who: Speaker }) {
  return (
    <div className="toy-screen-toy" aria-hidden="true">
      <div className="toy-screen-toy-dino">
        <Dino who={who} mood="happy" size="100%" />
      </div>
      <div className="toy-screen-toy-thing">
        <Emoji name={TOY_ICON[kind]} />
      </div>
    </div>
  )
}
