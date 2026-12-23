# 學校的三堂課（src/lessons/）

2026-12-22 起首頁是恐龍朋友圖鑑（T-203）：英文、數學變成「認識今天的新朋友」的兩段（`friend/FriendMeet.tsx`），中文課文從朋友卡的書本進去。
2026-12-23 起首頁另外有中文、英文、數字三個入口（T-210）：隨時能點，每次內容都不同，跟今天的朋友分開算（`free/`）。
這個資料夾是三堂課和朋友小遊戲（`friend/`）的家。

| 課 | 資料夾 | 守門的恐龍 | 要教的（家長定的順序） |
|---|---|---|---|
| 英文字母 | `english/` | 豆豆 `dodo` | 認字母 → 描大寫、小寫 → 2 個代表字 → 寫寫看 → 泡泡或餵豆豆（字母題＋聽字找圖 Where's the apple?）→ 泡泡派對。同一天上完再進來是字母遊戲時間：字母牆＋放進籃子或翻翻卡（`Play.tsx`、`abc.ts`） |
| 中文課文 | `chinese/` | 莫莫 `momo` | 親子共讀（2026-11-03 起 App 不出聲，大人念）：短課文一行一行念，重點字詞標紅，聊一聊，選圖（哪個是包子），最後找一樣的字 |
| 數學數字 | `math/` | 波波 `bobo` | 玩著數數開場（青蛙跳、手指從食指開始、找找看，三種輪流，`warmup.ts`）→ 數數 → 拿給波波 → 小遊戲 2 題（比多少、找數字）→ 描數字 2 次 |

中文課最後一題「找一樣的字」（T-117，2026-11-09 家長要的）：上面一個大字，下面兩、三個字，點長得一模一樣的那個。比的是字的樣子，不用會念（幼教指引 CG-1 找一樣的、ZH-5 對文字的覺察；ZH-6 不考認字，所以不問「哪個是豬？」）。
- 答案是當篇紅字詞裡的一個字（小豬 → 豬），干擾字只用當篇課文裡的字（不教不考）；2 選 1 起，熟練了才 3 選 1、才放有點像的字。
- 程式：畫面 `chinese/Glyph.tsx`，出題和升降級 `chinese/match.ts`，字形資料 `chinese/glyphs.generated.json`（課文多了新字要重跑 `node scripts/build-zh-glyphs.mjs`）。
- 作答紀錄是 `zh-glyph`／`zhglyph:<字>`，跟選圖的 `zhtext:` 分開，不算進下一步準備度 NEXT-3。設計：主 repo `docs/T-117-認字配對設計.md`。

## 熟練才開的 4 歲內容（T-150）

- 每科一個 `src/lessons/<科>/stage4.ts`（純函式）：export `gates(attempts, kv, today): Gate[]`、`STAGE4_KEY`（門存的 kv，`lesson.<科>.stage4`）、`PAUSE_KEY`（暫停旗標 `stage4.paused.<科>`，存 true 就照 3 歲的上、門也不開）。`Gate` 的形狀見 `src/screens/parent/stage4-registry.ts`。
- 家長區讀 `stage4-registry.ts` 的註冊表；新的一科有了 `stage4.ts`，就把那裡的 `const EN／MATH = null` 換成 import。
- 中文已上線（加長版課文、找一樣的字 4 選 1，`chinese/stage4.ts`）；英文、數學的 4 歲內容進行中。

## 不自己換頁、不自己結束（T-118，2026-11-09 家長決定）

家長回報「課程會自己突然結束，孩子覺得怎麼不見了」「會自己跳下一個頁面」。規則：
- **一堂課裡每做完一段、一輪描字、一題**：畫面停在做完的樣子，右下角出現「下一步」的大箭頭（`src/ui/NextStep.tsx`），孩子點了才往下；不點就一直等（2.5 秒、之後每 8 秒手示範點它，點別的地方箭頭也跳一下）。
  用法：`if (!(await nextStep()) || !live.current) return`，然後才換下一段／下一題。進度在等之前就記好（離開再回來從下一段接著上）。
  最後一題答完不用等：直接慶祝、到下課。手帶著做完的（描字 45 秒、英文點錯兩次）一樣停住等大箭頭。
  陪玩小字在等大箭頭的時候換成 `NEXT_HINT`（`useNextPending()`）。
- **上完一段**：`LessonScreen` 停一下就回朋友卡（路由有 `via`）或首頁；認識新朋友的時候由 `FriendMeet` 接下一段。每堂的晚安道別、下課挑貼紙 2026-12-22 拿掉，晚安一天一次（首頁的月亮）。
- **每天的時間到了不在課中間打斷**：`LessonScreen`、`FriendMeet` 整段擋著睡覺畫面，回到首頁才出現。
- 中文課念課文、聊一聊本來就是大人按。

## 介面（定好了，不改）

每一課的資料夾有一個 `index.tsx`，export 一個元件（名字已經登記在 `index.ts`）：

```tsx
import type { LessonProps } from '../types'

export function EnglishLesson({ onDone }: LessonProps) {
  // 整個畫面都是這一課的：自己畫背景、返回鍵、題目
  return <div className="screen">…</div>
}
```

