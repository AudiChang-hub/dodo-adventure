import { useState } from 'react'
import { gameQs } from './plan'
import type { PartCtx } from './kit'
import type { TopicQ } from './topic-plan'
import { ComparePart } from './Compare'
import { TowerPart, TrainLenPart } from './MakeCount'
import { PlacePart } from './Place'
import { PickAllPart } from './PickAll'
import { TopicChoosePart } from './TopicChoose'

/**
 * 玩一玩的第 2 題：今天的小主題（T-174 A2，topic-plan.ts）。照題目的 kind 分派到各自的畫面：
 * 比一比（船、積木塔）、位置（放放看、在哪裡）、大小長短高矮（收拾大小、點大小、排長長）、形狀（撿形狀、點形狀）。
 * 每一種畫面自己記作答（skill 是概念，game 是 topic-plan.ts 的 TOPIC_GAME），做完交給 ctx.done。
 */
export function TopicPart({ ctx, q }: { ctx: PartCtx; q: TopicQ }) {
  const [cmp] = useState(() => (q.kind === 'boat' ? gameQs(ctx.lesson, q.ask).compare : null))
  switch (q.kind) {
    case 'boat':
      return <ComparePart ctx={ctx} pick={() => [cmp!]} skin="boat" />
    case 'tower':
      return <TowerPart ctx={ctx} q={q} />
    case 'trainlen':
      return <TrainLenPart ctx={ctx} q={q} />
    case 'place':
      return <PlacePart ctx={ctx} q={q} />
    case 'sort':
    case 'pickshape':
      return <PickAllPart ctx={ctx} q={q} />
    case 'where':
    case 'tapsize':
    case 'tapshape':
      return <TopicChoosePart ctx={ctx} q={q} />
  }
}
