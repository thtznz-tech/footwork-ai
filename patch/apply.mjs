// 從作者最後一次發布的打包檔（BASE）套用修正，重新產生網站檔案。
// 用法：node patch/apply.mjs　（可重複執行，每次都從 BASE 重做）
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const BASE = '685ff49'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const original = path => execFileSync('git', ['show', BASE + ':' + path], { encoding: 'utf8', maxBuffer: 1e8 })
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 8)
const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')

// ---- 追蹤程式 ----
let js = original('assets/pose.worker-MCNVIIo3.js')
// 單人模式會放大再追，可接受畫面中較小的球員
edit('if(!(r<.035||', 'if(!(r<(As?.02:.035)||')
edit('let ks=new Ms,Ra=0;', 'let ks=new Ms,Ra=0;' + read('patch/worker-search.js'))
edit('const{landmarks:a}=ws.detectForVideo(e,n);let c=qn.select(a,n,i,o);',
  'let a,c;if(As){Yn??(Yn=await bs("IMAGE"));({poses:a,result:c}=await fwTrack(ws,Yn,qn,e,n,ln>0))}'
  + 'else a=ws.detectForVideo(e,n).landmarks,c=qn.select(a,n,i,o);')
const worker = js, workerName = 'pose.worker-' + hash(worker) + '.js'

js = original('assets/index-CjDG4-0x.js')
function edit(before, after) {
  const count = js.split(before).length - 1
  if (count !== 1) throw Error('應剛好出現一次，實際 ' + count + ' 次：' + before.slice(0, 90))
  js = js.replace(before, () => after)
}

// 移除沒有任何畫面使用的 ECharts（主檔的 71%）
const from = js.indexOf('var gg=function(r,e){return gg=Object.setPrototypeOf'), to = js.indexOf('const wn=["左前場"')
if (from < 0 || to < from) throw Error('找不到 ECharts 範圍')
js = js.slice(0, from) + js.slice(to)

edit('pose.worker-MCNVIIo3.js', workerName)

// ---- 錄影與影片 ----
edit('async function dD(r){await Hy(', 'async function dD(r){await FX.clearParts(r);await Hy(')
edit('it.ondataavailable=mt=>{mt.data.size&&jt.chunks.push(mt.data)}',
  'const fwParts=FX.partWriter({sid:r,participant:e,source:t,startUs:an,type:it.mimeType||Ke},jt);it.ondataavailable=mt=>{mt.data.size&&(jt.chunks.push(mt.data),fwParts.add(mt.data))}')
edit('try{await HB(Xn)}', 'try{await HB(Xn),await fwParts.clear()}')
edit('return vD(r).then(S=>{', 'return vD(r).then(S=>S??FX.recoverClip(r,HB)).then(S=>{')
edit('UB=3e4', 'UB=12e4')
edit('模型啟動逾時，請檢查 /vision/ 檔案。', '模型啟動逾時，請確認網路後重新開啟相機')
edit('try{gt=new FB({name:M?"solo":"multi"})',
  'FX.fetchVision(fwMb=>{ke===g.current&&H("下載視覺模型 "+fwMb+" / 約 17 MB")}).catch(Ae=>console.warn("模型預載失敗，改由背景直接載入",Ae)).then(()=>{if(ke!==g.current)return;H("載入本機視覺模型…");try{gt=new FB({name:M?"solo":"multi"})')
edit('catch(Ae){Ci(Qi(Ae))}const ks=', 'catch(Ae){Ci(Qi(Ae))}});const ks=')
edit('E.jsx("button",{disabled:!b||!g||h||Q,onClick:()=>bt(et),children:"用暫停畫面校正時間"})',
  `E.jsx("button",{disabled:!b||!g||h||Q,onClick:()=>bt(async()=>{const[fwId,fwField]=b.split("/"),fwI=n.findIndex(z=>String(z.id)===fwId),fwNext=n[fwI+1],fwV=c.current,fwMs=FX.suggestTime(r.frames,fwField,(n[fwI].cue-se)/1e3,fwNext?(fwNext.cue-se)/1e3:_,fwV.videoWidth/fwV.videoHeight);qe(fwMs),Z("點位估計在 "+(fwMs/1e3).toFixed(3)+" 秒，已跳到該畫面。這只是建議，請核對並微調後再按校正。")}),children:"依骨架點位找建議畫面"}),E.jsx("button",{disabled:!b||!g||h||Q,onClick:()=>bt(et),children:"用暫停畫面校正時間"})`)

