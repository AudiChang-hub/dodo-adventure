// 去拿你的恐龍來（T-194）給大人看的陪玩小字（中文、不念、不收點擊）。
import { TOY_ZH, type ToyChoice, type ToyKind } from './plan'

/** 開場：請他去拿玩具 */
export const askTip = (k: ToyKind) =>
  `請他去拿一個${TOY_ZH[k]}玩具來（可以陪他一起去），拿回來點右邊「手拿著${TOY_ZH[k]}」的圖；沒有或不想拿，點恐龍的圖也可以照樣上課。`

/** 英文：拿著玩具在空中畫今天的大寫字母 */
export const drawTip = (L: string, c: ToyChoice) =>
  c === 'toy'
    ? `先看豆豆畫一次，再請他拿著自己的玩具在空中畫一個大大的 ${L}，你也跟著畫；畫好了點右邊的圖。畫歪沒關係，不計分`
    : `先看豆豆畫一次，再請他用手指在空中畫一個大大的 ${L}，你也跟著畫；畫好了點右邊的圖。畫歪沒關係，不計分`

/** 數學：把玩具排在平板前面，排一個點一格 */
export const lineTip = (k: ToyKind, n: number, c: ToyChoice) =>
  c === 'toy'
    ? `請他把 ${n} 個${TOY_ZH[k]}玩具排在平板前面，排一個就點一下格子，跟著波波一起數；點多了沒關係，不計分`
    : `請他點格子，一格放一個${TOY_ZH[k]}，跟著波波一起數到 ${n}；點多了沒關係，不計分`

/** 中文課（App 不出聲）：念課文時讓他拿玩具演出來 */
export const ZH_TOY_TIP = '也可以讓他拿自己的恐龍、車子或動物玩具，把課文演出來。'
