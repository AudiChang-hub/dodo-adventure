// 去拿你的恐龍來（T-194）的作答紀錄：每一段記一筆「玩了什麼、玩多久」，phase 是 explore（跟挖化石、貼貼樂一樣）：
// 不算熟練（lib/concept.ts 只看 quiz）、不更新熟練度（lib/record.ts 只在 quiz 時 recordSkill）、不影響明天上什麼
// （英文的 lessonGood 只看玩一玩、數學的 partDone 不收這幾筆）。skill 是 toy: 開頭，不跟任何熟練的概念同名。
import type { AttemptInput } from '../../lib/record'
import type { ToyChoice, ToyKind, ToySubject } from './plan'

export const TOY_GAME = { bring: 'toy-bring', line: 'toy-line', draw: 'toy-draw' } as const
export type ToyPart = keyof typeof TOY_GAME

/** 純函式：一筆紀錄（scripts/test-toy.ts 直接測） */
export function toyRecord(
  subject: ToySubject,
  part: ToyPart,
  kind: ToyKind,
  choice: ToyChoice,
  ms: number,
  metrics: Record<string, number> = {},
  item: string = kind,
): AttemptInput {
  return {
    station: subject,
    game: TOY_GAME[part],
    itemId: item,
    skill: `toy:${part}`,
    phase: 'explore',
    level: 1,
    options: [],
    answer: choice,
    taps: [],
    firstTryCorrect: true,
    attempts: 1,
    responseMs: Math.max(0, Math.round(ms)),
    hintUsed: false,
    metrics: { toy: choice === 'toy' ? 1 : 0, ...metrics },
  }
}
