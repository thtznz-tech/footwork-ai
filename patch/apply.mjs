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
edit('recovery:jl(v,f(a)?a:null)}})}', 'recovery:jl(v,f(a)?a:null)}}).filter(z=>!r.tasks[z.index-1].void)}')
edit('function Sz({session:r,history:e}){', 'function Sz({session:r,history:e,profile:fwP}){')
edit('E.jsx("span",{children:r.participant}),E.jsxs("small",{children:[new Date(r.created)',
  'E.jsx("span",{children:r.participant+(fwP.hand==="未指定"?"":" · 慣用"+fwP.hand)}),E.jsxs("small",{children:[new Date(r.created)')
edit('E.jsx("th",{children:"差值"})]', 'E.jsx("th",{children:"差值"}),E.jsx("th",{children:"快慢差"})]')
edit('return E.jsxs("tr",{children:[E.jsx("th",{scope:"row",children:m}),', 'return E.jsxs("tr",{children:[E.jsx("th",{scope:"row",children:FX.isFocus(fwP.goal,p)?m+" ★":m}),')
edit('E.jsx("td",{children:_z(S.median,_.median)})]', 'E.jsx("td",{children:_z(S.median,_.median)}),E.jsx("td",{children:Vl(FX.spread(o,p))})]')
edit('f?E.jsxs("p",{children:["上場為同一選手',
  'E.jsxs("small",{children:["★ 是目標「",fwP.goal,"」的重點項目。快慢差為本場最慢減最快，越小越穩定，至少兩趟才會顯示。"]}),f?E.jsxs("p",{children:["上場為同一選手')
edit('E.jsx(Sz,{session:J,history:I})', 'E.jsx(Sz,{session:J,history:I,profile:k})')

// ---- 紀錄保護 ----
edit('o>0&&i.tasks[o-1].returned===null||a.edits!==void 0', 'o>0&&i.tasks[o-1].returned===null&&i.auto!==!0||a.void!==void 0&&typeof a.void!="boolean"||a.edits!==void 0')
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
  '[b,P]=ee.useState(""),fwT=ee.useRef(t),[fwTap]=ee.useState(FX.tapGate),[fwAuto,fwSetAuto]=ee.useState(0),[fwRun,fwSetRun]=ee.useState(!1),k=t.profiles.find(')
edit('},[!!H]);',
  '},[!!H]),ee.useEffect(()=>{if(H)return FX.keepAwake()},[!!H]),ee.useEffect(()=>{if(!H||!fwRun||!fwAuto)return;const fwId=H.id,fwTimer=setInterval(()=>re(()=>K({id:fwId},!0)),fwAuto*1e3);return()=>clearInterval(fwTimer)},[H==null?void 0:H.id,fwRun,fwAuto]);')
edit('function Z(){const J=us()', 'function Z(){FX.keepStorage();const J=us()')
edit('function K(J){const ae=us(),se=[...J.tasks],Me=se.at(-1),_e=!Me||Me.returned!==null;',
  'function K(J,fwForce=!1){const ae=us();if(fwForce)fwTap.block(ae);else if(!fwTap.accept(ae))return;J=fwT.current.sessions.find(z=>z.id===J.id);const se=[...J.tasks],Me=se.at(-1),_e=fwForce||!Me||Me.returned!==null;')
edit('const xe=wn[J.mode==="隨機六點"?Math.floor(Math.random()*wn.length):se.length%wn.length];', 'const xe=J.mode==="隨機六點"?FX.nextRandom(wn,se):wn[se.length%wn.length];')
edit('if(Q({...J,tasks:se,updated:ae}),_e', 'if(Q({...J,tasks:se,updated:ae,...fwForce?{auto:!0}:{}}),_e')
edit('xe.onerror=pt=>c("語音無法播放，請看場區指示。"+pt.error),window.speechSynthesis.speak(xe)}',
  'xe.onerror=pt=>{["canceled","interrupted"].includes(pt.error)||c("語音無法播放，請看場區指示。"+pt.error)},xe.onstart=()=>{try{const z=FX.moveCue(fwT.current.sessions.find(y=>y.id===J.id),se.length,us());z&&Q(z)}catch(pt){c("無法記錄語音時間 · "+vg(pt))}},(window.speechSynthesis.speaking||window.speechSynthesis.pending)&&window.speechSynthesis.cancel(),window.speechSynthesis.speak(xe)}')