// ---- 文字 ----
edit('手機相機需要受信任的 HTTPS 網址。請在電腦開啟 http://localhost:8000 或依手機設定手冊啟動 8443。感測記錄仍可使用。',
  '無法使用相機。請用 HTTPS 網址開啟，並確認瀏覽器支援相機。計時功能仍可使用。')
edit('代號用於區分個人紀錄，目標只調整報告重點。免登入，請使用代號並限可信任的區網。',
  '代號用於區分個人紀錄，請避免填真名。目標會在報告中標出重點項目。資料只存在這個瀏覽器。')

// ---- 報告 ----
edit('recovery:jl(v,f(a)?a:null)}})}', 'recovery:jl(v,f(a)?a:null)}}).filter(z=>!r.tasks[z.index-1].void).map(z=>FX.fromKnown(z,r.tasks[z.index-1],r.mode))}')
edit('function Sz({session:r,history:e}){', 'function Sz({session:r,history:e,profile:fwP}){')
edit('E.jsx("span",{children:r.participant}),E.jsxs("small",{children:[new Date(r.created)',
  'E.jsx("span",{children:r.participant+(fwP.hand==="未指定"?"":" · 慣用"+fwP.hand)}),E.jsxs("small",{children:[new Date(r.created)')
edit('E.jsx("th",{children:"差值"})]', 'E.jsx("th",{children:"差值"}),E.jsx("th",{children:"快慢差"})]')
edit('return E.jsxs("tr",{children:[E.jsx("th",{scope:"row",children:m}),', 'return E.jsxs("tr",{children:[E.jsx("th",{scope:"row",children:FX.isFocus(fwP.goal,p)?m+"（重點）":m}),')
edit('E.jsx("td",{children:_z(S.median,_.median)})]', 'E.jsx("td",{children:_z(S.median,_.median)}),E.jsx("td",{children:Vl(FX.spread(o,p))})]')
edit('f?E.jsxs("p",{children:["上場為同一選手',
  'E.jsxs("small",{children:["「重點」是依目標「",fwP.goal,"」挑出的項目。快慢差為本場最慢減最快，越小越穩定，至少兩趟才會顯示。"]}),f?E.jsxs("p",{children:["上場為同一選手')
edit('E.jsx(Sz,{session:J,history:I})', 'E.jsx(Sz,{session:J,history:I,profile:k})')

// ---- 紀錄保護 ----
edit('o>0&&i.tasks[o-1].returned===null||a.edits!==void 0', 'o>0&&i.tasks[o-1].returned===null&&i.auto!==!0||a.void!==void 0&&typeof a.void!="boolean"||a.said!==void 0&&!(Number.isSafeInteger(a.said)&&a.said>0)||a.edits!==void 0')
edit('function wD(){const r=localStorage.getItem(yD);return r?jy(JSON.parse(r)):_D()}', 'function wD(){return FX.loadJournal(jy,_D)}')
edit('Az),t.click()}', 'Az),t.click(),FX.markBackup()}')
edit('try{n(wD()),a(!0)}',
  'try{const fwHad=FX.damagedKeys().length,fwOk=wD();fwT.current=fwOk,n(fwOk),a(!0),FX.damagedKeys().length>fwHad&&c("部分紀錄已損壞，已另外保留原始內容，其餘紀錄可正常使用。可到「歷史紀錄」下載損壞的部分。")}')
edit('function X(J){const ae=Tz(J);n(ae)}', 'function X(J){const ae=Tz(J);fwT.current=ae,n(ae)}')
edit('function Q(J){X({...t,sessions:t.sessions.map(', 'function Q(J){X({...fwT.current,sessions:fwT.current.sessions.map(')
edit('window.confirm("刪除此場計時、影片與標註？刪除後無法復原。")&&(await dD(J.id),X({...t,sessions:t.sessions.filter(se=>se.id!==J.id)}),r("/history"))',
  'window.confirm("刪除此場計時、影片與標註？刪除後無法復原。")&&(X({...t,sessions:t.sessions.filter(se=>se.id!==J.id)}),r("/history"),await dD(J.id))')
