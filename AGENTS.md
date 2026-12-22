# AGENTS.md：開發規則

產品介紹和安裝步驟在 [README.md](README.md)。這份只放開發規則；規則有變動就改這份，README 不重複寫。

## 範圍（2026-10-31 起）

- 以 3 歲適用的內容為主。依據放在 `guides/全球幼教指引-3到4歲.md` 和 `guides/幼兒設計準則.md`。
- 4 歲內容（家長 2026-11-14 決定，T-150）：每個能力熟練了才自動開，還沒熟練的照 3 歲的玩；各課的 `stage4.ts` 判斷，家長區每科可以暫停。只做設計稿 `docs/T-150-4歲階段設計.md` 列的能力，其他 4 歲內容要家長另外要求。
- 孩子端是「恐龍朋友圖鑑」（T-203，家長 2026-12-22 決定一次改完，沒有切回舊首頁的開關）：首頁就是全部朋友（貼紙），每天孵一位新朋友，認識它就是當天的英文和數字。
  - 首頁：`src/screens/friends/FriendHome.tsx`；資料在 `src/lib/friend-dex.ts`（kv `friend.today`、`friend.stamps`、`friend.asks`）。左邊是今天的蛋（或今天的朋友）、遊戲角、畫畫、月亮（晚安一天一次）、星星盒，右邊是朋友格子。
    - 點格子裡的朋友，第一下永遠是純玩（會動、念名字）；停一下，旁邊的小拼圖才進朋友卡。會冒在手指正下方的東西（小拼圖、剛孵出來的朋友）要停 0.8 秒才收點擊，連點不會被帶走。
  - 認識今天的朋友（`src/lessons/friend/FriendMeet.tsx`）：英文段 → 數字段 → 朋友卡蓋上字母和數字的印章。兩段就是原本的英文課、數學課（`friend` prop）：代表字只念朋友本身，描字、做出來、熟練判斷（`src/lib/concept.ts`）照舊。
  - 朋友卡（`FriendCard.tsx`）：可以一起玩的小遊戲（`src/lessons/friend/`），孩子一個人就能玩。中文課文是朋友卡上的書本，大人在的時候才點、由大人念；不點不影響別的。
  - 家長區「朋友圖鑑」：每位朋友帶來的字母、數字熟練了沒。
  - 三扇課門的首頁、每堂的晚安道別（`LessonBye`）、下課不定時挑貼紙、英文和數學的星星挑戰題（T-174、T-197）、「去拿你的恐龍來」真玩具段（T-194）都拿掉了；家長沒有要求就不要放回。
  - 新玩法一律孩子一個人能玩，不需要大人、不需要真的玩具。
