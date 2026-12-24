#!/usr/bin/env node
// 一鍵驗收（T-72）：npm run verify [-- --with-toddler [三歲測試的參數…]]
//
// 把合併前要跑的那一串檢查能平行的就平行跑，最後印一張表（每項 通過／失敗、關鍵數字、花了幾秒），任何一項失敗就以 1 結束。
// 只做檢查、不產生東西：音檔用 gen_audio.py --check（不連線、不寫檔），成長模擬的結果寫到暫存資料夾，不動 docs/。
//
//   npm run verify                              型別、單元測試、模擬、故事檢查、音檔檢查
//   npm run verify -- --with-toddler            接著跑三歲測試（完整版）
//   npm run verify -- --with-toddler --changed  接著只跑受影響的三歲測試（--changed 之後的參數都交給 tests/toddler/run.mjs）
//   npm run verify -- --only tsc,lessons-teach  只跑某幾項（id 見下面 CHECKS）
//
// 每一項的完整輸出在 test-results/verify/<id>.log；表格另存 test-results/verify/verify.md。
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const ti = args.indexOf('--with-toddler')
const toddlerArgs = ti >= 0 ? args.slice(ti + 1) : null
const own = ti >= 0 ? args.slice(0, ti) : args
const only = own.includes('--only') ? own[own.indexOf('--only') + 1].split(',') : null
const logDir = path.join(root, 'test-results', 'verify')
const tmp = path.join(os.tmpdir(), `dodo-verify-${process.pid}`)

const num = (re, s) => re.exec(s)?.[1]
// Windows 經過 shell 跑（npx 是 .cmd）：有空格的參數要加引號
const q = (a) => (process.platform === 'win32' && /[\s&()]/.test(a) ? `"${a}"` : a)
const oks = (s) => (s.match(/^ok \d+/gm) ?? []).length
/** 單元測試：每一條 ok、最後 ALL PASS */
const unit = (s) => ({ ok: /ALL PASS/.test(s), key: `${oks(s)} 項 ok${/ALL PASS/.test(s) ? '' : `，${(s.match(/^not ok|^FAIL|✗/gm) ?? []).length} 項失敗`}` })

/**
 * 每一項：cmd（陣列，第一個是程式）、check(輸出, exit code) → { ok, key }（key 是表上的關鍵數字）。
 * exit code 不是 0 一律算失敗；check 再看輸出裡的關鍵數字。
 */
