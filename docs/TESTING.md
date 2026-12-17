# 測試與放行

按 [README](../README.md) 啟動。雲端測試使用 Python Playwright、/usr/bin/chromium、--enable-unsafe-swiftshader，僅測試程序的 HOME 設為 /workspace/scratch/rally-chromium（環境安裝腳本建立受信任憑證庫）。未關閉 TLS 驗證。

## TD-001 實測 · b0eafdb

1. Chromium 156，864×648，觀察 pageerror。依次開 index、cup、sprint、race、solo，均 HTTP 200、THREE 及 canvas 可用，未捕獲頁面例外。cup 缺完整連結時顯示提示。另測 index 單人進入速度介面。
2. race 空白按 START 顯示 6 DIGITS，按教師鍵出現密碼框。未輸入憑證。
3. solo 選 P6、Orbit、Paint 2、單圈，按 START 按住 W。確認 grade=6、course=2、col=1、六車、十題、里程增加，實拍見 226 km/h 及三個答案。Web Audio 逐一解碼 clips 共 22 段成功，未作聽感驗收。
4. 起步後以 requestAnimationFrame 連取 21 時點，20 間隔合計 2666.6 ms，回呼約 7.5 Hz，最近秩 P95 166.7 ms。末次 Three.js renderer.info.render 為 186 次繪製、122996 個三角形。單次 SwiftShader 短樣本，非硬件 GPU 或整圈基準。

## 每輪回歸清單

- 固定提交、入口、畫質、年級、圈數、賽道、操作及裝置。保存同機位實拍及主控台錯誤，記錄已測與跳過原因。
- P4/P6 分別跑完整圈，核對聽音、重播、三線判題、錯題、代答、完賽及再開。檢查漂移放開、煞車、道具、掉落復原。
- 電腦鍵盤及 iPad Safari 觸控、旋轉、背景恢復與音訊解鎖。第九代及 Pro 各跑三場，記錄平均幀率、P95 幀時間、超過 100 ms 次數及降畫質時點。舊月蝕目標為穩定 30 FPS，新旗艦門檻待定。
- 使用獲准的測試房及匿名裝置，核對教師開房、QR、直鏈、等待熱身切換、同題同步、斷線重連、排名及結算。先兩人，再 6、7、30 人。勿在正式課室或公共服務擅自壓測。

本輪未執行上述完整回歸、多人、真機及全程試玩。新階段須列出各項結果再交製作人。

## RR1A · 獨立試車場
依[測試說明](https://github.com/j1mwyyzz430/p6-canyon-rally/blob/289c7e4/tests/rr1a/README.md)執行。物理步長 1/120 秒。capture.py 以鍵盤和固定時鐘錄影。realtime.py 另以瀏覽器真實幀間距測完整右線。views.py 檢查救援和自由鏡位。觸控模擬不能替代第九代 iPad 和 Pro。測試檔及畫面在交付包內，原片對照仍待精簡包。

## RR1A · v0.2 重測
依 [d562fc4 測試說明](https://github.com/j1mwyyzz430/p6-canyon-rally/blob/d562fc4c055119d64c87e98e83fdef869af73747/tests/rr1a/README.md) 在庫外輸出資料。以 W 正規化接縫距離。全部路段弧長與四倍密度比較，檢查兩套右線、三個寬度、四種速度及雙加速、蓄意飛失、跨層探針、逆向及重過門。兩線各三次含鍵盤與觸控。錄影固定 30 fps。另以真實瀏覽器時鐘及 iPad 9 分列。iPad 同頁完成三趟後，在面板下載 JSON，保留裝置與系統版本。私人對照勿放進 Git。