- 課程的程式在 `src/lessons/`，介面約定見 [src/lessons/README.md](src/lessons/README.md)：英文字母（豆豆）、中文課文（莫莫）、數學（波波）。
  - 數學課以數字 1～5 為主，另有每天輪一個的小主題：比一比（多、少、一樣多）、位置（上下裡，熟練後前後）、大小長短高矮、形狀（圓、方、三角，只正放）。家長 2026-12-14 同意（T-173 第 9 題，T-174 A2），程式在 `src/lessons/math/topic-plan.ts`。旁邊、中間、左右、遠近、輕重、容量、順序是 4 歲以後，不做。
  - 故事門 2026-11-14 從首頁拿掉（T-147，老師說英文故事太難）。`src/screens/StoryBook.tsx` 和進度先留著，下一版才刪；家長沒有要求就不要放回首頁。
  - 畫畫：自由畫畫 `d-free`、著色本 `d-color`（家長 2026-11-11 明確要求），程式在 `src/games/draw/`。畫畫的門進去先選白紙還是著色本（`DrawPick.tsx`）。
  - 遊戲角（T-152）和畫畫：認識完今天的新朋友（英文、數字兩段）才開（`src/lib/play-gate.ts` 的 `FRIEND_GATE`，中文不算），家長區可以改成一直開著。
  - 遊戲角只有畫畫、迷宮、翻翻牌、積木（家長 2026-12-14 決定「少而精」，T-171）。首頁的「遊戲」窗（圖示是迷宮，以前叫邏輯遊戲）進去只有迷宮、翻翻牌、積木、挖恐龍化石四張（`src/games/logic/pick-grid.ts` 的 `CORNER_GAMES`）。恐龍賽跑棋家長 2026-12-15 拿掉（T-179，孩子不愛擲骰子）；賽跑棋、串珠珠、拼圖、野餐分一分等其他遊戲的程式和進度先留著，家長沒有要求就不要放回選單。
  - 遊戲角是純玩（T-184，家長 2026-12-15 同意，T-181 設計稿 G2）：迷宮、翻翻牌不出數字和字母，積木自由蓋蓋完不數（T-185）。數字、字母的玩法只在三堂課裡用（T-174）。
  - 選單卡片每天換一個樣子（迷宮的顏色、翻翻牌的牌背、露出哪一隻恐龍、上次自由蓋的積木），新放上來的遊戲第一次出現時豆豆說 *Something new!*（T-184 G3，`src/games/logic/day-look.ts`）。
  - 挖恐龍化石（家長 2026-12-15 同意，T-181 設計稿點子 B、T-186）：程式在 `src/games/fossil/`，放進 `CORNER_GAMES`。挖開沙子、骨頭自動拼成恐龍，不考試、沒有對錯、不數數、不出字母；作答紀錄 `phase` 記 `explore`，不接進 `src/lib/concept.ts` 的熟練判斷。不做化石收集冊。遊戲角同時最多 4 張（設計稿第四節）。
  - 迷宮最高到 4～5 歲難度（T-158，家長 2026-11-16 要求），第 10 級以上不再放大格子。
    - 遊戲角只出一般迷宮（T-184 G2，`CORNER_MAZE_MODE`）。數字小路、字母迷宮（T-171）的程式和輪流記錄留著，遊戲角不出。
    - 一進去先選小迷宮（第 4 級）或大迷宮（他自己按「難一點」到的那一級）；等級跟小迷宮差不多就直接出，不問（T-184 G4）。小迷宮走完不動等級。
  - 一般迷宮輪流出不同外形（T-180，家長 2026-12-15）：方形、愛心、魚、房子、恐龍、圓、車子、雲，程式在 `src/games/maze/shapes.ts`。格子不比同一級的方形小、路長和岔路照原本的等級；放不下的級在 `SHAPE_LEVELS` 跳過。數字小路、字母迷宮照舊是方形。
  - 翻翻牌：遊戲角只出圖的牌組，張數照原本的升降級（T-184 G2，`CORNER_MEMORY_DECK`）。A～H 大寫配小寫、數字配點點兩種牌組（T-171）的程式留著，遊戲角不出。
  - 朋友格子（以前的貼紙本，T-201，家長 2026-12-22：孩子只喜歡貼紙本，喜歡舊版的樣子）：程式在 `src/screens/StickerGrid.tsx`，放在首頁。
    - 新拿到的排前面亮一下，只亮這一次（平板本機 localStorage 的 `dodo.stickerBook.seen` 記看到哪一張）；點了會動、念名字，星星盒照 T-143。
    - 貼貼樂（T-187，貼紙貼在場景上）家長 2026-12-22 取消（孩子一點都不喜歡），畫面、入口、程式都拿掉；家長沒有要求就不要放回。平板 kv 舊的 `stickerPlay` 不遷移、不主動刪（重置學習進度時清掉）；家長區照舊顯示以前的 `sticker-play` 作答紀錄。
    - 星星盒集滿時敲恐龍蛋（T-184，T-181 設計稿 5-3 S2，`src/ui/StickerPicker.tsx`）：敲三下蛋，裡面 3 張（至少 2 張恐龍、車子、動物）。
- 已經停做的功能不要恢復：地圖、冒險、魔法屋、程式車庫、爸爸回合、成長系統、第 3 階段遊戲，以及中文課文和數學的中文語音。家長沒有明確要求，就不要提議做回來。
- 語音：
  - 全部用英文（edge-tts，`en-US-AnaNeural`）。
  - 中文只出現在英文單字三明治（Apple → 蘋果 → Apple）。
  - 中文課文和數學都不念中文。中文課文是親子共讀，由大人念。
  - 不要提議用合成語音或平板內建 TTS 念中文。
- 設計和驗收以 TCL NXTPAPER 11 Plus 橫向（約 1200×786）為準。手機直式只要求不跑版。
- UI 以 `guides/幼兒設計準則.md` 為準（優先於全域 UI/UX 規則），瀏覽器檢查由三歲測試截圖代替。

## 個人資料

