import { useRef, useState } from 'react'
import { hushSpeech, onSpeech, say, sfx } from '../lib/audio'
import { ListenGate } from '../lib/listen-gate'

/**
 * 搶點（T-108，家長真人試玩：三歲等不及，波波話還沒講完就點，點了沒反應、被擋，整個很卡）。
 * 說明、念題目、示範都可以被孩子搶掉：
 * - 點到要點的東西（選項、要數的、要拿的、在描字板下筆）：停掉語音、示範收掉，照常判對錯；
 * - 點到空白：停掉語音，不算錯，輪到你的發光框或手指提示馬上出來；
 * - 被打斷的話不重播（閒置 15 秒的提醒會再短講一次題目）。
 * 答對後的稱讚、慶祝、換題不能搶（免得重複作答），那幾段照舊用擋板（games/NotYet 的 WaitShield）。
 *
 * 用法：每一段可以被打斷的流程開頭 `const ok = flow.begin(live)`，每個 await 之後 `if (!ok()) return`；
 * 孩子搶點時 `flow.cut()`：正在說的話停下（字幕留著），之前開始的流程在下一個 await 之後自己結束，不會再說話。
 */
export function useFlow() {
  const run = useRef(0)
  return useRef({
    /** 開始一段可以被打斷的流程：回傳「這段流程還算數嗎」（離開畫面、被搶掉都算不算數了） */
    begin(live: { current: boolean }) {
      const my = ++run.current
      return () => live.current && run.current === my
    },
    /** 孩子搶點：停掉正在說的話，之前開始的流程都作廢 */
    cut() {
      run.current++
      hushSpeech()
    },
  }).current
}

/** 這一下點在空白處（不是按鈕、不是畫布）：給作答區容器的 onPointerDown 判斷用 */
export const onBlank = (target: EventTarget | null) => !(target instanceof Element && target.closest('button, [role="button"], canvas'))

/**
 * 念題目，選項跟著關鍵字一起出來（T-109：關鍵字放在題目最前面，孩子還沒聽到關鍵字之前幾乎沒有東西可點）。
 * 第一句（關鍵字）真的開始播的那一刻呼叫 reveal；念完、被打斷、音檔載不到也會呼叫一次（保險，選項不會一直不出來）。
 */
export async function sayRevealing(reveal: () => void, ...keys: string[]) {
  const off = onSpeech((e) => {
    if ((e.type === 'seg' || e.type === 'whole') && e.key === keys[0]) reveal()
  })
  try {
    await say(...keys)
  } finally {
    off()
    reveal()
  }
}

// ── 聽完才算（T-173 A1，lib/listen-gate.ts）──────────────────────

/** 被擋下來的那一張輕晃一下（不是答錯的晃法、沒有聲音）；減少動態效果時只淡一下 */
export function wiggle(el: Element | null | undefined) {
  if (!(el instanceof HTMLElement) || typeof el.animate !== 'function') return
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  el.animate(
    still ? [{ opacity: 1 }, { opacity: 0.6 }, { opacity: 1 }] : [{ rotate: '0deg' }, { rotate: '-6deg' }, { rotate: '5deg' }, { rotate: '-3deg' }, { rotate: '0deg' }],
    { duration: 420, easing: 'ease-in-out' },
  )
}

/**
 * 題目整句念完才收答案（設計稿 2-3 節）。用法：
 * - 換題 `lg.reset()`；念題目 `await lg.ask(reveal, keys, ok)`（整句念完、ok() 還算數才醒，醒的時候輕輕叮一聲）；
 * - 點選項的時候先問 `lg.early(el, who, …)`：回傳 true 就是擋掉了（晃一下；這一題第一次再說 Listen first! 重念題目，念完呼叫 after），不要判對錯；
 * - 選項的外框加上 `lg.listening ? ' lg-listening' : ''`（淡一點、小一點，念完變回來）；
 * - 作答紀錄的 metrics 加上 `...lg.gate.metrics()`（念完以前點了幾次）。
 * 示範、答錯的說明不用 lg.ask（照 T-108 可以搶）。LISTEN_FIRST 關掉時 listening 永遠是 false，early 永遠回傳 false。
 */
export function useListenGate() {
  const ref = useRef<ListenGate | null>(null)
  if (!ref.current) ref.current = new ListenGate()
  const gate = ref.current
  const [listening, setListening] = useState(false)
  const ask = async (reveal: () => void, keys: readonly string[], ok: () => boolean) => {
    gate.listen()
    setListening(gate.listening)
    await sayRevealing(reveal, ...keys)
    if (!ok() || !gate.listening) return
    gate.wake()
    setListening(false)
    sfx.star()
  }
  return {
    gate,
    listening,
    reset() {
      gate.reset()
      setListening(false)
    },
    /** 題目前面還有別的要聽（聽開頭先念每張圖的名字）：先睡著，之後再 ask */
    hold() {
      gate.listen()
      setListening(gate.listening)
    },
    /** 不用再等了（輪到他、示範完）：直接醒 */
    wake() {
      gate.wake()
      setListening(false)
    },
    ask,
    early(
      el: Element | null | undefined,
      who: 'dodo' | 'bobo',
      flow: ReturnType<typeof useFlow>,
      live: { current: boolean },
      reveal: () => void,
      keys: readonly string[],
      after: () => void,
    ): boolean {
      const act = gate.tap()
      if (!act) return false
      wiggle(el)
      if (act === 'remind') {
        flow.cut()
        const ok = flow.begin(live)
        void (async () => {
          await say(`listen.first.${who}`)
          if (!ok()) return
          await ask(reveal, keys, ok)
          if (ok()) after()
        })()
      }
      return true
    },
  }
}