const CHECKS = [
  { id: 'tsc', name: '型別檢查（src）', cmd: ['npx', 'tsc', '-p', 'tsconfig.json'], check: (s) => ({ ok: true, key: `${(s.match(/error TS\d+/g) ?? []).length} 個錯誤` }) },
  { id: 'tsc-toddler', name: '型別檢查（三歲測試）', cmd: ['npx', 'tsc', '-p', 'tests/toddler/tsconfig.json'], check: (s) => ({ ok: true, key: `${(s.match(/error TS\d+/g) ?? []).length} 個錯誤` }) },
  { id: 'test-reset-cloud', name: '單元：重置的雲端刪除', cmd: ['npx', 'tsx', 'scripts/test-reset-cloud.ts'], check: unit },
  { id: 'test-readiness', name: '單元：下一步準備度', cmd: ['npx', 'tsx', 'scripts/test-readiness.ts'], check: unit },
  { id: 'test-today-world', name: '單元：今天的世界（相鄰兩天不重複、素材都在）、玩法輪替', cmd: ['npx', 'tsx', 'scripts/test-today-world.ts'], check: unit },
  { id: 'test-draw-brushes', name: '單元：畫畫的魔法筆（連續兩次不一樣）、印章、發呆時今天的一句', cmd: ['npx', 'tsx', 'scripts/test-draw-brushes.ts'], check: unit },
  { id: 'test-math-plan', name: '單元：數學課出題與熟練', cmd: ['npx', 'tsx', 'scripts/test-math-plan.ts'], check: unit },
  { id: 'test-topic-plan', name: '單元：數學小主題（比一比、位置、大小長短高矮、形狀：出題、3 選 1、解鎖順序、玩法和概念、台詞；玩一玩數字＋小主題）', cmd: ['npx', 'tsx', 'scripts/test-topic-plan.ts'], check: unit },
  { id: 'test-math-stage4', name: '單元：數學 4 歲內容（門的開、退級、暫停、一眼看出、數字小路）', cmd: ['npx', 'tsx', 'scripts/test-math-stage4.ts'], check: unit },
  { id: 'test-zh-course', name: '單元：中文課文一天兩篇（一舊一新）、聊一聊、中文課不出聲', cmd: ['npx', 'tsx', 'scripts/test-zh-course.ts'], check: unit },
  { id: 'test-zh-stage4', name: '單元：中文 4 歲內容（門的開、退級、暫停、加長版、找字 4 選 1）', cmd: ['npx', 'tsx', 'scripts/test-zh-stage4.ts'], check: unit },
  { id: 'test-play-gate', name: '單元：遊戲角的鎖（認識完今天的新朋友：英文、數學兩段今天都上完、今天先打開、一直開著、跨日）', cmd: ['npx', 'tsx', 'scripts/test-play-gate.ts'], check: unit },
  { id: 'test-logic', name: '單元：邏輯遊戲（出題、升降級、答案在選項裡、規律正確、不給貼紙）', cmd: ['npx', 'tsx', 'scripts/test-logic.ts'], check: unit },
  { id: 'test-tab-merge', name: '單元：兩個分頁同時開的存檔合併（貼紙、朋友、陪伴只增不減、一天 3 次不變、格式不變）', cmd: ['npx', 'tsx', 'scripts/test-tab-merge.ts'], check: unit },
  { id: 'test-tab-keep', name: '單元：重置後舊分頁不會把舊資料寫回來、寫入失敗再試不重複加、連著存不重複加', cmd: ['npx', 'tsx', 'scripts/test-tab-keep.ts'], check: unit },
  { id: 'test-puzzle-maze', name: '單元：拼圖、迷宮（圖庫、不跟最近幾張一樣、迷宮走得到、岔路上限、不穿牆、升降級、數字小路、字母迷宮、三種輪流）', cmd: ['npx', 'tsx', 'scripts/test-puzzle-maze.ts'], check: unit },
  { id: 'test-picnic-drum', name: '單元：小熊野餐、鼓聲停（內容量、不跟最近幾次重複、數量範圍、給多給少、停住了沒、升降級、版面、台詞和音檔）、選玩法排法', cmd: ['npx', 'tsx', 'scripts/test-picnic-drum.ts'], check: unit },
  { id: 'test-match', name: '單元：翻翻牌、影子配對（圖庫 ≥ 150、牌背、場景、不跟最近幾局一樣、輪廓很像的、升降級、台詞音檔）', cmd: ['npx', 'tsx', 'scripts/test-match.ts'], check: unit },
  { id: 'test-where-feel', name: '單元：躲在哪裡、心情臉（內容量、選項數、答案唯一、不跟最近幾題一樣、升降級、台詞 ≤ 6 個字、音檔）', cmd: ['npx', 'tsx', 'scripts/test-where-feel.ts'], check: unit },
  { id: 'test-blocks', name: '單元：積木蓋蓋看（模型 ≥ 200、每個看得出是什麼不重複、撐得住放得完、顏色 ≥ 8、不跟最近 10 個重複、托盤多放的不會是答案、步驟、升降級、版面 ≥ 2 公分、自由蓋、台詞音檔）、選單有它', cmd: ['npx', 'tsx', 'scripts/test-blocks.ts'], check: unit },
  { id: 'test-topple', name: '單元：恐龍推倒塔（6 隻輪流、驚喜約 1/6 不連兩輪、倒法固定、落在底板、1.5 秒內倒完、減少動態只淡出、恐龍不擋塔和按鈕、紀錄 explore 不進熟練、台詞音檔）', cmd: ['npx', 'tsx', 'scripts/test-topple.ts'], check: unit },
  { id: 'test-eyebreak-move', name: '單元：恐龍動一動（T-195 護眼休息：至少 4 種動作輪流、連續兩次不一樣、全部安靜不跺腳不跳、先看 2 秒再變暗、長度 20 秒、間隔照家長區設定、陪玩小字做 3 次、紀錄 explore 不進熟練、台詞 ≤ 6 個字）', cmd: ['npx', 'tsx', 'scripts/test-eyebreak-move.ts'], check: unit },
  { id: 'test-dino-cheer', name: '單元：恐龍的慶祝動作（T-212：每隻至少 4 種、連續兩次不一樣、同一次慶祝重畫不換、腳不離地不閃、1.35 秒內做完回原位；平常、開心、睡覺、探頭、靜止的圖跟改之前一樣）', cmd: ['npx', 'tsx', 'scripts/test-dino-cheer.ts'], check: unit },
  { id: 'test-race-hide', name: '單元：恐龍賽跑棋、躲起來了幾隻（內容量、同一天不重複、骰子點數、走的格子、選項含答案、分與合、升降級、台詞 ≤ 6 個字、音檔）', cmd: ['npx', 'tsx', 'scripts/test-race-hide.ts'], check: unit },
  { id: 'test-order-listen', name: '單元：故事排順序、聽兩步驟指令、心情臉「為什麼」（內容量、同一天不重複、順序看得出來、答案唯一、選項數、升降級、熟練了才開、台詞 ≤ 6 個字、音檔）', cmd: ['npx', 'tsx', 'scripts/test-order-listen.ts'], check: unit },
  { id: 'test-sort-seesaw', name: '單元：豆豆收拾換規則（同一堆換規則、衝突題、兩個一起看、組合 ≥ 300、同一天不重複、原本 1～5 級不變）、蹺蹺板（東西 ≥ 40、重的明顯比較重、大的不一定比較重、排輕重、一天不重複、升降級、台詞音檔）', cmd: ['npx', 'tsx', 'scripts/test-sort-seesaw.ts'], check: unit },
  { id: 'test-logic-pick', name: '單元：遊戲角選單（孩子端一次四張、照今天的輪替（T-205）、平板排一排、賽跑棋不參加；16 張分類排法留著：每張剛好一類、平板一頁放下、卡片 ≥ 2.5 公分）', cmd: ['npx', 'tsx', 'scripts/test-logic-pick.ts'], check: unit },
  { id: 'test-fossil', name: '單元：挖恐龍化石（骨頭拼得起來、埋的位置、每次都挖得完不會卡住、拼好的位置、不跟最近幾隻一樣、地點輪流、驚喜偶爾、紀錄 explore 不算熟練、選單不留空格、台詞）', cmd: ['npx', 'tsx', 'scripts/test-fossil.ts'], check: unit },
  { id: 'test-corner-t184', name: '單元：遊戲角入口與純玩、敲恐龍蛋（T-184：認識完今天的新朋友就開、遊戲角不出數字字母、選單每天換樣子、迷宮先選大小不動等級、蛋裡 3 張至少 2 張最愛、收下直接收起來）', cmd: ['npx', 'tsx', 'scripts/test-corner-t184.ts'], check: unit },
  { id: 'test-corner-new', name: '單元：遊戲角新遊戲和輪替（T-205：路一定接得到車庫、煙只會變小、地點天氣不連兩次、溫和的台詞、兩週換一張、釘住、亂畫的路有上限、輪回來不說新的）', cmd: ['npx', 'tsx', 'scripts/test-corner-new.ts'], check: unit },
  { id: 'test-pals', name: '單元：朋友會長大（T-206：陪伴次數、每天上限、睡一覺才長大、一天一位、平板日期調來調去不重複給也不卡住、夥伴、個性、菜單、舊資料、跟課程分開）', cmd: ['npx', 'tsx', 'scripts/test-pals.ts'], check: unit },
  { id: 'test-friend-dex', name: '單元：恐龍朋友圖鑑（T-203：一天一顆蛋不累積、朋友是今天的代表字、印章、遊戲角認識完就開、只有一個首頁、平板日期調來調去不多孵、複習間隔、朋友卡小遊戲出題、台詞）', cmd: ['npx', 'tsx', 'scripts/test-friend-dex.ts'], check: unit },
  { id: 'test-free-lessons', name: '單元：首頁三個入口（T-210：英文連進 27 次、數字 6 次、中文 5 次每次不同、換輪不連兩次、家長挑的篇、玩法和數的東西每次換、朋友的字母不變、不開遊戲角、重置會清）', cmd: ['npx', 'tsx', 'scripts/test-free-lessons.ts'], check: unit },
  { id: 'test-stage4-registry', name: '單元：家長區 4 歲內容（三科的門、暫停的 kv、尚未提供、每堂出多少）', cmd: ['npx', 'tsx', 'scripts/test-stage4-registry.ts'], check: unit },
  {
    id: 'zh-layout',
    name: '中文課文排版（180 篇 × 每行亮起來 × 3 種尺寸，字不被圖蓋住、不超出課本）',
    cmd: ['node', 'scripts/check-zh-layout.mjs'],
    check: (s) => {
      const m = /共 (\d+) 個畫面，排版問題 (\d+) 個/.exec(s)
      return { ok: !!m && m[2] === '0', key: m ? `${m[1]} 個畫面、問題 ${m[2]} 個` : '沒有結果' }
    },
  },
  {
    id: 'overlap',
    name: '不重疊（T-177：平板 1200×786，中文找一樣的字的小迷宮、翻翻牌從開始到等下一步，字格、大字卡、打勾、腳印、下一步箭頭、提示手指、返回鍵、星星列、陪玩提示、恐龍互相不壓到；T-189：英文玩一玩的泡泡示範念題目以前，泡泡不露出畫面）',
    cmd: ['node', 'scripts/check-overlap.mjs'],
    check: (s) => {
      const m = /共 (\d+) 個畫面，遮擋 (\d+) 個/.exec(s)
      return { ok: !!m && m[2] === '0', key: m ? `${m[1]} 個畫面、遮擋 ${m[2]} 個` : '沒有結果' }
    },
  },
  {
    id: 'overlap-corner',
    name: '不重疊（T-184：平板 1200×786，貼紙卡集滿的敲恐龍蛋（含最寬的字幕、會動的特別貼紙）、迷宮選大小、遊戲角選單上的手，手和按鈕、字、返回鍵、陪玩小字、字幕互相不壓到）',
    cmd: ['node', 'scripts/check-overlap-corner.mjs'],
    check: (s) => {
      const m = /共 (\d+) 個畫面，遮擋 (\d+) 個/.exec(s)
      return { ok: !!m && m[2] === '0', key: m ? `${m[1]} 個畫面、遮擋 ${m[2]} 個` : '沒有結果' }
    },
  },
  ...[
    ['check-dex-guard', '朋友圖鑑的重複、離開、時鐘（T-203 驗收 B1～B5：長大不連跳、連點只算一次、玩完馬上離開、晚安回得來、平板日期調前調後）'],
    ['check-pals', '朋友會長大（T-206：長大、夥伴、餵、洗、小角落、學他做、晚安、認識時寶寶跟著描、手機不跑版）'],
    ['check-corner-new', '遊戲角新遊戲和輪替（T-205：選單四張、畫路開車、消防車、發呆提示、夥伴、釘住、手機不跑版）'],
    ['check-polish', '大改版驗收後的小問題（T-207：翻翻牌玩完不蓋牌、離開後不多一句、兩個分頁不互蓋、過午夜、按著離開、第一句不被切、直式字幕、關 App 的陪伴、字母迷宮）'],
    ['check-en-word', '英文課的單字在同一行（T-209：量打包後的版本，字母在字首、字中、字尾和長的字，平板、手機直式；故事配對字卡、新單字卡的樣子）'],
    ['check-free-lessons', '首頁三個入口（T-210：平板手機看得到點得到、三科各進兩次內容不同、中途離開換新的、上完回首頁、今天的朋友和遊戲角不變、舊存檔、重置、家長區）'],
    ['friend-dex-shots', '恐龍朋友圖鑑全流程（T-203：孵蛋、認識、朋友卡、小遊戲、首頁、手機，存截圖）'],
  ].map(([id, name]) => ({
    id,
    name: `實機：${name}`,
    alone: true,
    // 截圖放 test-results/（不進 git），不蓋掉 docs/ 裡的
    cmd: ['node', `scripts/${id}.mjs`, `test-results/${id}`],
    check: (s) => {
      const m = /共 (\d+) 項，不合格 (\d+) 項/.exec(s)
      return { ok: !!m && m[2] === '0', key: m ? `${m[1]} 項、不合格 ${m[2]} 項` : '沒有結果' }
    },
  })),
  {
    id: 'sticker-fx',
    name: '特別貼紙在首頁的朋友格子裡會動（T-191：平板 1200×786，格子裡的特別貼紙在動、舊的不動、減少動態一個動畫都沒有、位置大小跟一般的一樣、不多遮擋）',
    cmd: ['node', 'scripts/check-sticker-fx.mjs'],
    check: (s) => {
      const m = /共 (\d+) 項，不合格 (\d+) 項/.exec(s)
      return { ok: !!m && m[2] === '0', key: m ? `${m[1]} 項、不合格 ${m[2]} 項` : '沒有結果' }
    },
  },
  {
    id: 'sticker-book',
    name: '首頁的朋友格子（T-201、T-203：平板 1200×786、手機直式，一打開就是全部朋友、新拿到的排前面亮一下只亮一次、示範點最新那張、點一下純玩會動、旁邊冒出一起玩的小拼圖、星星盒；朋友 ≥ 2 公分、沒有左右捲、星星盒不被擠出去；舊的貼貼樂資料還在不會出錯、重置學習進度後沒有朋友也不出錯；手機直式不跑版）',
    cmd: ['node', 'scripts/check-sticker-book.mjs'],
    check: (s) => {
      const m = /共 (\d+) 項，不合格 (\d+) 項/.exec(s)
      return { ok: !!m && m[2] === '0', key: m ? `${m[1]} 項、不合格 ${m[2]} 項` : '沒有結果' }
    },
  },
  {
    id: 'blocks-touch',
    name: '積木對位（T-178：平板 1200×786，遊戲角積木用觸控拖、點、示範：抓的地方跟著手指、照積木對好放手就放進那一格、點那一格靠邊也算、示範的手一路帶著積木）',
    cmd: ['node', 'scripts/check-blocks-touch.mjs'],
    check: (s) => {
      const m = /共 (\d+) 項，不準 (\d+) 項/.exec(s)
      return { ok: !!m && m[2] === '0', key: m ? `${m[1]} 項、不準 ${m[2]} 項` : '沒有結果' }
    },
  },
  {
    id: 'back-exit',
    name: '返回不離開 App（T-190：用瀏覽器端的上一頁模擬 Android 返回手勢，點過一下之後在首頁、認識新朋友、一堂課、示範中、睡覺畫面連續返回、返回和點輪流、連續 30 次都留在 App；著色本 → 畫畫 → 首頁照舊；CloseWatcher 用 Esc 量：剛開還沒點過也每次接住、回上一層、不換上一頁）',
    cmd: ['node', 'scripts/check-back-exit.mjs'],
    check: (s) => {
      const m = /共 (\d+) 項，離開 App (\d+) 項/.exec(s)
      return { ok: !!m && m[2] === '0', key: m ? `${m[1]} 項、離開 App ${m[2]} 項` : '沒有結果' }
    },
  },
  {
    id: 'multitouch',
    name: '多指不跳出去（T-192：平板 1200×786 用真的觸控，三堂課、認識新朋友、朋友卡、朋友的小遊戲、遊戲角四張、推倒塔、畫畫、著色本、首頁：3～5 指同按、手掌、多指一起滑、捏合、系統接走（touchcancel）、從返回鍵滑走，返回鍵和回首頁的小房子都不算；單指點、另一指按著時點返回鍵照舊回上一層）',
    cmd: ['node', 'scripts/check-multitouch.mjs'],
    check: (s) => {
      const m = /共 (\d+) 項（對照組 (\d+) 項：照舊要回上一層，沒回去 (\d+) 項），跳出去 (\d+) 項/.exec(s)
      return { ok: !!m && m[3] === '0' && m[4] === '0', key: m ? `${m[1]} 項、跳出去 ${m[4]} 項、對照組沒回去 ${m[3]}/${m[2]} 項` : '沒有結果' }
    },
  },
  {
    id: 'together',
    name: '一起玩（真的 App、平板 1200×786。T-195 恐龍動一動：照家長區的間隔出現、關閉就不出現、做給他看 → 變暗 → 亮回來回首頁、字幕和家長入口在上面、記一筆、下一次換動作、六個動作減少動態都不動；推倒塔一個人玩：選玩法兩張大圖、推倒、紀錄、返回一層；不遮擋、手機直式不跑版）',
    cmd: ['node', 'scripts/check-together.mjs'],
    check: (s) => {
      const m = /共 (\d+) 項，不合格 (\d+) 項/.exec(s)
      return { ok: !!m && m[2] === '0', key: m ? `${m[1]} 項、不合格 ${m[2]} 項` : '沒有結果' }
    },
  },
  { id: 'test-devserver', name: '單元：畫面檢查的 vite（T-199 重現測試：同時開兩個埠不一樣、都回 200，依賴快取各自一份，關掉一個只關自己的 PID、另一個照舊回 200，不監看檔案）', cmd: ['node', 'scripts/test-devserver.mjs'], check: unit },
  {
    id: 'check-zh',
    name: '單字三明治的中文（check-zh：每個教學卡的字都有中文台詞和音檔）',
    cmd: ['npx', 'tsx', 'scripts/check-zh.ts'],
    check: (s) => ({ ok: /缺漏 0/.test(s), key: (/(教學卡上的字 \d+ 個.*缺漏 \d+)/.exec(s)?.[1] ?? '沒有結果').replace(/（[^）]*）/, '') }),
  },
  { id: 'test-child-name', name: '單元：孩子的稱呼只存本機（讀取、整理空白、預設值、localStorage 不能用、JSON 壞掉、英文課照本機的英文名字排字母）', cmd: ['npx', 'tsx', 'scripts/test-child-name.ts'], check: unit },
  { id: 'check-private', name: '名字不進公開網站（帶假的 VITE_CHILD_NAME_* 打包，dist 找不到；全部台詞不含名字，有 .env.local 才比對真名字）', cmd: ['npx', 'tsx', 'scripts/check-private.ts'], check: unit },
  { id: 'test-english', name: '單元：英文課（開頭音不算重上、名字的字母先、答錯的說明）', cmd: ['npx', 'tsx', 'scripts/test-english.ts'], check: unit },
  { id: 'test-stroke-order', name: '單元：數字筆順（0～9 的筆數、起點、方向照台灣課本，T-153）、英文描字板的大小寫跟筆順表一致', cmd: ['npx', 'tsx', 'scripts/test-stroke-order.ts'], check: unit },
  { id: 'test-letter-strokes', name: '單元：字母一筆畫（T-183：52 個字母的筆數、起點、方向照表；一筆裡每一段照 T-153 每一筆的起點方向；一筆畫的描一筆就完成、多筆照舊；轉角折回放手接得上）', cmd: ['npx', 'tsx', 'scripts/test-letter-strokes.ts'], check: unit },
  { id: 'test-abc', name: '單元：字母遊戲時間（只用學過的字母和教過的字、選項 2～3 個、接著玩、換遊戲）', cmd: ['npx', 'tsx', 'scripts/test-abc.ts'], check: unit },
  { id: 'test-listen-gate', name: '單元：聽完才算（念完以前點的不算、一題最多提醒一次、換題重來、early 次數、三堂課都接上、台詞）', cmd: ['npx', 'tsx', 'scripts/test-listen-gate.ts'], check: unit },
  { id: 'test-concept', name: '單元：新的熟練（試算）（玩法表、能算的作答、兩種玩法、做出來、6 次 5 對、3 天、隔 2 天、舊的熟練當快會了、家裡的證據、孩子端不讀）', cmd: ['npx', 'tsx', 'scripts/test-concept.ts'], check: unit },
  { id: 'test-en-a3', name: '單元：英文課新骨架（今天的字母、複習字母、骨架、舊進度、3 選 1、字母迷宮、積木框、台詞）', cmd: ['npx', 'tsx', 'scripts/test-en-a3.ts'], check: unit },
  { id: 'test-lesson-short', name: '單元：每堂課縮短（T-197：英文玩一玩 2 題、描字段落不動、以前的挑戰題作答不影響熟練、設計值秒數比以前短）', cmd: ['npx', 'tsx', 'scripts/test-lesson-short.ts'], check: unit },
  { id: 'test-zh-a3', name: '單元：中文找一樣的字三種玩法、星星題、課本的字（不出聲、不影響升級）', cmd: ['npx', 'tsx', 'scripts/test-zh-a3.ts'], check: unit },
  { id: 'test-heard', name: '單元：聽完才答（關鍵字念完了沒、熟練只看聽完才答、家長區統計、答案位置隨機）', cmd: ['npx', 'tsx', 'scripts/test-heard.ts'], check: unit },
  { id: 'test-story-flow', name: '單元：會動的繪本（一章最多 6 頁、一句一個動作、第 2 天停頓點、第 3 天選圖、單字三明治）', cmd: ['npx', 'tsx', 'scripts/test-story-flow.ts'], check: unit },
  { id: 'test-story-en', name: '單元：故事時間英文版課文（180 篇 4 句短句、三明治、每頁有圖、故事題、認角色、找一樣的英文字）', cmd: ['npx', 'tsx', 'scripts/test-story-en.ts'], check: unit },
  { id: 'test-story-live', name: '單元：每週新故事直接上線（不用家長通過、撤下不播、重寫過再上線）', cmd: ['npx', 'tsx', 'scripts/test-story-live.ts'], check: unit },
  { id: 'test-sticker-book', name: '單元：朋友格子（最新的在最前面、每張固定歪一點、點了換反應、三明治只用現有中文音檔；格子在首頁、亮光跟著走、星星盒、新拿到的亮一下、貼貼樂拿掉了）', cmd: ['npx', 'tsx', 'scripts/test-sticker-book.ts'], check: unit },
  { id: 'test-sticker-fx', name: '單元：會動的特別貼紙（T-191：每顆蛋約 1/8、一顆最多一張、存檔 fx 不升版、舊存檔一張不少不會動、壞值當一般、一般貼紙畫法不變、煙在格子裡、減少動態不動）', cmd: ['npx', 'tsx', 'scripts/test-sticker-fx.ts'], check: unit },
  {
    id: 'lessons-teach',
    name: '三堂課不教不考（check-lessons-teach）',
    cmd: ['npx', 'tsx', 'scripts/check-lessons-teach.ts'],
    check: (s) => {
      const n = num(/沒教就考 (\d+) 個/, s)
      const bad = /壞例子擋下 (\d+)\/(\d+)/.exec(s)
      const caught = !!bad && bad[1] === bad[2]
      return { ok: n === '0' && caught, key: `${n == null ? '找不到「沒教就考 N 個」' : `沒教就考 ${n} 個`}、${bad ? `壞例子擋下 ${bad[1]}/${bad[2]}` : '找不到壞例子的結果'}` }
    },
  },
  {
    id: 'check-story-builtin',
    name: '故事檢查（--builtin）',
    cmd: ['npx', 'tsx', 'scripts/check-story.ts', '--builtin'],
    check: (s) => ({ ok: /全部合格/.test(s), key: `${(s.match(/^✓/gm) ?? []).length} 份合格${/全部合格/.test(s) ? '' : `，${(s.match(/^✗/gm) ?? []).length} 份不合格`}` }),
  },
  {
    id: 'check-story-fixtures',
    name: '故事檢查（--fixtures）',
    cmd: ['npx', 'tsx', 'scripts/check-story.ts', '--fixtures'],
    check: (s) => ({ ok: /全部合格/.test(s), key: `壞劇本擋下 ${(s.match(/^✓ 擋下/gm) ?? []).length}/${num(/故意寫壞的劇本（(\d+) 份/, s) ?? '?'}、示範 ${(s.match(/^✓ 手寫/gm) ?? []).length} 份合格` }),
  },
  { id: 'check-story-themes', name: '故事資料（check-story-themes）', cmd: ['npx', 'tsx', 'scripts/check-story-themes.ts'], check: (s) => ({ ok: /全部通過/.test(s), key: (/^(通用章節：[^（]*)/m.exec(s)?.[1] ?? '').trim() }) },
  {
    id: 'audio',
    name: '音檔（npm run audio 的檢查模式）',
    // extract-phrases --check 把清單印到 stdout、gen_audio.py --check 從 stdin 讀：兩邊都不寫檔
    cmd: ['node', 'scripts/verify.mjs', '--audio-check'],
    check: (s) => {
      const m = /missing (\d+), untimed (\d+), stale (\d+)/.exec(s)
      // 中文課文、中文數數的音檔 2026-11-03 拿掉：public/audio 底下不能再有 zh-lesson、zh-math（單字三明治的 zh/ 要留著）
      const zh = /zh dirs: (\d+)/.exec(s)?.[1]
      return {
        ok: !!m && m[1] === '0' && m[2] === '0' && zh === '0',
        key: m ? `缺 ${m[1]}、沒時間軸 ${m[2]}（多出來的舊檔 ${m[3]}）、中文課文／數數音檔資料夾 ${zh ?? '?'}` : '沒有結果',
      }
    },
  },
]

