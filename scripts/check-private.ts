// 孩子的名字不能進公開的網站（T-176 防回歸）。npm run verify 的一項；執行：npx tsx scripts/check-private.ts（失敗就 exit 1）
//
// 1. 台詞：帶假的 VITE_CHILD_NAME_ZH／EN 載入全部台詞（lines*.ts），台詞不能有假名字（台詞不再讀環境變數）；
//    有 .env.local 的時候（主 repo），也比對 .env.local 的名字和 STORY_PRIVATE_WORDS（沒有就印「略過」）。
// 2. 打包：帶假的 VITE_CHILD_NAME_ZH／EN 跑一次 vite build（打到暫存資料夾、不複製 public/、不動 dist/），
//    打出來的每個檔（JS、CSS、HTML、manifest、service worker）都不能有假名字。沒複製 public/，PWA 會警告 audio/*.json 找不到，不影響。
//    以前 src/lib/env.ts 整包讀 import.meta.env，Vite 會把所有 VITE_ 開頭的變數寫進 JS；vite.config.ts 的 envPrefix 擋住了。
// 輸出的訊息不印名字本身。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

let n = 0
const ok = (name: string) => console.log(`ok ${++n} ${name}`)

// 假名字要在載入任何專案模組之前放好：專案模組一律用動態 import（靜態 import 會比這幾行先執行，
// scripts/story/rules.ts 也會間接載入台詞），以前讀環境變數的台詞才會拿到假名字
const FAKE_ZH = '假名字測試甲'
const FAKE_EN = 'Qzxfakekid'
const KEYS = ['VITE_CHILD_NAME_ZH', 'VITE_CHILD_NAME_EN'] as const
const saved = KEYS.map((k) => process.env[k])
process.env.VITE_CHILD_NAME_ZH = FAKE_ZH
process.env.VITE_CHILD_NAME_EN = FAKE_EN
const fakes = [FAKE_ZH, FAKE_EN]

/** text 裡有沒有 word：英文不分大小寫、要是完整的字（名字很短，常會是別的字的一部分）；中文直接找 */
function has(text: string, word: string) {
  if (/^[\x20-\x7e]+$/.test(word)) {
    const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?<![A-Za-z])${esc}(?![A-Za-z])`, 'i').test(text)
  }
  return text.includes(word)
}

// ── 1. 台詞 ──────────────────────────────────────────────
// .env.local 的真名字：privateWordsFromEnv 先看 process.env，讀的時候先把假名字拿掉
const { privateWordsFromEnv } = await import('./story/rules')
KEYS.forEach((k, i) => (saved[i] === undefined ? delete process.env[k] : (process.env[k] = saved[i])))
const real = privateWordsFromEnv()
process.env.VITE_CHILD_NAME_ZH = FAKE_ZH
process.env.VITE_CHILD_NAME_EN = FAKE_EN

// 跟 npm run audio（scripts/extract-phrases.ts）一樣：lines.ts 登記全部台詞；中文三明治的中文另外在 zh-words.ts
const { allLines, plainText } = await import('../src/content/lines')
const { ZH_WORDS } = await import('../src/content/zh-words')
const lines = allLines()
assert.ok(lines.length > 1000, `台詞太少（${lines.length}），沒載到全部`)
const texts = [...lines.map(([key, l]) => `${key}\t${l.text}\t${plainText(l)}\t${l.zh ?? ''}`), ...ZH_WORDS.map((w) => `${w.key}\t${w.zh}`)]
const leakFake = texts.filter((t) => fakes.some((w) => has(t, w)))
assert.equal(leakFake.length, 0, `${leakFake.length} 句台詞帶了環境變數的名字（例如 ${leakFake[0]?.split('\t')[0]}）：台詞不能讀 VITE_CHILD_NAME_*`)
ok(`帶假名字載入全部台詞 ${lines.length} 句：沒有一句有名字（台詞不讀環境變數）`)
if (!real.length) console.log('沒有私人字詞，略過（沒有 .env.local：台詞和 .env.local 名字的比對不跑）')
else {
  const leakReal = texts.filter((t) => real.some((w) => has(t, w)))
  assert.equal(leakReal.length, 0, `${leakReal.length} 句台詞有 .env.local 的私人字詞（例如 ${leakReal[0]?.split('\t')[0]}）`)
  ok(`台詞 ${lines.length} 句 × .env.local 的私人字詞 ${real.length} 個：都沒有出現`)
}

// ── 2. 打包 ──────────────────────────────────────────────
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'dodo-private-'))
try {
  const { build } = await import('vite')
  await build({ logLevel: 'error', build: { outDir: out, emptyOutDir: true, copyPublicDir: false } })
  const files = (fs.readdirSync(out, { recursive: true }) as string[]).map((f) => path.join(out, f)).filter((f) => fs.statSync(f).isFile())
  const js = files.filter((f) => f.endsWith('.js'))
  assert.ok(js.length > 5, `打包出來的 JS 太少（${js.length}）`)
  const leaks: string[] = []
  for (const f of files) {
    const body = /\.(js|css|html|json|webmanifest|txt|svg|map)$/.test(f) ? fs.readFileSync(f, 'utf8') : ''
    const words = [...fakes, ...real]
    if (words.some((w) => has(path.basename(f), w) || has(body, w))) leaks.push(path.relative(out, f))
  }
  assert.equal(leaks.length, 0, `打包出來有名字的檔 ${leaks.length} 個：${leaks.slice(0, 5).join('、')}`)
  ok(`帶假的 VITE_CHILD_NAME_ZH／EN 打包：${files.length} 個檔（JS ${js.length} 個）的內容和檔名都找不到名字${real.length ? `，也找不到 .env.local 的私人字詞 ${real.length} 個` : ''}`)
} finally {
  // 暫存資料夾在英文路徑，rmSync 不會遇到中文路徑的問題
  fs.rmSync(out, { recursive: true, force: true })
}

console.log('ALL PASS')
