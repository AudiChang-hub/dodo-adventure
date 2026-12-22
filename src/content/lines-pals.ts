// 朋友會長大的台詞（T-206 養成設計）。content/lines.ts import 這個檔，npm run audio 才找得到。
// 全部英文、一句 ≤ 6 個字（PHASE-6），不念中文、不唱歌、不念名字。
// 朋友只會高興：不說餓、不說想你、不叫他別走、不說還差幾次（養成設計 1-3、3-1）。
import { ACT_LINE } from './lines-stickers'
import { FOODS, type FoodId } from './pal-foods'
import { PAL_COLORS } from '../lib/pals'
import { def } from './registry'

// ── 點朋友：長大以後反應越來越多 ─────────────────────────────
def('pal.squeak', 'dodo', 'Eep, eep!')
const CALLS: Record<keyof typeof ACT_LINE, [string, string]> = {
  dino: ['Rawr!', 'Roar, roar!'],
  car: ['Beep beep!', 'Honk, honk!'],
  animal: ['Hee hee!', 'La la la!'],
  sea: ['Blub, blub!', 'Splash!'],
  bug: ['Bzz, bzz!', 'Zip, zip!'],
  fruit: ['Crunch!', 'Pop, pop!'],
  treat: ['Mmm, mmm!', 'Sweet!'],
  sky: ['Twinkle, twinkle!', 'Whoosh!'],
  toy: ['Boing, boing!', 'Ta-da!'],
}
/** 招牌叫聲：每位朋友固定一種（lib/pals.ts 的 personaOf） */
for (const [cat, two] of Object.entries(CALLS)) two.forEach((x, i) => def(`pal.call.${cat}.${i}`, 'dodo', x))
def('pal.hi', 'dodo', 'Hi, buddy!')
for (const c of PAL_COLORS) def(`pal.color.${c}`, 'dodo', `I like | ${c}!`)
def('pal.copy', 'dodo', 'I can copy you!')
def('pal.teach', 'dodo', 'Watch me, baby!')

// ── 今天的夥伴、朋友記得昨天 ─────────────────────────────────
def('pal.come', 'dodo', 'Come with me!')
def('pal.coming', 'dodo', 'Hooray! || I am coming!')
const MEM: Record<string, string> = {
  drive: 'We drove a car yesterday!',
  fire: 'We drove the fire truck yesterday!',
  blocks: 'We built with blocks yesterday!',
  fossil: 'We dug up bones yesterday!',
  maze: 'We did a maze yesterday!',
  memory: 'We found pairs yesterday!',
  play: 'We played together yesterday!',
  wash: 'We made bubbles yesterday!',
  bed: 'I slept so well!',
  move: 'We stretched together yesterday!',
  learn: 'We learned together yesterday!',
}
for (const [k, x] of Object.entries(MEM)) def(`pal.mem.${k}`, 'dodo', x)
const ATE: Record<FoodId, string> = {
  'red-apple': 'an apple',
  banana: 'a banana',
  watermelon: 'watermelon',
  strawberry: 'strawberries',
  carrot: 'a carrot',
  broccoli: 'broccoli',
  bread: 'bread',
  'cheese-wedge': 'cheese',
  'ear-of-corn': 'corn',
  'poultry-leg': 'chicken',
  cupcake: 'a cupcake',
  'hot-pepper': 'a hot pepper',
}
for (const f of FOODS) def(`pal.mem.feed.${f.id}`, 'dodo', `We ate ${ATE[f.id]} yesterday!`)

// ── 睡一覺長大 ───────────────────────────────────────────────
def('pal.grow.hi', 'dodo', 'Look! || Your friend grew up!')
def('pal.grow.pick', 'dodo', 'Pick one for your friend!')
def('pal.grow.yes', 'dodo', 'Ooh! || I love it!')

// ── 照顧 ─────────────────────────────────────────────────────
def('pal.feed.hi', 'dodo', 'Pick something yummy!')
for (const f of FOODS) def(`pal.food.${f.id}`, 'dodo', `${f.en}!`)
def('pal.feed.love', 'dodo', 'Yum! My favorite!')
def('pal.feed.ok', 'dodo', 'Munch, munch, munch!')
def('pal.feed.yuck', 'dodo', 'Bleh! That tastes silly!')
def('pal.feed.hot', 'dodo', 'Ooh! || Hot, hot, hot!')
def('pal.wash.hi', 'dodo', 'Bath time! Rub, rub, rub!')
def('pal.wash.rinse', 'dodo', 'Now tap the shower!')
def('pal.wash.done', 'dodo', 'Ooh! || So clean and shiny!')
def('pal.corner.hi', 'dodo', 'Make my cozy corner!')

// ── 晚安（手電筒找朋友）─────────────────────────────────────
/** 朋友卡上的枕頭：再點一次才去睡 */
def('pal.sleep.ask', 'dodo', 'Sleepy? Tap the pillow again!')
def('pal.bed.hi', 'dodo', 'Find our sleepy friends!')
def('pal.bed.found', 'dodo', 'Hi! So sleepy...')
def('pal.bed.tuck', 'dodo', 'Now tuck them in!')
def('pal.bed.night', 'dodo', 'Night night, friends!')

// ── 孵蛋前的期待、幫寶寶學、恐龍動一動 ───────────────────────
def('pal.egg.who', 'dodo', 'Ooh! || Who is it?')
for (const L of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') def(`pal.help.${L}`, 'dodo', `Help baby find | ${L}!`)
def('pal.help.count', 'dodo', 'Help baby count!')
def('pal.baby.trace', 'dodo', 'Look! || Baby did it too!')
def('pal.move.hi', 'dodo', 'Move with me, buddy!')