// 音檔檢查：兩個程式接起來（Windows 的 shell 管線不好處理中文輸出，自己接）
if (args.includes('--audio-check')) {
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  const ex = spawn('npx', ['tsx', 'scripts/extract-phrases.ts', '--check'], { cwd: root, env, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'inherit'] })
  const py = spawn('python', ['scripts/gen_audio.py', '--check', '--lines', '-'], { cwd: root, env, stdio: ['pipe', 'inherit', 'inherit'] })
  ex.stdout.pipe(py.stdin)
  const [a, b] = await Promise.all([new Promise((r) => ex.on('exit', r)), new Promise((r) => py.on('exit', r))])
  process.exit(a || b ? 1 : 0)
}

fs.mkdirSync(logDir, { recursive: true })
fs.mkdirSync(tmp, { recursive: true })

function runOne(c) {
  return new Promise((res) => {
    const t = Date.now()
    const p = spawn(c.cmd[0], c.cmd.slice(1).map(q), { cwd: root, env: { ...process.env, PYTHONIOENCODING: 'utf-8', FORCE_COLOR: '0' }, shell: process.platform === 'win32' })
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (out += d))
    p.on('exit', (code) => {
      const sec = Math.round((Date.now() - t) / 1000)
      fs.writeFileSync(path.join(logDir, `${c.id}.log`), out)
      let r
      try {
        r = c.check(out, code)
      } catch (e) {
        r = { ok: false, key: `看不懂輸出：${e.message}` }
      }
      const ok = code === 0 && r.ok
      console.log(`${ok ? '✓' : '✗'} ${c.name}（${sec} 秒）${r.key ? `：${r.key}` : ''}`)
      res({ ...c, ok, code, key: r.key + (code !== 0 && r.ok ? `（exit ${code}）` : ''), sec, out })
    })
  })
}

