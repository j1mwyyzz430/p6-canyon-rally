# RR1A v0.2 · 三維道路試車場

只服務 rr-1a-lab。Three.js r160 和 OrbitControls 已存於本地，見 [MIT 授權](../../rr-1a-lab/vendor/LICENSE)。原始模組需要支援 JSON import attributes 的瀏覽器。iPad 請用單頁版本。

```sh
python3 -m http.server 3172 --bind 127.0.0.1 --directory rr-1a-lab
```

打開 http://127.0.0.1:3172/ 。按住油門或 W 起步，A / D 或左右箭頭轉向，Shift 漂移，S 煞車。觸控可同時按油門和方向。飛橋先直行，看到分流提示後向左或向右轉約一秒。P 暫停，R 重來，H 隱藏介面。右上檢視面板可自由環視、俯視、從兩側看道路及讀截面。中心線、切線、法線、鏡頭和接地面可獨立切換。紅色為邊界，綠色為正向落區參考，斜落另按車身投影檢查。飛失會吊回安全錨。跳到中段定位只計練習。改設定或切換右線方案會重新起步。

## 工程界線

- [assumptions.json](../../rr-1a-lab/assumptions.json) 以 C 級參數描述灰盒。metadata 依欄位組別定義單位、來源、試調範圍及驗法。D 級真值在 unknownD 留空。未直接使用小地圖像素，亦無原片或參考圖。W 為 3.08 遊戲單位。顯示車速是遊戲換算。
- road.js 用三維曲線導數長度做 Simpson 積分，查表換算 t 和 s。按弦差、寬度及轉角加密截面，用平行搬運及橫坡計算標架。圖為 S09 → AIR → S10 → L 或 R → OUT。物理邊 S10 含接坡及分流前的共用斜坡，畫面分段按地標另標。AIR 只量進度。兩支路保留各自弧長，兩門之間用比例比較進度。
- sim.js 保留 UI-01 本地油門、轉向、煞車、漂移和加速疊加。地面沿道路座標積分，轉向慣性會造成橫移。空中用彈道和轉向，contact.js 在相鄰位置間掃掠四個輪球，過濾反面、門序、錯向及超界。接觸後處理餘下步長。高速凸坡可按法向負荷離地。碰撞輪組沿用起跳姿態，車身另作平滑顯示。尚未模擬完整剛體、橋底撞擊或懸掛。物件和車輛重疊只屬本地測試。題庫、連線、道具和原版入口保持獨立。
- world.js 的道路和接地共用截面頂點和三角形。app.js 控制輸入、鏡頭、檢視及本機記錄。sheet.js 從道路資料畫圖。

## 重現測試

另開終端，在倉庫根目錄使用 Node 24、Python 3、Playwright、Chromium 及 FFmpeg。CHROME 可指定瀏覽器位置。瀏覽器腳本預設使用 3172，可加 --url 指定其他以 / 結尾的入口。所有產物放到庫外。

```sh
out=../rr1a-check
node --test tests/rr1a/physics.test.mjs
node tests/rr1a/acceptance.mjs "$out/tests"
python3 tests/rr1a/render_rates.py --out "$out/tests"
python3 tests/rr1a/views.py --out "$out/inspection"
for flags in '' '--four --touch' '--trial 1' '--right' '--right --four --touch' '--right --trial 1 --touch'
do
  python3 tests/rr1a/capture.py --out "$out/shots" $flags
done
python3 tests/rr1a/capture.py --out "$out/video" --film
python3 tests/rr1a/capture.py --out "$out/video" --film --right --four --touch
python3 tests/rr1a/ui.py --out "$out/live"
python3 tests/rr1a/realtime.py --out "$out/live"
python3 tests/rr1a/bundle.py --output "$out/RR1A.html"
```

acceptance.mjs 記錄四倍密度弧長、接縫、速度窗、飛失、路層探針、門序及固定 120 Hz 物理。普通巡航 69。安全測例左右各用偏移 3 至 12，直向起跳，分別測 0.7、1、1.5、2 倍及兩層加速。這兩條飛行線落在分流前的共用接坡。正常駕駛另測左右分支。render_rates.py 用小型 WebGL 畫面按 30、60、120 Hz 模擬繪製節奏，檢查真實繪製次數及事件一致性。capture.py 經鍵盤或多指觸控輸入，?capture 只接管時鐘。截圖略過中間繪製，影片逐幀渲染，固定 30 fps。views.py 測試救援後再起跳及替換右線。打包使用 esbuild 0.25.12。

ui.py 和 realtime.py 需單獨運行，以實際瀏覽器時鐘測觸控及全程右線。iPad 9 請用 Safari 橫向冷啟，保持同一頁和預設設定，完整跑同一路線三次。每次用重新起步。第三次結束後在面板選「下載本機測試紀錄」。只在記憶體保留最近三次，重新載入會清空。檔案含導覽至首次動畫回呼的時間、逐幀間隔、P50/P95/P99、最慢幀、慢幀比例及門序。另記裝置、系統版本、低耗電模式與視覺問題。桌面、模擬節奏或影片不能代替 iPad 驗收。

[協作紀錄](https://github.com/j1mwyyzz430/p6-canyon-rally/blob/docs/td-001-handover/docs/CURRENT_TASK.md) · [研究起點](../../research/RR00/PROGRESS.md)