- 孩子的稱呼（T-176，家長 2026-12-15 決定）：家長在家長區填，只存在平板本機（localStorage，`src/lib/child-name.ts`），不上傳 Firestore、不進打包。
  - 台詞和語音一律叫孩子 buddy，不念名字（語音是預先產生的，念不出本機輸入的名字）。不要再把名字放回 `lines*.ts` 或 `VITE_*` 變數。
  - `vite.config.ts` 的 `envPrefix` 只讓 `VITE_FIREBASE_*` 進打包；要加新的公開設定，前綴也要跟著改，而且不能放個資。
  - `.env.local` 可以留著舊的 `VITE_CHILD_NAME_*` 和 `STORY_PRIVATE_WORDS`，只給故事檢查（`scripts/story/rules.ts`）擋私人字詞用。
  - `npm run verify` 的「名字不進公開網站」（`scripts/check-private.ts`）會帶假名字打包、比對全部台詞，擋住名字再跑進打包或語音。
- Firebase 設定放在 `.env.local`，不進 git。範本是 `.env.example`。
- `docs/`、`public/audio/`、`dist/`、`test-results/` 都在 `.gitignore` 裡。
  - 報告和截圖寫到主 repo 的 `docs/`。
  - worktree 裡的 `docs/` 不會被 commit，worktree 刪掉時會跟著消失。
- `guides/`（幼兒設計準則、全球幼教指引）會進 git，不能寫孩子的個資；報告和截圖照舊放 `docs/`。
- 程式碼、commit 訊息、測試資料都不能出現孩子的真名、學校、生日。

## 分工

- **PM 工作階段**：派工、合併、部署。開發工作階段不合併到 main，也不部署。
- **開發工作階段**：
  - 在自己的分支或 worktree 改，只改分到的檔案，commit 但不 push。
  - 只跑 `npm run verify`。三歲測試家長 2026-11-16 決定不跑（省時間、加快上線），家長要求時才跑。
  - 不用 `preview_start`、`AskUserQuestion`。有疑問寫在回報裡。
- **AI 小男生盲測**：家長 2026-11-14 決定停用，為了省 Token、加快上線。工具還留在 `tests/ai-toddler/`，家長沒有明確要求就不跑，也不提議恢復。

## 指令

| 用途 | 指令 |
|---|---|
| 改了台詞（`src/content/lines.ts`）之後產生語音 | `npm run audio`（只產有變動的） |
| 合併前的檢查（型別、單元、排版、故事、音檔） | `npm run verify` |
| 三歲測試，只跑受影響的 | `npm run test:toddler -- --changed` |
| 三歲測試，完整版 | `npm run test:toddler` |
| 打包 | `npm run build` |
| 部署到 GitHub Pages | `node scripts/deploy.mjs` |

**PM 的上線流程**：同一批合併完，依序跑 `npm run audio` → `npm run verify` → `npm run build` → `node scripts/deploy.mjs`。不跑三歲測試（家長 2026-11-16 決定），上線後也不做 AI 小男生盲測。

## 測試規則

- 三歲測試（`tests/toddler/`）2026-11-16 起只在家長要求時跑，下面是跑的時候的規則。
- 三歲測試要涵蓋三歲孩子的操作：亂點、連點、多指、搶在示範時操作、隨時返回、發呆、拖到一半放手。每個畫面都要 1 步就能回到上一層。
- 只出現一次的問題，先用同一個 seed 重跑（`--seed N`，預設會自動重跑 2 次），確認是穩定重現還是偶發。
- 執行測試：
  - 不用 `nice`，worker 數交給 `test:toddler` 自動決定，例如 `npm run test:toddler -- --changed main`。只有大量生成語音時才要降低優先權、限制執行緒數。
  - 三歲測試用排隊鎖（`%TEMP%\dodo-toddler`），不要加 `--no-lock`。
  - 停測試只停自己啟動時記下的 PID（`taskkill /PID <pid> /T /F`），不要用指令字串比對。

## 已知地雷

- worktree 沒有 `node_modules`、`public/audio`、`.env.local`。要從主 repo 複製或用 junction 連過去。用 junction 的話，刪 worktree 前要先拆掉連結，見 [tests/ai-toddler/README.md](tests/ai-toddler/README.md)。
- 這個中文路徑下，`dist/` 已經存在時，`npm run build` 可能沒有任何訊息就中斷（Node 的 `fs.rmSync` 崩潰）。打包前先用 bash 跑 `rm -rf dist`。`npm run test:toddler` 已經會自己清。
