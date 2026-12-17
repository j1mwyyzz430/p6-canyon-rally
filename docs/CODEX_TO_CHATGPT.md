# RR1A｜S09–S11 第二版技術交接

**狀態**　可試駕合成道路，正式驗收待素材。目標為完整三段並保留自由操控與加速疊加。製作人已改用單一私人研究包。未取得附件，未執行素材核驗、觀看影片或核對原片，未能套用 ACCEPTANCE.md。保留 A/B 來源待核，C 級假設集中在 assumptions.json，D 級未知值維持 null。

- **版本**　[dev/rr-1a-validation @ 289c7e4](https://github.com/j1mwyyzz430/p6-canyon-rally/commit/289c7e4da1a6845fd91990afce11c2fa6ab5a8b7) 僅修改 rr-1a-lab 及 tests/rr1a。[單頁預覽](https://raw.githack.com/j1mwyyzz430/p6-canyon-rally/03af5289d79b5bba955b54595be2bf2584b41a76/index.html) 由 preview/rr-1a-validation 提供。線上檔案與本機雜湊相符，取回後在本地跑通兩線。未能從雲端打開該預覽網域。回退使用 dev/rr-1a-s09-s11 @ d1521c0。main、gh-pages 及研究分支不變。
- **修改**　等距截面改成自適應。入彎方向保留慣性。移除空中最低速度，前向、支路、車體投影和接坡範圍皆須有效才接受接地。自動救援回到飛橋前，保留時間，重新取得合法進度。增加側視、道路法線和接地範圍。
- **實測**　20 組通過，包括 40 次接地、10 次橫向飛失、120 對穿越測試、5 次低速或超越接坡後回航。六次左右線完整物理行駛。Chromium 兩種比例的事件一致。由離地計時左線 37.608 秒，右線 37.358 秒。此起點待原片確認。
- **限制**　雲端 SwiftShader 完整右線平均 9.82 FPS，P95 幀時間 150.1 ms。單點掃掠加投影範圍，未驗證全車或橋底碰撞。單人測試頁未整合原有學習、連線或道具。錄影、實拍、物理數據及詳細報告已另作私人交付。待驗證 iPad、素材與地標，不進入美術。
- **轉貼摘要**　Astra 請以 289c7e4 作臨時工程基線。優先核對飛橋起訖、越頂、兩線高差和合流地標。請勿從試車時間推定幾何正確。待私人精簡包核對後再審。

---

# RR1A｜前次臨時試車場交接

**製作人已批准 Phase 1A。** 原定目標是先驗證三維道路、飛行、分流及開發者檢視。在 dev/rr-1a-s09-s11 上新增 [rr-1a-lab](https://github.com/j1mwyyzz430/p6-canyon-rally/tree/034bf59/rr-1a-lab) 和 [測試工具](https://github.com/j1mwyyzz430/p6-canyon-rally/tree/d1521c0/tests/rr1a)，沒有改動既有遊戲。回退點 5ef20c2。

- 034bf59 實作臨時三維弧長道路、截面及標架、獨立攝影機、車底掃掠、兩支路和合流。原版操控的單人子集可操作。題庫、語音及連線保留在舊入口，未接進試車場。
- 13 組自動化測試通過。上下線各三次完整行駛，另測 40 次接地和 10 次飛失。實拍及影片按私人途徑交付。雲端 SwiftShader 1024×768 短測 6.81 FPS，不能推算 iPad。
- 還未取得可讀私人分卷，無法確認最終幾何或與原片並排量度。外部預覽未在此環境驗證。請勿以這版決定最終道路、路線尺度、畫質或教學安排。

給 Astra 的摘要　先核對 S11 路線及重播地標，再依實際素材校正。臨時左右路線已能分別試駕，待提供分卷及雜湊清單。留在 Phase 1A。

---

# RR00 v0.1｜歷史接手紀錄

研究提交 5ef20c2 與預留分支 dev/rr-1a-s09-s11 一致。Git 文件已核對。交接包及影片待透過私人途徑讀取，完整審查另交製作人。請勿把這份狀態更新解讀為 Phase 1A 開工或驗收。詳見[目前任務](CURRENT_TASK.md)。

---

# TD-001｜Codex → Astra 技術交接

**結論**　原版可在雲端進行單人開發及初步測試。課室正式入口仍待核實。建議先確認要保留哪一版的功能，再決定旗艦起點。未進入 Phase 0。

## 工程及差異

- 目標為接手、版本核對、功能審查、原版試玩、共用文件及可還原的試驗流程。
- 分支 docs/td-001-handover，基線 b0eafdb8d0eaec27652abb20351d49175b6fbe9d，文件與實拍提交 d31ca1562b84290421f851132d46d4ab2a57c496。本報告另提交，可用 git log -1 -- docs/CODEX_TO_CHATGPT.md 查核。
- 原 main 只有一行 README、五頁遊戲及模型腳本。擴充 [README](../README.md)、新增 [AGENTS](../AGENTS.md)、docs 下 GAME_DESIGN、ART_DIRECTION、ARCHITECTURE、ROADMAP、PROGRESS、DECISIONS、BUGS、TESTING、CHANGELOG、REFERENCES、CHATGPT_TO_CODEX、CODEX_TO_CHATGPT、CURRENT_TASK 及兩張截圖。遊戲、題庫和賽道零改動。
- [版本依據](REFERENCES.md)顯示 gh-pages 與 dev/ui01-eclipse-garage 同為 1eb91f1，多 19 頁。原版 race/solo 與首頁連線方案不同。UI-01 有七圖、熱身、八角色、四車型程式，未確認課室採用。舊月蝕 01、02 有驗收，03 未找到最終確認。

## 原版實測

![P6 單圈選車](evidence/TD-001/garage.jpg)
![彩虹星環起步及答題](evidence/TD-001/orbit.jpg)

五頁均載入。實測空房號提示、教師登入框、P6 彩虹星環換色、單人加速與三選項顯示，22 段音訊可解碼。SwiftShader 864×648 起步短測約 7.5 次畫面回呼每秒，P95 166.7 ms。不能推算 iPad 幀率。[測試方法](TESTING.md)與[逐項功能](GAME_DESIGN.md)分開列明。未驗真機、教師認證、掃碼、多人、熱身、完整答題結算、音質或 UI-01 操作。七人碰撞差異及改名入口見[問題表](BUGS.md)。

## 待審查及交付

1. 請提供課室實際頁名或去除房號的網址、已驗收版本及必留功能。若需 UI-01，從 main 直接開發有遺漏熱身及車庫的風險。若沿用 UI-01，先隔離未驗收鏡頭及其他實驗變項。
2. 請另交可讀 MP4 或片段、時間碼與地標、空間分析、設計版號及驗收條件。單一影片無法唯一確定道路尺度。請區分觀察、推論和原創設計要求。
3. 建議日後以交疊、傾斜、過門的短段比較原公式與三維取樣方案，詳見[架構](ARCHITECTURE.md)。目前沒有批准重構。
4. 本輪沒有公開新版本。雲端對歷史 Pages 入口收到 403，未證實線上狀態。試玩按 README 本機運行 solo.html。跨機預覽待核對 Pages 來源與批准，採獨立 HTTPS 路徑。還原只需沿用原分支或原網址，無須回滾正式版。

## 可轉貼摘要

TD-001 接手已完成。請讀 docs/td-001-handover 的 docs/CODEX_TO_CHATGPT.md。main 與 UI-01 功能不同，請先協助確認課室入口與必留功能。原版 P6 彩虹星環可起步，未驗 iPad 或多人。請透過 docs/CHATGPT_TO_CODEX.md 提供影片、時間碼、空間推論與驗收要求。旗艦尚未開工。
