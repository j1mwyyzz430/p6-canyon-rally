# 技術地圖 · main b0eafdb

五份獨立 HTML 內嵌 CSS、腳本與資源。無套件清單、CI、現成測試或可見後端。Three.js r160 經 jsDelivr 載入。index/sprint 另載 PeerJS 1.5.5 並有外部 /relay 路徑。勿混用房間協議。

## race.html 與 solo.html

兩檔逐位元相同。location.pathname 與 room 決定首頁模式，改檔名會改變入口。修改時先指定目標版本，避免兩份無意分岔。

|路徑|查找符號及風險|
|---|---|
|入口、設定|home、settings、selectMap、build。localStorage 保存部分偏好，畫質及視窗會改變繪圖尺寸。|
|場景|kart、ribbon、specialRoad、spinPoint、rollAt。models/forge.py 用 Blender 背景模式輸出 chassis.json，未見自動回填流程，勿直接覆寫資產。|
|比賽|practice → begin → frame → update → drive。requestAnimationFrame 節流，dt 上限 75ms，低幀需檢查物理與時鐘差。control、endSlide、loot、use 管操控與道具。|
|中文|terms、vocab6、quiz6、rounds、deck、signs、readWord、miss。Web Audio 解碼內嵌片段。題序、圈次及過門判斷相依。|
|連線|hostPanel、connectRace、channel、pulse、receiveRace、followPeer。內嵌 QR，Web Crypto AES-GCM，MQTT 經 wss://public.cloud.shiftr.io。依賴第三方可用性。前端教師檢查及房碼不能作為學生資料的安全邊界。|

## 旗艦技術評估

main 的 L=10500，中心橫移依里程計算，答題門、車、鏡頭及地圖均依賴里程。ui01 已有 routeY、surface、windowRoad 等擴展。現有翻滾效果不足以證明可支援任意三維交疊。

建議待批准後先比較沿用舊公式與取樣三維中心線。前者改動少，適合簡單起伏。後者須額外計算局部前、右、上方向及弧長，但可令車身、鏡頭、路面、答題門共用基準。用一段上下交叉、傾斜及接縫測反轉、穿層、里程、判線及幀時間。保留沿路距離和橫向偏移作同步候選。未定案，未實作。

## RR1A · 獨立試驗 289c7e4
[試車場](https://github.com/j1mwyyzz430/p6-canyon-rally/tree/289c7e4/rr-1a-lab)採用三維樣條與弧長、自適應截面及平行搬運。road.js 定義路層和進度，sim.js 管理方向、飛行、接地和救援。world.js 的路網與接觸三角形共用截面。app.js 及 sheet.js 管攝影機、觸控、俯側視與截面。assumptions.json 隔離臨時參數。單人試驗尚未連到教學或多人入口。

## RR1A · 獨立實驗 d562fc4
rr-1a-lab 只由試車頁載入。road.js 用三維弧長表及平行搬運截面生成道路和接地網格。S09 → AIR → S10 → L 或 R → OUT。分段標題與物理邊界分開，AIR 只提供飛行進度。sim.js 的固定步進、contact.js 的輪球掃掠及路層過濾與 world.js 的視覺姿態分離。app.js 及 sheet.js 負責觸控、鏡頭、檢視和本地輸出。未連入原遊戲。
