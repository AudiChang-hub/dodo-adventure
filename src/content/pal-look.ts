// 朋友長大的樣子（T-206 養成設計 1-1、1-7）：三個階段的大小、寶寶的蛋殼、大朋友的配件。
// 全部疊在現有的貼紙上：外框、底色、花紋照舊由 lookOf 決定，這裡一個字都不碰。
import type { Stage } from '../lib/pals'

/** 主角的大小：寶寶、小朋友、大朋友（大朋友＝原本的大小） */
export const STAGE_K: Record<Stage, number> = { 0: 0.62, 1: 0.8, 2: 1 }

/** 大朋友挑一個配件（Fluent Emoji 的圖示） */
export const ACCS = ['rescue-workers-helmet', 'top-hat', 'crown', 'ribbon', 'billed-cap', 'scarf'] as const
export type AccId = (typeof ACCS)[number]
export const isAcc = (x: unknown): x is AccId => typeof x === 'string' && (ACCS as readonly string[]).includes(x)

/** 給 scripts/build-emoji.ts：配件、夥伴和照顧的圖示 */
export const PAL_ICONS = [...ACCS, 'backpack', 'bubbles', 'soap', 'shower', 'bowl-with-spoon', 'bed', 'fork-and-knife-with-plate', 'waving-hand']
