# RR1A · S09–S11 可駕駛三維灰盒

製作人已批准 Phase 1A，唯一工程仍在進行。全段約 37.483 秒。原 25 秒片段留待日後精製。保留原有速度疊加、駕駛與教學流程，不改正式入口或其他地圖。未經製作人及 Astra 驗收不可進入下一階段。

- 讀取本分支的 AGENTS.md、PROGRESS、DECISIONS、CHATGPT_TO_CODEX 及 [CODEX_TO_CHATGPT](CODEX_TO_CHATGPT.md)。核對遠端後在 [dev/rr-1a-validation](https://github.com/j1mwyyzz430/p6-canyon-rally/tree/dev/rr-1a-validation) 延續。實作 289c7e4，回退到上一版 d1521c0，研究起點 5ef20c2。[重測方法](https://github.com/j1mwyyzz430/p6-canyon-rally/blob/289c7e4/tests/rr1a/README.md)。
- 已有 C 級合成道路及可駕駛預覽。assumptions.json 記錄假設及 D 級空值。不能用小地圖像素直接建路，禁止為對齊片長限速、吸附、傳送或鎖定駕駛路徑。
- 下一步取得製作人指定的私人精簡包 RR01A.zip。在庫外安全解壓，先核對並執行 python3 Phase1A/verify.py，再依製作人次序讀 START、REVIEW、ACCEPTANCE 及 RR 下七份來源，觀看 drive、replay，覆核分段、空間與地標後修訂假設。毋須等待舊分卷或完整長片。此輪未能取得精簡包，不能標記素材或驗收通過。
- 按收到的驗收文件逐項檢查。仍須私人原片對照、實機可用網址及 iPad 效能、操控與畫面實測。錄影、截圖、私人詳細報告及任何來源素材均留在公開庫以外。