edit('children:"下載紀錄 JSON"}),', 'children:"下載紀錄 JSON"}),FX.damagedKeys().length>0&&E.jsx("button",{onClick:FX.downloadRaw,children:"下載損壞紀錄的原始資料"}),')
edit(':ce():null]})', ':ce():o?E.jsx("button",{onClick:FX.downloadRaw,children:"下載原始資料"}):null]})')

// ---- 計時 ----
edit('[b,P]=ee.useState(""),k=t.profiles.find(',
  '[b,P]=ee.useState(""),fwT=ee.useRef(t),[fwTap]=ee.useState(FX.tapGate),[fwAuto,fwSetAuto]=ee.useState(4),[fwRun,fwSetRun]=ee.useState(!1),[fwSeen,fwSetSeen]=ee.useState(!1),[fwOver,fwSetOver]=ee.useState(null),fwDone=ee.useRef(null),fwLost=ee.useRef(0),fwWas=ee.useRef(!1),k=t.profiles.find(')
edit('},[!!H]);',
  '},[!!H]),ee.useEffect(()=>{if(H)return FX.keepAwake()},[!!H]),ee.useEffect(()=>{if(fwWas.current&&!_&&fwRun){fwSetRun(!1);c("錄影停了，已暫停出題。請結束訓練，再開新的一組。");if(g&&window.speechSynthesis){const z=new SpeechSynthesisUtterance("錄影停了");z.lang="zh-TW",window.speechSynthesis.speak(z)}}fwWas.current=_},[_]),fwLost.current=_&&!fwSeen?fwLost.current||performance.now():0,ee.useEffect(()=>{if(!H||!fwRun||!fwAuto)return;const fwId=H.id,fwSay=fwText=>{if(g&&window.speechSynthesis){const z=new SpeechSynthesisUtterance(fwText);z.lang="zh-TW",window.speechSynthesis.speak(z)}};return FX.runSet(fwAuto*1e3,()=>re(()=>K({id:fwId},!0)),()=>{fwSetRun(!1),fwDone.current=fwId,fwSetOver(fwId),fwSay("這組結束")},()=>fwLost.current&&performance.now()-fwLost.current>3e3,()=>fwSay("沒拍到你"))},[H==null?void 0:H.id,fwRun,fwAuto]);')
edit('function Z(){const J=us()', 'function Z(){FX.keepStorage();const J=us()')
edit('function K(J){const ae=us(),se=[...J.tasks],Me=se.at(-1),_e=!Me||Me.returned!==null;',
  'function K(J,fwForce=!1){const ae=us();if(fwForce)fwTap.block(ae);else if(!fwTap.accept(ae))return;J=fwT.current.sessions.find(z=>z.id===J.id);const se=[...J.tasks],Me=se.at(-1),_e=fwForce||!Me||Me.returned!==null;')
edit('const xe=wn[J.mode==="隨機六點"?Math.floor(Math.random()*wn.length):se.length%wn.length];', 'const xe=J.mode==="隨機六點"?FX.nextRandom(wn,se):wn[se.length%wn.length];')
edit('if(Q({...J,tasks:se,updated:ae}),_e', 'if(Q({...J,tasks:se,updated:ae,...fwForce?{auto:!0}:{}}),_e')
edit('xe.onerror=pt=>c("語音無法播放，請看場區指示。"+pt.error),window.speechSynthesis.speak(xe)}',
  'xe.onerror=pt=>{["canceled","interrupted"].includes(pt.error)||c("語音無法播放，請看場區指示。"+pt.error)},xe.onstart=()=>{try{const z=FX.moveCue(fwT.current.sessions.find(y=>y.id===J.id),se.length,us());z&&Q(z)}catch(pt){c("無法記錄語音時間 · "+vg(pt))}},xe.onend=()=>{try{const z=FX.endCue(fwT.current.sessions.find(y=>y.id===J.id),se.length,us());z&&Q(z)}catch(pt){c("無法記錄語音時間 · "+vg(pt))}},(window.speechSynthesis.speaking||window.speechSynthesis.pending)&&window.speechSynthesis.cancel(),window.speechSynthesis.speak(xe)}')