const t0 = Date.now()
const todo = CHECKS.filter((c) => !only || only.includes(c.id))
// 全部一起跑：最久的是成長模擬（3～4 分鐘），其他都在半分鐘內；同時跑的數量留一半 CPU 給別的工作階段
const limit = Math.max(4, Math.floor((os.availableParallelism?.() ?? os.cpus().length) * 0.75))
console.log(`驗收：${todo.length} 項，最多 ${limit} 項同時跑…\n`)
const results = []
const queue = todo.filter((c) => !c.alone)
await Promise.all(
  Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) results.push(await runOne(queue.shift()))
  }),
)
// 照真的時間點、等的實機檢查：電腦很忙時點擊會慢半秒、不準，等別的跑完再一個一個跑
for (const c of todo) if (c.alone) results.push(await runOne(c))
results.sort((a, b) => todo.findIndex((c) => c.id === a.id) - todo.findIndex((c) => c.id === b.id))
const checkSec = Math.round((Date.now() - t0) / 1000)

// 三歲測試（--with-toddler）：排在最後、獨占 CPU（自己也會排隊）
if (toddlerArgs) {
  const t = Date.now()
  const out = path.join(root, 'test-results', 'toddler')
  const outArg = toddlerArgs.includes('--out-dir') ? path.resolve(toddlerArgs[toddlerArgs.indexOf('--out-dir') + 1]) : out
  console.log(`\n三歲測試：npm run test:toddler -- ${toddlerArgs.join(' ')}\n`)
  const code = await new Promise((res) => {
    const p = spawn('node', ['tests/toddler/run.mjs', ...toddlerArgs].map(q), { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
    p.on('exit', (c) => res(c ?? 1))
  })
  let key = ''
  try {
    const rep = fs.readFileSync(path.join(outArg, 'report.md'), 'utf8')
    const n = /問題共 \*\*(\d+)\*\* 種/.exec(rep)?.[1]
    const rp = /每次都重現 \| \*\*(\d+)\*\*/.exec(rep)?.[1]
    const fl = /偶發 \| \*\*(\d+)\*\*/.exec(rep)?.[1]
    key = `問題 ${n ?? 0} 種${rp != null ? `（每次都重現 ${rp}、偶發 ${fl}）` : ''}；報告 ${path.relative(root, path.join(outArg, 'report.md'))}`
  } catch {
    key = code === 0 ? '' : '沒有報告'
  }
  results.push({ id: 'toddler', name: '三歲模擬測試', ok: code === 0, code, key, sec: Math.round((Date.now() - t) / 1000) })
}

// ── 表 ────────────────────────────────────────────────────
const failed = results.filter((r) => !r.ok)
const L = ['| 項目 | 結果 | 關鍵數字 | 秒 |', '|---|:-:|---|--:|']
for (const r of results) L.push(`| ${r.name} | ${r.ok ? '通過' : '**失敗**'} | ${String(r.key ?? '').replace(/\|/g, '｜')} | ${r.sec} |`)
const total = Math.round((Date.now() - t0) / 1000)
L.push('', `${failed.length ? `**${failed.length} 項失敗**` : '全部通過'}。檢查 ${checkSec} 秒（平行跑；一項一項跑要 ${results.filter((r) => r.id !== 'toddler').reduce((a, r) => a + r.sec, 0)} 秒）${toddlerArgs ? `、加三歲測試共 ${total} 秒` : ''}。完整輸出在 test-results/verify/。`)
const table = L.join('\n')
fs.writeFileSync(path.join(logDir, 'verify.md'), `# 驗收結果\n\n${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}\n\n${table}\n`)
console.log(`\n${table}\n`)
for (const r of failed.filter((r) => r.out)) console.log(`── ${r.name} 的最後幾行（完整：test-results/verify/${r.id}.log）\n${r.out.trim().split('\n').slice(-12).join('\n')}\n`)
// 暫存資料夾（成長模擬的結果）：不用留
try {
  for (const f of fs.readdirSync(tmp, { recursive: true }).reverse()) {
    const p = path.join(tmp, f)
    fs.statSync(p).isDirectory() ? fs.rmdirSync(p) : fs.unlinkSync(p)
  }
  fs.rmdirSync(tmp)
} catch {
  /* 留著也沒關係 */
}
process.exit(failed.length ? 1 : 0)
