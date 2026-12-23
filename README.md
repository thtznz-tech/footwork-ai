# Footwork AI 球場隨身版

羽球六點步法計時、下肢錄影與複核。計時、影片與骨架點位只存在使用者的瀏覽器。

這個 repo 存放的是**打包後的網站**，不含原始專案。`patch/` 是對打包檔的修正，請盡快搬回原始碼；直接重新發布原始專案會蓋掉這些修正。

| 檔案 | 內容 |
| --- | --- |
| `patch/extras.js` | 新增邏輯：防連點、復原、壞紀錄隔離、錄影暫存、模型下載、時間建議 |
| `patch/worker-search.js` | 單人追蹤：整張畫面找不到球員時放大搜尋 |
| `patch/sensor.js` | 匯入 ESP32 腳步紀錄、和影片對時、每趟步數 |
| `patch/sw.js` | 離線快取 |
| `patch/solo.js`、`patch/solo-ui.js` | 單人六點練習分析與複核頁介面；`patch/solo-sim.mjs` 是驗證用的虛擬球員 |
| `patch/theme.css`、`patch/court.js`、`patch/pages.js` | 外觀、照實際尺寸畫的球場、首頁與訓練中畫面 |
| `esp32/` | 腳上感測器與接收器的 ESP32 程式，說明在 `esp32/README.md` |
| `patch/apply.mjs` | 把以上內容套用到 `685ff49` 的打包檔並重新產生網站 |

```
node patch/apply.mjs         # 重新產生 assets/、index.html、sw.js
node --test patch/test.mjs   # 測試
python -m http.server 8766   # 本機預覽
```

## 合併前先在手機上試

這個分支可以用 https://raw.githack.com/thtznz-tech/footwork-ai/fix/field-reliability/index.html 打開（按 Open the page）。需要有網路，沒有離線功能。網域和其他人的專案共用，只拿來測試，紀錄請記得下載。

## 單人練習怎麼架手機

- 橫放在球網另一側 2 到 5 公尺，離地 1.2 公尺以上，螢幕和前鏡頭面向自己。模擬中放在 0.6 公尺高時，正確率由 97% 掉到 59%。
- 手機不要靜音。反應時間從聽得出方向時起算，不從開始發聲起算。
- 啟動和回位的快慢跟自己最近五場比，第一場只當基準。模擬中這樣不會冤枉天生較慢的人，但回位慢會漏掉一部分。

## 資料相容

- 單人自動出題的場次允許中間趟次尚未標記。舊版網站會拒絕讀取含有這種場次的紀錄（資料不會被刪除），因此使用後不要退回舊版。
- 指令時間改由語音實際開始播放時起算，反應時間會比舊紀錄短，新舊場次的反應時間不宜直接比較。

## 追蹤測試

以公開資料集 [Badminton Player Movements](https://doi.org/10.17632/3sp4xntp34.2)（CC BY 4.0）的 16 支影片、786 格測試，單人模式取得完整下肢點位的比例由 42% 提升到 85%。準確度以 MediaPipe heavy 模型為參考，不是人工標註。
