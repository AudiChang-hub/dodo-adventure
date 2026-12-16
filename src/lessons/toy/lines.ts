// 去拿你的恐龍來（T-194）的台詞：全部英文、每句 ≤ 6 個字、叫孩子 buddy、不念中文。
// 英文課是豆豆說、數學課是波波說（同一句兩隻各一個音檔）。content/lines.ts import 這個檔；音檔由 PM 合併後在主 repo 跑 npm run audio。
// 「Watch me!」「Your turn!」沿用 teach.watch.*、teach.turn.*；數學一個一個數沿用 m.num.N。
import { def, type Speaker } from '../../content/registry'
import { LETTERS } from '../../content/letters'
import { TOY_KINDS, type ToyKind } from './plan'

/** 請他拿玩具、找玩具的兩隻恐龍 */
export const TOY_HOSTS = ['dodo', 'bobo'] as const satisfies readonly Speaker[]
export type ToyHost = (typeof TOY_HOSTS)[number]

/** 每一類念成什麼（單數、複數） */
const ONE: Record<ToyKind, string> = { dino: 'dinosaur', car: 'car', animal: 'animal' }
const MANY: Record<ToyKind, string> = { dino: 'dinosaurs', car: 'cars', animal: 'animals' }
const HI: Record<ToyKind, string> = { dino: 'Hi, dino!', car: 'Hi, car!', animal: 'Hi, little friend!' }
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five']

/** 數學排玩具最多排幾個（今天的數字 6 以上也只排 5 個：方向.md 第四節「今天的數字（1～5）」） */
export const LINE_MAX = 5
/** 今天要排幾個：今天的數字，6 以上也只排 5 個 */
export const lineCount = (n: number) => Math.max(1, Math.min(LINE_MAX, n))

export const askKey = (k: ToyKind, s: ToyHost) => `toy.ask.${k}.${s}`
export const againKey = (k: ToyKind, s: ToyHost) => `toy.again.${k}.${s}`
export const hiKey = (k: ToyKind, s: ToyHost) => `toy.hi.${k}.${s}`
export const mineKey = (k: ToyKind, s: ToyHost) => `toy.mine.${k}.${s}`
export const lineKey = (n: number) => `toy.line.${n}`
export const manyKey = (k: ToyKind, n: number) => `toy.many.${k}.${n}`
export const drawKey = (L: string) => `toy.draw.${L}`
export const WATCH_DRAW = 'toy.watch'
export const DREW = 'toy.drew'

for (const s of TOY_HOSTS)
  for (const k of TOY_KINDS) {
    // 開場：去拿你的恐龍來
    def(askKey(k, s), s, `Go get your | ${ONE[k]}!`)
    // 60 秒沒點：再請一次
    def(againKey(k, s), s, `Where is your | ${ONE[k]}, buddy?`)
    // 點了「拿來了」
    def(hiKey(k, s), s, HI[k])
    // 點了畫面上的恐龍（沒有玩具、不想去拿）
    def(mineKey(k, s), s, `Okay! Use my | ${ONE[k]}!`)
  }

// 數學：把今天的數字那麼多個排在平板前面
for (let n = 1; n <= LINE_MAX; n++) {
  def(lineKey(n), 'bobo', n === 1 ? 'Put | one in front!' : `Line up | ${NUM[n]}!`)
  for (const k of TOY_KINDS) def(manyKey(k, n), 'bobo', `${NUM[n][0].toUpperCase()}${NUM[n].slice(1)} ${n === 1 ? ONE[k] : MANY[k]}!`)
}

// 英文：豆豆先拿畫面上的玩具在空中畫一次，再請他拿自己的玩具畫
def(WATCH_DRAW, 'dodo', 'Watch me draw!')
for (const { letter } of LETTERS) def(drawKey(letter), 'dodo', `Draw | ${letter} in the air!`)
def(DREW, 'dodo', 'Great drawing, buddy!')

/** 這一項新加的全部台詞（測試、回報用） */
export const TOY_LINE_KEYS: readonly string[] = [
  ...TOY_HOSTS.flatMap((s) => TOY_KINDS.flatMap((k) => [askKey(k, s), againKey(k, s), hiKey(k, s), mineKey(k, s)])),
  ...Array.from({ length: LINE_MAX }, (_, i) => [lineKey(i + 1), ...TOY_KINDS.map((k) => manyKey(k, i + 1))]).flat(),
  WATCH_DRAW,
  ...LETTERS.map((x) => drawKey(x.letter)),
  DREW,
]
