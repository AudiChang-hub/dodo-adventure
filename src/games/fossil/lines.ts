// 挖恐龍化石的台詞（T-186）：全部英文、豆豆說，每句 ≤ 6 個字，叫孩子 buddy。不唱歌、不念中文、不數數、不念字母。
// content/lines.ts import 這個檔；新台詞的音檔由 PM 合併後 npm run audio 產生。
// 「Or go home?」沿用 d.next.home（draw/DoneChoices）。
import { def } from '../../content/registry'
import { FOSSIL_DINOS, PLACES, SURPRISES, type Place, type Surprise } from './plan'

/** 開始：每個地點一句（地點輪流） */
export const introKey = (p: Place) => `fs.intro.${p}`
const INTRO: Record<Place, string> = {
  desert: 'Dig in the sand, buddy!',
  beach: 'Dig on the beach, buddy!',
  snow: 'Dig in the snow, buddy!',
  nest: 'Dig by the nest, buddy!',
}
for (const p of PLACES) def(introKey(p), 'dodo', INTRO[p])

/** 挖出一塊骨頭（輪流說，不一直說同一句） */
export const BONE_KEYS = ['fs.bone.a', 'fs.bone.b', 'fs.bone.c'] as const
def('fs.bone.a', 'dodo', 'A bone!')
def('fs.bone.b', 'dodo', 'Another bone!')
def('fs.bone.c', 'dodo', 'Ooh, a big bone!')

/** 驚喜：挖出來時說（蛋：先裂開，孵出小恐龍再說） */
export const surpriseKey = (s: Surprise) => `fs.find.${s}`
const FIND: Record<Surprise, string> = {
  egg: 'A baby dinosaur!',
  crab: 'A little crab!',
  wheel: 'An old, old wheel!',
}
for (const s of SURPRISES) def(surpriseKey(s), 'dodo', FIND[s])

/** 全部挖出來：骨頭飛到一起 */
def('fs.fly', 'dodo', 'Look! The bones go together!')
/** 骨架拼好：長出肉和顏色之前 */
def('fs.who', 'dodo', 'Who is it?')
/** 長出顏色、吼一聲：念英文名字（畫面不放字） */
export const nameKey = (id: string) => `fs.name.${id}`
for (const d of FOSSIL_DINOS) def(nameKey(d.id), 'dodo', `Roar! I'm a | ${d.en}!`)
/** 走一走 */
def('fs.walk', 'dodo', 'Stomp, stomp, stomp!')
/** 趴下睡覺（這一局結束） */
def('fs.nap', 'dodo', 'Time for a nap.')
/** 過程讚美（FB-3）：說他做了什麼 */
def('fs.dug', 'dodo', 'You dug up a dinosaur!')
/** 停在恐龍上：再挖一次？ */
def('fs.again', 'dodo', 'Dig again?')

/** 這個遊戲新加的全部台詞 key（測試、回報用） */
export const FOSSIL_LINE_KEYS: readonly string[] = [
  ...PLACES.map(introKey),
  ...BONE_KEYS,
  ...SURPRISES.map(surpriseKey),
  'fs.fly',
  'fs.who',
  ...FOSSIL_DINOS.map((d) => nameKey(d.id)),
  'fs.walk',
  'fs.nap',
  'fs.dug',
  'fs.again',
]
