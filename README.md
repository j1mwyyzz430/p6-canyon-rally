# p6-canyon-rally

《漢字拉力賽》把中文默書融入 3D 卡丁車競賽，供香港小學生及非華語學生在 iPad 和電腦使用。

**接手順序**　[守則](AGENTS.md) → [本輪](docs/CURRENT_TASK.md) → [進度](docs/PROGRESS.md) → [交付報告](docs/CODEX_TO_CHATGPT.md)。文件初版在 docs/td-001-handover，尚未合併。新對話須選有文件的分支或提供其連結。

## 本機試玩

在倉庫根目錄用 Python 3 執行以下命令，毋須 npm 或編譯。

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

在同機瀏覽器開啟 127.0.0.1 的 3000 埠，指定 /solo.html。選 P4 或 P6、地圖、圈數及車色，按 START。用 W 加速、A/D 轉向、S 煞車、Shift 配合轉向漂移，亦可用觸控。Ctrl+C 停止。需 WebGL 及連線至 cdn.jsdelivr.net。多人需安全來源及額外網絡服務。

|入口|用途|
|---|---|
|index.html、sprint.html|SKY RALLY 舊介面，首頁預設走這一系|
|cup.html|需教師完整連結|
|race.html、solo.html|SKY ODYSSEY，同一程式按路徑預選多人或單人|

## 版本及部署

詳見[版本紀錄](docs/DECISIONS.md)。實驗用 dev/rr-編號-短名，從獲確認的提交開分支，先本機測試。分支推送不保證自動部署。跨裝置須 HTTPS。優先隔離測試站，只發布需要的遊戲檔，勿公開整個工作目錄。沿用 GitHub Pages 時先在設定核實來源、目錄及權限，經批准才從最新 gh-pages 新增獨立檔名，保留原入口。核對實際回應、版本、路徑判斷及 QR 回到同版本。回退使用舊入口，需撤回發佈時反向提交該次變更。不要重置共用歷史。

## 文件索引

[玩法](docs/GAME_DESIGN.md) · [美術](docs/ART_DIRECTION.md) · [架構](docs/ARCHITECTURE.md) · [路線圖](docs/ROADMAP.md) · [問題](docs/BUGS.md) · [測試](docs/TESTING.md) · [更新](docs/CHANGELOG.md) · [資料](docs/REFERENCES.md) · [Astra 交件](docs/CHATGPT_TO_CODEX.md)
