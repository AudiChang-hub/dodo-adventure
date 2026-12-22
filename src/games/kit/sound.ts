// 遊戲角新遊戲（畫路開車、消防車）的音效：Web Audio 即時合成，不用音檔、不唱歌。走 lib/audio 的音效出口（跟著家長區的音量）。
import { sfxBus } from '../../lib/audio'

let buf: AudioBuffer | null = null
function noise(ctx: AudioContext) {
  if (buf && buf.sampleRate === ctx.sampleRate) return buf
  buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return buf
}
function osc(at: number, type: OscillatorType, f0: number, f1: number, dur: number, gain: number) {
  const { ctx, out } = sfxBus()
  const t = ctx.currentTime + at
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, t)
  if (f1 !== f0) o.frequency.linearRampToValueAtTime(f1, t + dur * 0.9)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + dur + 0.03)
}
function hiss(at: number, dur: number, gain: number, freq: number, q = 1) {
  const { ctx, out } = sfxBus()
  const t = ctx.currentTime + at
  const s = ctx.createBufferSource()
  s.buffer = noise(ctx)
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = q
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  s.connect(f).connect(g).connect(out)
  s.start(t, Math.random() * 0.3, dur + 0.05)
}
/** 會不會出聲都不能讓遊戲壞掉 */
const safe = (fn: () => void) => {
  try {
    fn()
  } catch {
    /* 沒有聲音也照玩 */
  }
}
let lastSpray = 0
export const gameSfx = {
  /** 叭叭：兩聲短短的 */
  beep: () => safe(() => [0, 0.2].forEach((t) => (osc(t, 'triangle', 440, 440, 0.14, 0.16), osc(t, 'triangle', 554, 554, 0.14, 0.1)))),
  splash: () => safe(() => (hiss(0, 0.35, 0.26, 1100, 0.7), hiss(0.12, 0.3, 0.14, 2400, 0.8))),
  /** 過小橋：叮、咚 */
  bridge: () => safe(() => (osc(0, 'sine', 880, 880, 0.35, 0.16), osc(0.18, 'sine', 659, 659, 0.4, 0.16))),
  ramp: () => safe(() => osc(0, 'sine', 330, 760, 0.45, 0.13)),
  /** 噴水：按著的時候一陣一陣，輕輕的 */
  spray: () =>
    safe(() => {
      const now = performance.now()
      if (now - lastSpray < 170) return
      lastSpray = now
      hiss(0, 0.24, 0.13, 1700 + Math.random() * 500, 0.6)
    }),
  /** 煙不見了：噗嘶 */
  puff: () => safe(() => (hiss(0, 0.4, 0.2, 700, 0.6), osc(0.05, 'sine', 660, 990, 0.25, 0.1))),
  /** 警笛：小聲、只有兩個音各一次（家長 2026-12-22 第 11 題：小聲又短） */
  siren: () => safe(() => (osc(0, 'sine', 520, 660, 0.4, 0.055), osc(0.42, 'sine', 660, 520, 0.42, 0.055))),
  /** 梯子升上去：喀、喀、喀 */
  ladder: () => safe(() => [0, 0.16, 0.32, 0.48].forEach((t, i) => osc(t, 'triangle', 300 + i * 60, 300 + i * 60, 0.09, 0.15))),
  slide: () => safe(() => osc(0, 'sine', 780, 300, 0.7, 0.12)),
}