- **`onDone()`**：上完一堂就叫一次，叫第二次不會再算一堂。課自己的稱讚、再見照常說，不要提到貼紙。
- **`friend`**（可選，`types.ts` 的 `FriendMode`）：認識新朋友時才有。英文的代表字只念 `word`（朋友本身），字母用 `letter`（孵蛋時定的）；今天已經上完的那一科直接 `onDone`，不進字母遊戲時間。其他都跟平常一樣。
- **`free`**（可選，`types.ts` 的 `FreeMode`，T-210）：每次進來都換的一堂（首頁的三個入口、中文的「一起讀」）。上什麼、玩哪一種都由 `free/store.ts` 挑好傳進來；有 `free` 的時候不讀寫每天的進度（`lesson.english`、`lesson:math`、中文排課），作答照常記。
- **返回**：畫面左上角放返回鍵，點一下回首頁（照路由回上一層，不用自己處理）：
  ```tsx
  import { BackButton } from '../../ui/Back'
  import { HomeIcon } from '../../games/Shell'
  <div style={{ position: 'absolute', left: 26, top: 18, zIndex: 5 }}>
    <BackButton label="回首頁"><HomeIcon /></BackButton>
  </div>
  ```
  用 `games/Shell` 包起來的話，Shell 已經有返回鍵（在 lesson 路由上自動寫「回首頁」），`onExit` 給 `leaveLesson`（`./LessonScreen.tsx`）。
  一課裡有好幾段、返回要先回上一段的話，用 `useBack`（`src/lib/nav.ts`）：回傳 `false` 交給外層回首頁。
- **路由**：`{ name: 'lesson', subject: 'english' | 'chinese' | 'math' }`（`src/lib/nav.ts`）；畫面的 id（三歲測試看的 `live`）是 `lesson-english` 這樣。

不要改的檔（三課共用，改了會互相打架）：`index.ts`、`types.ts`、`LessonScreen.tsx`。
需要改共用的地方，回報給 PM。

## 可以重用的零件

| 要做的 | 零件 | 路徑 | 怎麼用 |
|---|---|---|---|
| 字母、代表字、圖 | `LETTERS`（A apple 🍎…）、`LETTER_GROUPS`、`letterEntry('B')`；自然發音用 `PHONICS`、`soundUnit` | `src/content/letters.ts` | 純資料，直接 import |
| 描字（字母、數字） | 筆順 `GLYPHS`、零件 `PARTS`；描的跑道 `PathTracker`、畫布 `Ink` | `src/games/draw/glyphs.ts`、`src/games/draw/track.ts`、`src/games/draw/Ink.tsx` | 英文課的 `Trace.tsx`、數學課的 `Write.tsx` 是現成的例子 |
| 選擇題、數數 | 舊的站點遊戲（ChoiceGame、CountGame…）T-75 已經拿掉，各課自己組（中文課的 `Quiz.tsx`、數學課的 `kit.tsx` 的 `Quiz`、`Count.tsx`） | `src/lessons/<科>/` | 互動做法照抄現有的課 |
| 教學卡（恐龍拿出來念、孩子點一下再聽一次） | `TeachCard`，內容是 `TeachSpec` | `src/games/Teach.tsx`、型別在 `src/content/games.ts` | `<TeachCard spec={…} onDone={(ms) => …} />` |
| 說話、音效 | `say(...keys)`（依序念、會被新的 say 打斷）、`stopSpeech()`、`sfx.pop()` 等 | `src/lib/audio.ts` | 台詞要先登記：`def(key, 'dodo', 'text')`（`src/content/lines.ts` 或自己檔案再 import 進 `lines.ts`），再 `npm run audio` 產生音檔（只產有變動的） |
| 中文的詞 | 中文三明治（中文 → 停一下 → 英文）`ZH_WORDS`、`bridgeKey` | `src/content/zh-words.ts`、`src/content/lines-zh.ts` | 中文語音是另一套（BreezyVoice，`scripts/gen_zh_words.py`）；`scripts/check-zh.ts` 檢查缺漏。中文課文 2026-11-03 起是親子共讀，App 不念課文和題目（`scripts/test-zh-course.ts` 會檢查） |
| 字幕 | 跟著語音自動出現（App 最上層的 `Subtitle`），重點字上色 `tintTarget`、`tintWord` | `src/ui/Subtitle.tsx`、`src/content/subtitles.ts` | 不用自己放；say 了就有 |
| 恐龍 | `<Dino who="dodo" mood="happy" size="100%" onTap={…} />`（說話時嘴巴會動） | `src/art/Dino.tsx` | |
| 圖 | `<Emoji name="red-apple" />`（Fluent Emoji，名字在 `src/art/emoji.generated.ts`） | `src/art/Emoji.tsx` | 沒有的圖：`npm run emoji` |
| 作答紀錄（家長區看得到） | `logAttempt({...})`、教學卡 `logTeach({...})` | `src/lib/record.ts` | 每一題都要記；`station` 用 `english`／`mandarin`／`math`，`game` 用自己的 id |
| 轉場、動態 | 整頁轉場 `Scenes`、換題 `Swap`、教學卡 ↔ 題目 `CardStage`；節奏在 `ui/motion.ts` | `src/ui/Scenes.tsx`、`src/ui/motion.ts` | 一課裡有好幾段就用 `Scenes`（每段一個 id） |

## 其他規矩

- 舊的地圖、冒險、魔法屋、站點遊戲 T-75 已經從程式拿掉（要找回來從 git 歷史救）；貼紙本 2026-11-11 恢復（`src/screens/StickerBook.tsx`），2026-12-22 起點進去就是全部貼紙的格子（T-201；貼貼樂 T-187 同一天取消）。`src/lib/features.ts` 只剩睡覺畫面一個開關。
- 孩子的名字、幼兒園、生日不能寫進 repo（台詞裡用 `lines.ts` 的 `N`）。
- 三歲測試：`npm run test:toddler -- --changed`。只改自己的資料夾時，會跑 `home.spec.ts` 的「三大門」（進出每一課、連點、返回）；
  自己的課要加測試，寫一個新的 spec（例如 `tests/toddler/lesson-english.spec.ts`），加進 `playwright.config.ts` 的 `testMatch`。
