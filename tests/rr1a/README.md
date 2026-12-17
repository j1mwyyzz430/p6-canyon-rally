# RR1A · 臨時試車場

只用 rr-1a-lab 目錄提供靜態服務。所有遊戲依賴隨目錄提供。Three.js r160 來自 npm three@0.160.0，OrbitControls 只更改本地匯入路徑。授權見 [LICENSE](../../rr-1a-lab/vendor/LICENSE)。

在倉庫根目錄啟動，在本機 3171 埠開啟根頁面。毋須 npm 建置。

```sh
python3 -m http.server 3171 --bind 127.0.0.1 --directory rr-1a-lab
```

按住油門或 W 前進，A/D 和左右方向鍵控制橫移，Shift 漂移，S 煞車。橫向操控沿用 UI-01 的循路方式。分岔前靠左走高架，靠右走下層。P 暫停，R 重來，H 隱藏介面。觸控可同時按油門和方向。右上調校鍵可切換駕駛、自由環視、俯視、截面，另有快速定位、中心線、碰撞線、即時數據與 C 級設定。自由環視可旋轉、平移、縮放。暫停後開面板讀取本次駕駛的幀時間統計。套用參數會重新起步。

## 分層與限制

- road.js 將測試控制點轉為三維弧長查找表，平行搬運標架後加入可調扭轉。截面圖及檢視器使用橫向向量相對水平的實際角度。各段使用遊戲單位。幾何點、寬度、高度、重力、相機、兩支路和門位均為臨時假設。尚未從影片校正比例，沒有使用 HUD 點建模。
- sim.js 以 120 Hz 固定步進，維持本地油門、煞車、轉向、漂移和疊加增益。地面用支路索引及橫移約束，分支進度歸一到共用出口。起跳後逐步掃掠車底接觸點與合法接坡三角形。未模擬四輪懸掛、撞車、橋底碰頭或翻車。飛失可手動重來。只測單人，原有答題、房間和多人程式仍留在原入口。
- world.js 建立顯示網格，路面和接地使用同一組截面頂點。app.js 控制輸入、攝影機及檢視器，sheet.js 由當前資料繪圖。鏡頭阻尼與車身分開。

## 可重現測試

使用 Node 24、Python 3、Playwright、Chromium。錄影另需 FFmpeg。於另一終端在倉庫根目錄執行。產物存放在倉庫以外。CHROME 可指定瀏覽器位置。

```sh
node --test tests/rr1a/physics.test.mjs
python3 tests/rr1a/ui.py --out ../rr1a/inspection
python3 tests/rr1a/capture.py --out ../rr1a/shots
python3 tests/rr1a/capture.py --out ../rr1a/shots --four
python3 tests/rr1a/capture.py --out ../rr1a/shots --right
python3 tests/rr1a/capture.py --out ../rr1a/shots --right --four
python3 tests/rr1a/capture.py --out ../rr1a/film --film
```

ui.py 在正常頁面測雙指觸控、暫停、重來、檢視模式、設定與實時幀時間。capture.py 只在 ?capture 啟用手動時鐘，透過鍵盤按 W 並在第 24 秒短按方向，沒有改速度或傳送。截圖模式略過非擷取幀的繪圖，錄影模式逐幀渲染。錄影固定 24 fps，不代表裝置實時效能。測試門檻與數值針對此合成測例，調整幾何後要重新檢視。

選用離線版可用 esbuild 0.25.12 執行以下命令。

```sh
python3 tests/rr1a/bundle.py --output ../rr1a/RR1A.html
```

[協作紀錄](https://github.com/j1mwyyzz430/p6-canyon-rally/blob/docs/td-001-handover/docs/CURRENT_TASK.md) · [研究起點](../../research/RR00/PROGRESS.md)