edit('function F(J){const ae=', 'function F(J){J=fwT.current.sessions.find(z=>z.id===J.id),fwSetRun(!1);const ae=')
edit('ae.tasks.filter(se=>se.returned!==null).length', 'FX.tripCount(ae)')
edit('E.jsx(mz,{sid:J.id',
  `J.tasks.length>0&&E.jsx("section",{children:E.jsxs("details",{children:[E.jsxs("summary",{children:["逐趟檢查 · 共 ",J.tasks.length," 趟，作廢 ",J.tasks.filter(z=>z.void).length," 趟"]}),E.jsx("p",{children:"誤按的趟次可以作廢，沒有影片也能操作。作廢只是不列入報告，原始時間會保留，隨時可以恢復。"}),J.tasks.map(z=>E.jsxs("div",{className:"item",children:[E.jsxs("span",{children:[z.id," · ",z.target,z.void?"（已作廢）":"",E.jsx("small",{children:[["啟動","cue","onset"],["到位","onset","arrival"],["回位","arrival","returned"]].map(([y,q,w])=>y+" "+(z[q]===null||z[w]===null?"—":((z[w]-z[q])/1e6).toFixed(2)+" 秒")).join("　")})]}),E.jsx("button",{disabled:D,"aria-label":(z.void?"恢復":"作廢")+"第 "+z.id+" 趟",onClick:()=>re(()=>Q({...J,tasks:J.tasks.map(y=>y.id===z.id?{...y,void:!y.void}:y)})),children:z.void?"恢復":"作廢"})]},z.id))]})}),E.jsx(mz,{sid:J.id`)

// ---- 單人步法分析 ----
edit('const fC=.075,zy=.55,', 'const FwSolo=FX.soloUI(ee,E,()=>new FB({name:"solo"})),FwSensor=FX.sensorUI(ee,E),fC=.075,zy=.55,')
edit('[re,W]=ee.useState(!1)', '[re,W]=ee.useState(!1),[fwFull,fwSetFull]=ee.useState(!0)')
// 遮罩 0% 就是完整畫面，沿用原本的固定遮罩流程
edit('p.current=re?Z:null', 'p.current=re?Z:fwFull?0:null')
edit('I!=="preview"||!re&&!J', 'I!=="preview"||!re&&!fwFull&&!J')
edit('new MediaRecorder(et,Ke?{mimeType:Ke,videoBitsPerSecond:pC}:{videoBitsPerSecond:pC})', 'new MediaRecorder(et,{...Ke?{mimeType:Ke}:{},videoBitsPerSecond:p.current===0?4e6:pC})')
edit('FX.partWriter({', 'FX.partWriter({full:fwKeep,')
edit('const fwParts=', 'const fwKeep=p.current===0,fwParts=')
edit('{sid:r,participant:e,source:t,startUs:an,blob:Ir', '{full:fwKeep,sid:r,participant:e,source:t,startUs:an,blob:Ir')
edit('E.jsxs("label",{children:[E.jsx("input",{type:"checkbox",disabled:se,checked:re',
  'E.jsxs("label",{children:[E.jsx("input",{type:"checkbox",disabled:se||re,checked:fwFull&&!re,onChange:ke=>fwSetFull(ke.target.checked)})," 保留全身畫面 · 錄完可詳細分析步法。旁人也會入鏡，影片只存在這台裝置"]}),E.jsxs("label",{children:[E.jsx("input",{type:"checkbox",disabled:se,checked:re')
edit('E.jsxs("div",{className:"vr-grid",children:[', 'f&&E.jsx(FwSolo.Panel,{takeAuto:f.takeAuto,mode:f.mode,clip:r,url:e,tasks:n,startUs:se,durationMs:_,usual:f.usual,onSave:f.solo}),f&&E.jsx(FwSensor.Panel,{mode:f.mode,tasks:n,startUs:se,durationMs:_,currentMs:C,onSave:f.sensor}),E.jsxs("div",{className:"vr-grid",children:[')
edit('correct:async(...se)=>Q(xz(J,...se))', 'correct:async(...se)=>Q(xz(J,...se)),takeAuto:()=>{const z=fwDone.current===J.id;return fwDone.current=null,z},mode:J.mode,usual:FX.usualPace(I,J),solo:async z=>Q({...fwT.current.sessions.find(y=>y.id===J.id),solo:z}),sensor:async z=>Q({...fwT.current.sessions.find(y=>y.id===J.id),sensor:z})')
edit('||i.stopped!==i.updated))throw', '||i.stopped!==i.updated)||!FX.validSolo(i.solo)||!FX.validSensor(i.sensor))throw')
// 作廢趟次後舊結論不再成立，清掉重算
edit('Q({...J,tasks:J.tasks.map(y=>y.id===z.id?{...y,void:!y.void}:y)})', 'Q({...J,solo:void 0,tasks:J.tasks.map(y=>y.id===z.id?{...y,void:!y.void}:y)})')
edit('J.tasks.length>0&&E.jsx("section"', 'J.solo&&E.jsx(FwSolo.Result,{result:J.solo}),J.sensor&&E.jsx(FwSensor.Result,{sensor:J.sensor,tasks:J.tasks}),J.tasks.length>0&&E.jsx("section"')

