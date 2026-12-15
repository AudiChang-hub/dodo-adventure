// 挖恐龍化石的音效（T-186）：Web Audio 即時合成，不用音檔、不唱歌。走 lib/audio 的音效出口（跟著家長區的音量）。
// 挖沙「沙沙」、碰到骨頭「叮」、恐龍「吼」（低低的、不嚇人）、走路「咚咚」。
import { sfxBus } from '../../lib/audio'

let noiseBuf: AudioBuffer | null = null
function noiseBuffer(ctx: AudioContext) {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf
  const len = Math.floor(ctx.sampleRate * 1.2)
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = noiseBuf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  return noiseBuf
}

function osc(at: number, type: OscillatorType, f0: number, f1: number, dur: number, gain: number) {
  const { ctx, out } = sfxBus()
  const t = ctx.currentTime + at
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, t)
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.9)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + dur + 0.03)
}

function hiss(at: number, dur: number, gain: number, freq: number, q = 1) {
  const { ctx, out } = sfxBus()
  const t = ctx.currentTime + at
  const s = ctx.createBufferSource()
  s.buffer = noiseBuffer(ctx)
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = q
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  s.connect(f).connect(g).connect(out)
  s.start(t, Math.random() * 0.3, dur + 0.05)
}

/** 會不會出聲都不能讓遊戲壞掉（音效還沒解鎖、瀏覽器不支援） */
function safe(fn: () => void) {
  try {
    fn()
  } catch {
    /* 沒有聲音也照玩 */
  }
}

let lastDig = 0
let lastDing = 0

export const fossilSfx = {
  /** 挖一下：短短的沙沙（刷過去時最多每 0.09 秒一聲） */
  dig: () =>
    safe(() => {
      const now = performance.now()
      if (now - lastDig < 90) return
      lastDig = now
      hiss(0, 0.09, 0.22, 900 + Math.random() * 500, 0.8)
    }),
  /** 碰到骨頭：叮 */
  ding: () =>
    safe(() => {
      const now = performance.now()
      if (now - lastDing < 160) return
      lastDing = now
      osc(0, 'sine', 1568, 1568, 0.35, 0.16)
      osc(0.05, 'sine', 2349, 2349, 0.3, 0.07)
    }),
  /** 挖出來一整塊：沙子掉開的唰一聲 */
  brush: () => safe(() => hiss(0, 0.32, 0.2, 1400, 0.6)),
  /** 骨頭拼上去：喀 */
  click: () =>
    safe(() => {
      osc(0, 'triangle', 520, 380, 0.09, 0.22)
      hiss(0, 0.05, 0.25, 2600, 1.5)
    }),
  /** 恐龍吼一聲：低低的，從高往下滑，不尖、不大聲 */
  roar: () =>
    safe(() => {
      osc(0, 'sawtooth', 190, 95, 0.9, 0.09)
      osc(0, 'triangle', 140, 70, 0.95, 0.16)
      hiss(0, 0.8, 0.12, 380, 0.7)
    }),
  /** 走一步：咚 */
  stomp: () =>
    safe(() => {
      osc(0, 'sine', 110, 55, 0.22, 0.32)
      hiss(0, 0.08, 0.12, 300, 0.8)
    }),
}
