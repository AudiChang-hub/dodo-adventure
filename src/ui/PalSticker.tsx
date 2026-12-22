import type { CSSProperties } from 'react'
import { ArtSticker, Sticker } from './StickerArt'
import { STAGE_K, accBadge, isAcc } from '../content/pal-look'
import type { StickerDef } from '../content/stickers'
import type { Stage } from '../lib/pals'
import { palOf } from '../lib/pals'
import { usePals } from '../lib/pals-store'
import './pals.css'

interface Props {
  /** 圖鑑裡的 key（achievements 的 milestone id；圓形貼紙是 d.id） */
  k: string
  def: StickerDef
  /** 正在動：小朋友以上做牠那一類的動作（T-191 的眨眼、冒煙…），動完就停 */
  acting?: boolean
  /** 指定階段（長大的動畫：長大前、長大後）；沒給就照存檔 */
  stage?: Stage
  style?: CSSProperties
  className?: string
}

/**
 * 一位朋友現在的樣子（T-206）：寶寶坐在蛋殼裡、小朋友小一號、大朋友原本大小加配件。
 * 早期的圓形貼紙（沒有主角圖）不經過 stickerSvg：整張縮放，配件一樣在右上角。
 */
export function PalSticker({ k, def, acting = false, stage, style, className }: Props) {
  const p = palOf(usePals(), k)
  const st = stage ?? p.shownStage
  const pal = { stage: st, ...(p.acc && (stage == null || stage === p.shownStage) ? { acc: p.acc } : {}) }
  const act = acting && st > 0
  const cls = `pal-sticker is-s${st}${act ? ' is-acting' : ''}${className ? ` ${className}` : ''}`
  if (def.art != null && def.seed != null) return <ArtSticker art={def.art} seed={def.seed} fx={def.fx === 1 || act} pal={pal} style={style} className={cls} />
  return (
    <span className={`${cls} is-round`} style={style}>
      <span className="pal-round" style={{ transform: `scale(${STAGE_K[st]})` }}>
        <Sticker def={def} />
      </span>
      {st === 2 && isAcc(pal.acc) && <svg className="pal-round-acc" viewBox="0 0 120 120" aria-hidden="true" dangerouslySetInnerHTML={{ __html: accBadge(pal.acc, `r${pal.acc}`) }} />}
    </span>
  )
}