// ---- 版面 ----
function swap(from, to, text) {
  const start = js.indexOf(from), end = js.indexOf(to, start)
  if (start < 0 || end < 0 || js.indexOf(from, start + 1) >= 0) throw Error('找不到要換掉的段落：' + from)
  js = js.slice(0, start) + text + js.slice(end)
}
swap('function xm({selected:r', 'const cD=[', 'const xm=FX.courtUI(E,wn);')
swap('function ce(){', 'function we(J){', read('patch/pages.js').replace(/^\/\/.*\n/gm, ''))
swap('function tA(){', '/*! ****', 'function tA(){return E.jsx("a",{className:"brand",href:"#/",children:"Footwork AI"})}function rA({nav:r}){return E.jsx("nav",{"aria-label":"主選單",children:r.map(([e,t])=>E.jsx(qL,{end:!0,to:e,children:t},e))})}')
swap('const eA=[', 'function tA(){', '')
// 沒開始訓練時「即時訓練」等於首頁，「訓練報告」等於歷史紀錄，所以只留兩個去處；舊網址仍可開啟
edit('[["/","訓練總覽"],["/live","即時訓練"],["/report","訓練報告"],["/history","歷史紀錄"]]', '[["/","訓練"],["/history","紀錄"]]')
edit('E.jsx(tA,{}),E.jsxs("div",{className:"connection",children:[E.jsx("span",{children:"本機儲存"}),', 'E.jsx(tA,{}),!H&&E.jsx(rA,{nav:Dz}),E.jsxs("div",{className:"connection",children:[')
edit('E.jsx(rA,{nav:H?[[e.pathname,"訓練進行中"]]:Dz}),', '')
edit('E.jsx("i",{children:e.participant.slice(0,1)}),E.jsx("b",{children:e.participant}),E.jsx("span",{children:"⌄"})', 'E.jsx("b",{children:e.participant}),E.jsx("svg",{width:12,height:8,viewBox:"0 0 12 8","aria-hidden":"true",children:E.jsx("path",{d:"M1 1l5 5 5-5",fill:"none",stroke:"currentColor",strokeWidth:2})})')
edit('v]=ee.useState(Dm[0])', 'v]=ee.useState(Dm[1])')
edit('E.jsxs("span",{className:"pill",children:[((e-r)/1e6).toFixed(1)," 秒"]})', 'E.jsxs("span",{className:"clock",children:[((e-r)/1e6).toFixed(1)," 秒"]})')
edit('V==="history"?E.jsxs(E.Fragment,{children:[G()', 'V==="history"?E.jsxs(E.Fragment,{children:[E.jsx("h1",{children:"紀錄"}),G()')
edit('J?"最近訓練":"歷史紀錄"', 'J?"最近訓練":"所有場次"')
edit('E.jsx("p",{children:"橫拍時請確認', 'E.jsxs("details",{children:[E.jsx("summary",{children:"拍攝說明與隱私"}),E.jsx("p",{children:"橫拍時請確認')
edit('影片僅此裝置、瀏覽器與網址可讀。"}),', '影片僅此裝置、瀏覽器與網址可讀。"})]}),')
edit('children:"下半身錄影"', 'children:"錄影"')
edit('children:"下半身影片複核"', 'children:"影片"')
edit('若有錄影，請先在下方複核時間，分析完成後會鎖定本場計時。', '有錄影的話，先往下看影片和分析。確認沒問題後完成複核，計時就會鎖定。')
edit('children:"分析本次訓練"', 'children:"完成複核，看報告"')
edit('左腿青綠實線，右腿橘色虛線。', '左腿綠色實線，右腿橘色虛線。')
// 最需要改善的一件事放最前面，數字在後
edit('J.solo&&E.jsx(FwSolo.Result,{result:J.solo}),', '')
edit('children:ae?"訓練報告":"訓練複核"}),', 'children:ae?"訓練報告":"訓練複核"}),J.solo&&E.jsx(FwSolo.Result,{result:J.solo,weak:J.mode==="自由記錄"?void 0:FX.weakSpot(I,J,wn)}),')
edit('children:"人工計時摘要"', 'children:"計時"')
edit('["已完成 ",J.tasks.filter(se=>se.returned!==null).length," 趟。', '["共 ",FX.tripCount(J)," 趟。')
edit('反應從指令算到啟動，', '反應從聽出方向算到啟動，')
// 紀錄清單直接看得到每場的重點，方便和自己比
edit('" 趟"]}),E.jsx("small",{children:new Date(ae.created)', '" 趟"]}),ae.solo&&ae.solo.problem&&E.jsx("small",{children:"重點："+FX.FLAG_NAMES[ae.solo.problem]}),E.jsx("small",{children:new Date(ae.created)')
edit('半場請橫放，確認四角與雙腳入鏡。', '請橫放、離地 1.2 公尺以上，整個半場和雙腳都要入鏡。')
// 單人練習時手機面向自己，螢幕和鏡頭要在同一面
edit('function nz({', 'function nz({facing:fwFacing,onSeen:fwOnSeen,over:fwOver,')
// 出題時看不到預覽，所以把「有沒有拍到腳」告訴外面；斷兩秒以上才算沒拍到
edit('[J,ae]=ee.useState(!1),se=[', '[J,ae]=ee.useState(!1),fwWatch=ee.useEffect(()=>{if(J){fwOnSeen(!0);return}const ke=setTimeout(()=>fwOnSeen(!1),2e3);return()=>clearTimeout(ke)},[J]),fwEnd=ee.useEffect(()=>{fwOver&&xe()},[fwOver]),se=[')
edit('ee.useState("environment")', 'ee.useState(fwFacing)')
// 自動出題的場次可以直接接下一組
edit('children:"完成複核，看報告"})', 'children:"完成複核，看報告"}),J.auto&&E.jsx("div",{className:"row",children:E.jsx("button",{disabled:D,onClick:()=>re(Z),children:"再練一組"})})')
// 單人練習沒有人工計時，不要顯示一整張空表
edit('t.length?E.jsxs(E.Fragment,{children:[E.jsx(xm,{selected:a', 't.length&&r.auto&&t.every(p=>p.reaction===null)?E.jsxs("p",{children:["這場由系統自動出題，沒有人工計時。",r.solo?"步法結果在最上面。":"往下到「影片」按「分析步法」，就能看到結果。"]}):t.length?E.jsxs(E.Fragment,{children:[E.jsx(xm,{selected:a')
const css = read('patch/theme.css')

