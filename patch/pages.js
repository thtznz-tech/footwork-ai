// 首頁與訓練中兩個畫面，由 apply.mjs 整段換進主程式，所以沿用打包後的變數名稱：
// t 紀錄、h/v 模式、g/p 語音、i 已載入、D 忙碌、_ 正在錄影、Z 開始、F 結束、K 出下一題或標記、Q 儲存場次、re 執行並顯示錯誤、
// c 顯示訊息、us 現在時間、xm 球場、kz 計時、G 場次清單、nz 相機、bz 標記按鈕文字、SC 下一個要標記的欄位
function ce() {
  const free = h === "自由記錄", waiting = FX.unsavedCount(t.sessions)
  return E.jsxs(E.Fragment, { children: [
    E.jsxs("div", { className: "layout", children: [
      E.jsx("section", { className: "target-panel", "aria-label": "六點位置圖", children: E.jsx(xm, {}) }),
      E.jsxs("section", { className: "setup", children: [
        E.jsxs("div", { className: "choices", children: [
          E.jsxs("label", { children: ["訓練模式", E.jsx("select", { value: h, onChange: J => v(J.target.value), children: Dm.map(J => E.jsx("option", { children: J }, J)) })] }),
          !free && E.jsxs("label", { children: ["出題方式", E.jsxs("select", { value: fwAuto, onChange: J => fwSetAuto(Number(J.target.value)), children: [
            [4, 6, 8, 10].map(J => E.jsxs("option", { value: J, children: ["每 ", J, " 秒自動"] }, J)), E.jsx("option", { value: 0, children: "同伴按鍵" })] })] }),
        ] }),
        !free && E.jsxs("label", { className: "field-voice", children: [E.jsx("input", { type: "checkbox", checked: g, onChange: J => p(J.target.checked) }), "語音播報方向"] }),
        E.jsx("button", { disabled: D || !i, className: "primary start", onClick: () => re(Z), children: "開始訓練" }),
        E.jsx("p", { children: free ? "開啟相機記錄自己的步法，結束後慢放複核。" : fwAuto ? "一個人就能練。手機橫放，架在球網另一側、離地 1.2 公尺以上，面向自己。一組 12 題，出完會自動停止並開始分析。" : "同伴按鍵記錄啟動、到位和回位，結束後可用影片校正。" }),
        E.jsxs("p", { children: ["現在是 ", E.jsx("b", { children: t.player }), " 在練。換人時請先按右上角切換，才不會拿別人的速度來比。"] }),
      ] }),
    ] }),
    waiting >= 5 && E.jsxs("p", { role: "status", children: ["有 ", waiting, " 場紀錄尚未備份。清除瀏覽器資料會一併刪除紀錄，Safari 也可能清掉一週沒開的網站資料，", E.jsx("a", { href: "#/history", children: "前往備份" }), "。"] }),
    G(!0),
    E.jsxs("details", { children: [
      E.jsx("summary", { children: "球場沒有網路？先下載離線檔案" }),
      E.jsx("p", { children: "約 9 至 17 MB，建議使用 Wi-Fi。下載後把網站加入手機主畫面，沒有網路也能開啟。" }),
      E.jsx("button", { disabled: D, onClick: () => re(async () => { await FX.fetchVision(J => c("下載中 " + J + " / 約 17 MB")), c("離線檔案已下載完成。") }), children: "下載離線檔案" }),
    ] }),
  ] })
}
function de(J) {
  const ae = J.tasks.at(-1), se = !ae || ae.returned !== null, free = J.mode === "自由記錄"
  const undo = () => { const z = fwT.current.sessions.find(y => y.id === J.id); fwTap.block(us()); window.speechSynthesis && window.speechSynthesis.cancel(); Q({ ...z, tasks: FX.undoLast(z.tasks), updated: us() }) }
  // iPhone 要先在按鈕裡播一次語音，之後定時播報才會有聲音
  const toggle = () => { if (!fwRun && g && window.speechSynthesis) { const z = new SpeechSynthesisUtterance("準備"); z.lang = "zh-TW"; window.speechSynthesis.speak(z) } fwSetRun(!fwRun) }
  return E.jsxs(E.Fragment, { children: [
    E.jsxs("section", { className: fwRun ? "live running" : "live", children: [
      E.jsx("h1", { className: se ? "cue idle" : "cue", "aria-live": "polite", children: free ? "自由記錄" : fwRun && !J.tasks.length ? _ && !fwSeen ? "沒拍到你，請移到畫面中" : "走到中心，10 秒後出題" : se ? ae ? "回到中心，準備下一趟" : "先錄影，再開始出題" : ae.target }),
      !free && E.jsx(xm, { selected: ae == null ? void 0 : ae.target }),
      E.jsxs("div", { children: [
        E.jsxs("div", { className: "court-foot", children: [E.jsx("span", { children: free ? J.participant : "第 " + J.tasks.length + " 趟" }), !free && !!fwAuto && fwRun && E.jsx("strong", { children: !_ ? "沒有錄影" : fwSeen ? "錄影中，有拍到腳" : "錄影中，沒拍到腳" }), E.jsx(kz, { started: J.started })] }),
        !free && (fwAuto ? E.jsx("button", { className: (_ || fwRun ? "primary " : "") + "field-action", "aria-pressed": fwRun, onClick: toggle, children: fwRun ? "暫停出題" : _ ? "開始出題（一組 12 題）" : "不錄影，直接出題" })
          : E.jsx("button", { className: "primary field-action", disabled: D, onClick: () => re(() => K(J)), children: se ? "出下一題" : bz[SC(ae)] })),
        E.jsxs("div", { className: "row", children: [
          !free && E.jsx("button", { disabled: D || !J.tasks.length, onClick: () => re(undo), children: "復原上一步" }),
          E.jsx("button", { disabled: _ || D, onClick: () => re(() => F(J)), children: "結束訓練" }),
          _ ? E.jsx("small", { children: "請先停止錄影" }) : !free && !!fwAuto && E.jsx("small", { children: "要分析步法，請先往下開始錄影。" }),
        ] }),
      ] }),
    ] }),
    E.jsx(nz, { over: fwOver === J.id, onSeen: fwSetSeen, facing: fwAuto && !free ? "user" : "environment", sid: J.id, participant: J.participant, source: _C, clockUs: us, // 開始錄影後，把畫面帶回上面的「開始出題」
      onBusy: busy => { w(busy); busy && fwAuto && !free && window.scrollTo(0, 0) }, onSaved: () => { M(Me => Me + 1); fwDone.current === J.id && re(() => F(J)) } }, J.id),
  ] })
}