edit('function F(J){const ae=', 'function F(J){J=fwT.current.sessions.find(z=>z.id===J.id),fwSetRun(!1);const ae=')
edit('bz[SC(ae)]})]}),',
  `bz[SC(ae)]}),E.jsxs("div",{className:"row",children:[E.jsx("button",{disabled:D||!J.tasks.length,onClick:()=>re(()=>{const z=fwT.current.sessions.find(y=>y.id===J.id);fwTap.block(us()),window.speechSynthesis&&window.speechSynthesis.cancel(),Q({...z,tasks:FX.undoLast(z.tasks),updated:us()})}),children:"復原上一步"}),fwAuto>0&&E.jsx("button",{"aria-pressed":fwRun,onClick:()=>{if(!fwRun&&g&&window.speechSynthesis){const z=new SpeechSynthesisUtterance("準備");z.lang="zh-TW",window.speechSynthesis.speak(z)}fwSetRun(!fwRun)},children:fwRun?"暫停自動出題":"開始自動出題（每 "+fwAuto+" 秒）"})]})]}),`)
edit('h!=="自由記錄"&&E.jsxs("label",{className:"field-voice"',
  'h!=="自由記錄"&&E.jsxs("label",{children:["出題方式",E.jsxs("select",{value:fwAuto,onChange:J=>fwSetAuto(Number(J.target.value)),children:[E.jsx("option",{value:0,children:"同伴按鍵出題"}),[4,6,8,10].map(J=>E.jsxs("option",{value:J,children:["單人練習 · 每 ",J," 秒自動出題"]},J))]})]}),h!=="自由記錄"&&E.jsxs("label",{className:"field-voice"')
edit(':"請同伴按鍵記錄啟動、到位和回位。可在訓練結束後用影片校正。"',
  ':fwAuto?"系統會定時報方向，不需要同伴按鍵。請開啟錄影，結束後用影片補上啟動、到位和回位時間。":"請同伴按鍵記錄啟動、到位和回位。可在訓練結束後用影片校正。"')
edit('ae.tasks.filter(se=>se.returned!==null).length', 'ae.tasks.filter(se=>se.returned!==null&&!se.void).length')
edit('E.jsx(mz,{sid:J.id',
  `J.tasks.length>0&&E.jsx("section",{children:E.jsxs("details",{children:[E.jsxs("summary",{children:["逐趟檢查 · 共 ",J.tasks.length," 趟，作廢 ",J.tasks.filter(z=>z.void).length," 趟"]}),E.jsx("p",{children:"誤按的趟次可以作廢，沒有影片也能操作。作廢只是不列入報告，原始時間會保留，隨時可以恢復。"}),J.tasks.map(z=>E.jsxs("div",{className:"item",children:[E.jsxs("span",{children:[z.id," · ",z.target,z.void?"（已作廢）":"",E.jsx("small",{children:[["啟動","cue","onset"],["到位","onset","arrival"],["回位","arrival","returned"]].map(([y,q,w])=>y+" "+(z[q]===null||z[w]===null?"—":((z[w]-z[q])/1e6).toFixed(2)+" 秒")).join("　")})]}),E.jsx("button",{disabled:D,"aria-label":(z.void?"恢復":"作廢")+"第 "+z.id+" 趟",onClick:()=>re(()=>Q({...J,tasks:J.tasks.map(y=>y.id===z.id?{...y,void:!y.void}:y)})),children:z.void?"恢復":"作廢"})]},z.id))]})}),E.jsx(mz,{sid:J.id`)