// ---- 輸出 ----
// 可讀檔合成一個模組，去掉彼此之間的 import
const extras = ['extras', 'solo', 'solo-ui', 'sensor', 'court'].map(name => read('patch/' + name + '.js').replace(/^import .*\n/gm, '')).join('\n'), extrasName = 'field-extras-' + hash(extras) + '.js'
js = 'import*as FX from"./' + extrasName + '";' + js
const mainName = 'index-' + hash(js) + '.js'
for (const file of readdirSync('assets')) if (/^(index|field-extras|pose\.worker)-.*\.(js|css)$/.test(file)) rmSync('assets/' + file)
writeFileSync('assets/' + extrasName, extras)
writeFileSync('assets/' + mainName, js)
writeFileSync('assets/' + workerName, worker)
const cssName = 'index-' + hash(css) + '.css'
writeFileSync('assets/' + cssName, css)

const html = original('index.html').replace('index-CjDG4-0x.js', mainName).replace('index-COBHi4gr.css', cssName).replace('width=device-width,initial-scale=1', '$&,viewport-fit=cover').replace('#0c1921', '#ffffff').replace(/<link rel="icon"[^>]*>/, '<link rel="icon" href="./icon-192.png">').replace('<title>',
  '<meta name="description" content="羽球六點步法計時、下肢錄影與複核，資料只存在你的瀏覽器。"><link rel="manifest" href="./manifest.webmanifest"><link rel="apple-touch-icon" href="./icon-192.png"><title>')
writeFileSync('index.html', html)

const files = ['./', './manifest.webmanifest', './icon-192.png', ...readdirSync('assets').map(file => './assets/' + file)]
writeFileSync('sw.js', read('patch/sw.js').replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', hash(html + files)))
console.log('完成', mainName, (js.length / 1e3).toFixed(0) + ' KB')