edit('G(!0),E.jsxs("details",',
  'FX.unsavedCount(t.sessions)>=5&&E.jsxs("p",{role:"status",children:["有 ",FX.unsavedCount(t.sessions)," 場紀錄尚未備份。清除瀏覽器資料會一併刪除紀錄，",E.jsx("a",{href:"#/history",children:"前往備份"}),"。"]}),G(!0),E.jsxs("details",{children:[E.jsx("summary",{children:"離線使用"}),E.jsx("p",{children:"到沒有網路的球場前，先在這裡下載視覺模型（約 9 至 17 MB，建議使用 Wi-Fi）。也可以把網站加入手機主畫面。"}),E.jsx("button",{disabled:D,onClick:()=>re(async()=>{await FX.fetchVision(J=>c("下載離線模型 "+J+" / 約 17 MB")),c("離線模型已下載完成。")}),children:"下載離線模型"})]}),E.jsxs("details",')

// ---- 單人步法分析 ----
edit('const fC=.075,zy=.55,', 'const FwSolo=FX.soloUI(ee,E,()=>new FB({name:"solo"})),fC=.075,zy=.55,')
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
edit('E.jsxs("div",{className:"vr-grid",children:[', 'f&&E.jsx(FwSolo.Panel,{clip:r,url:e,tasks:n,startUs:se,durationMs:_,onSave:f.solo}),E.jsxs("div",{className:"vr-grid",children:[')
edit('correct:async(...se)=>Q(xz(J,...se))', 'correct:async(...se)=>Q(xz(J,...se)),solo:async z=>Q({...fwT.current.sessions.find(y=>y.id===J.id),solo:z})')
edit('||i.stopped!==i.updated))throw', '||i.stopped!==i.updated)||!FX.validSolo(i.solo))throw')
// 作廢趟次後舊結論不再成立，清掉重算
edit('Q({...J,tasks:J.tasks.map(y=>y.id===z.id?{...y,void:!y.void}:y)})', 'Q({...J,solo:void 0,tasks:J.tasks.map(y=>y.id===z.id?{...y,void:!y.void}:y)})')
edit('J.tasks.length>0&&E.jsx("section"', 'J.solo&&E.jsx(FwSolo.Result,{result:J.solo}),J.tasks.length>0&&E.jsx("section"')

// ---- 輸出 ----
// 三個可讀檔合成一個模組，去掉彼此之間的 import
const extras = ['extras', 'solo', 'solo-ui'].map(name => read('patch/' + name + '.js').replace(/^import .*\n/gm, '')).join('\n'), extrasName = 'field-extras-' + hash(extras) + '.js'
js = 'import*as FX from"./' + extrasName + '";' + js
const mainName = 'index-' + hash(js) + '.js'
for (const file of readdirSync('assets')) if (/^(index|field-extras|pose\.worker)-.*\.js$/.test(file)) rmSync('assets/' + file)
writeFileSync('assets/' + extrasName, extras)
writeFileSync('assets/' + mainName, js)
writeFileSync('assets/' + workerName, worker)

const html = original('index.html').replace('index-CjDG4-0x.js', mainName).replace('<title>',
  '<meta name="description" content="羽球六點步法計時、下肢錄影與複核，資料只存在你的瀏覽器。"><link rel="manifest" href="./manifest.webmanifest"><link rel="apple-touch-icon" href="./icon-192.png"><title>')
writeFileSync('index.html', html)

const files = ['./', './manifest.webmanifest', './icon-192.png', ...readdirSync('assets').map(file => './assets/' + file)]
writeFileSync('sw.js', read('patch/sw.js').replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', hash(html + files)))
console.log('完成', mainName, (js.length / 1e3).toFixed(0) + ' KB')
