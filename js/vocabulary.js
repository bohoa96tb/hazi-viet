import {auditLesson,sections as standardSections,lessonAudio,checkAudio,tierSplit} from './lesson-standard.js?v=v2-321-de';
import {renderStandardLesson} from './lesson-standard-view.js?v=v2-323-hv1';
import {createPinyin} from './pinyin.js?v=1.0.0';
import {createWordLookup} from './word-lookup.js?v=1.0.0';
import {statusLabels,studySteps,moveStep,coursePages,validateCourse,meaningQuiz} from './vocabulary-course.js?v=v2-batch-007';
import {audioModes,lessonsOf,columnsOf,selectAudioWords,buildPlaylist,createAudioPlayer,chooseVoice,voiceMatches,speechErrorMessage} from './vocabulary-audio.js?v=v2-batch-007';
import {createProgress,intervals} from './vocabulary-progress.js?v=4.0.0';
const $=s=>document.querySelector(s),main=$('#vocabMain'),dialog=$('#wordDialog'),content=$('#wordContent');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase().replace(/\s/g,'');
let lessonView='usages',usageIndex=0,standardExampleIndex=0,trapIndex=0,pinyinShown=true,pinyinOf=()=>'';let wordLookup=null,wzDict=null,wzOverrides={},listeningPilot=null,practiceManifest=null,practiceCache={},practiceKey=null;const checkState=new Map();
const stages=['Hiểu','Ghép câu','Phân biệt','Luyện','Ôn'];let dataset,words=[],selected,stage=0,query='',filter='all',routeName='words',session=[],pos=0,isReview=false,chosen=null,revealed=false,heard=false,listenShown=false,moreIndex=0,exampleIndex=0,quizMode='choice',returnFocus=null;let toastTimer;const drafts=new Map();
function notify(text){$('#vocabToast').textContent=text;$('#vocabToast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#vocabToast').classList.remove('visible'),5000)}
let storage;try{storage=window.localStorage}catch{storage={getItem(){throw Error()},setItem(){throw Error()}}}
const progress=createProgress(storage,notify);let conversationController=null,practiceSerial=0,practiceIds=[];
let courseLevel=1;try{const saved=Number(storage.getItem('hanzi-course-level-v7'));if([1,2,3].includes(saved))courseLevel=saved}catch{}
let lessonPage=0,display={hanzi:true,meaning:true,pinyin:false},audioOptions={mode:'quick',scope:'lesson',lesson:0,from:1,to:10,rate:.9,repeat:false,awake:true};
let audioDisplay={wordPinyin:false,example:false,examplePinyin:false},planExamples=[];
try{const pref=JSON.parse(storage.getItem('hanzi-viet-audio-display-v1')||'null');if(pref)for(const key of Object.keys(audioDisplay))if(typeof pref[key]==='boolean')audioDisplay[key]=pref[key]}catch{}
function saveAudioDisplay(){try{storage.setItem('hanzi-viet-audio-display-v1',JSON.stringify(audioDisplay))}catch{}}
try{const pref=JSON.parse(storage.getItem('hanzi-viet-display-v5')||'null');if(pref){for(const key of Object.keys(display))if(typeof pref[key]==='boolean')display[key]=pref[key];if(!Object.values(display).some(Boolean))display.hanzi=true}}catch{}
try{const saved=storage.getItem('hanzi-viet-pinyin-v1');if(saved!==null)pinyinShown=saved==='1'}catch{}
function saveDisplay(){try{storage.setItem('hanzi-viet-display-v5',JSON.stringify(display))}catch{notify('Không lưu được tùy chọn hiển thị.')}}
function lessonWords(){const list=filtered(),pages=coursePages(dataset,list);lessonPage=Math.min(Math.max(0,lessonPage),Math.max(0,pages.length-1));return pages[lessonPage]?.words||[]}
function courseOrdinal(word){return words.findIndex(w=>w.id===word.id)+1}
function lessonLabel(lesson){const title=lesson.title&&!/^HSK\s+\d+\s+·\s+Bài\s+\d+$/u.test(lesson.title)?` · ${lesson.title}`:'';return `HSK ${lesson.level} · Bài ${lesson.number}${title}`}
let courseIndex={locById:new Map(),locsByHanzi:new Map(),locsByChar:new Map(),reverseShapes:new Map()},compareStack=[],hanVietDict={charMap:{},wordOverrides:{},falseFriends:{}};
function lookupHanViet(text){
 const h=String(text||'').trim();if(!h)return {hv:'',falseFriend:''};
 const overrides=hanVietDict.wordOverrides||{},cmap=hanVietDict.charMap||{},ffMap=hanVietDict.falseFriends||{};
 let hv=overrides[h]||'';
 if(!hv){
  const chars=[...h].filter(c=>/\p{Script=Han}/u.test(c));
  if(chars.length&&chars.every(c=>cmap[c]))hv=chars.map(c=>cmap[c]).join(' ');
 }
 return {hv,falseFriend:ffMap[h]||''};
}
function renderHanVietBlock(text){
 const {hv,falseFriend}=lookupHanViet(text);if(!hv)return '';
 return `<div class="hv-block${falseFriend?' is-trap':''}"><div class="hv-row"><span class="hv-label">HV: <b>${esc(hv)}</b></span>${falseFriend?'<span class="hv-trap-badge" aria-label="Cảnh báo bẫy Hán–Việt">⚠ Bẫy Hán–Việt</span>':''}</div>${falseFriend?`<p class="hv-trap-note">${esc(falseFriend)}</p>`:''}</div>`;
}
function renderHanVietListTag(text){
 const {hv,falseFriend}=lookupHanViet(text);if(!hv)return '';
 return `<span class="table-hv" title="${esc('Hán–Việt: '+hv+(falseFriend?' — '+falseFriend:''))}"><span class="table-hv-text">HV: ${esc(hv)}</span>${falseFriend?'<span class="table-hv-trap">⚠ Khác HV</span>':''}</span>`;
}
function formatLocBadge(loc){return `HSK ${loc.level} · Bài ${loc.lessonNumber} · Từ\u00a0số\u00a0${loc.pos}`}
function splitPair(pair){return String(pair||'').split(/\s*[/／]\s*/).map(s=>s.trim()).filter(Boolean)}
function buildCourseIndex(data){
 const byId=new Map(data.words.map(w=>[w.id,w]));
 const locById=new Map(),locsByHanzi=new Map(),locsByChar=new Map(),reverseShapes=new Map();
 for(const les of data.lessons||[]){
  (les.wordIds||[]).forEach((wid,idx)=>{
   const w=byId.get(wid);if(!w)return;
   const loc={level:les.level,lessonNumber:les.number,pos:idx+1,lessonId:les.id,word:w};
   locById.set(wid,loc);
   if(!locsByHanzi.has(w.hanzi))locsByHanzi.set(w.hanzi,[]);
   locsByHanzi.get(w.hanzi).push(loc);
   for(const ch of new Set([...w.hanzi])){
    if(!/\p{Script=Han}/u.test(ch))continue;
    if(!locsByChar.has(ch))locsByChar.set(ch,[]);
    locsByChar.get(ch).push(loc);
   }
  });
 }
 const sortLoc=(a,b)=>a.level-b.level||a.lessonNumber-b.lessonNumber||a.pos-b.pos;
 for(const list of locsByHanzi.values())list.sort(sortLoc);
 for(const list of locsByChar.values())list.sort(sortLoc);
 for(const w of data.words||[]){
  if(!w.shape?.pair)continue;
  const parts=splitPair(w.shape.pair);if(parts.length<2)continue;
  const [a,b]=parts;
  for(const loc of locsByHanzi.get(b)||[]){
   const tw=loc.word;if(tw.id===w.id)continue;
   const ownParts=tw.shape?.pair?splitPair(tw.shape.pair):[];
   if(ownParts.includes(a)||ownParts.includes(w.hanzi))continue;
   if(!reverseShapes.has(tw.id))reverseShapes.set(tw.id,[]);
   const arr=reverseShapes.get(tw.id);
   const revPair=`${b} / ${a}`;
   if(!arr.some(x=>x.pair===revPair))arr.push({pair:revPair,difference:w.shape.difference,examples:w.shape.examples||[],reverseFrom:w});
  }
 }
 return {locById,locsByHanzi,locsByChar,reverseShapes};
}
function lookupCourseMatches(term,excludeId,excludeHanzi=''){
 const exact=(courseIndex.locsByHanzi.get(term)||[]).filter(loc=>loc.word.id!==excludeId);
 if(exact.length)return {kind:'exact',matches:exact};
 if([...term].length===1&&/\p{Script=Han}/u.test(term)){
  const inWord=(courseIndex.locsByChar.get(term)||[]).filter(loc=>loc.word.id!==excludeId&&loc.word.hanzi!==excludeHanzi);
  if(inWord.length)return {kind:'in-word',matches:[inWord[0]]};
 }
 return {kind:'outside',matches:[]};
}
function shortGloss(text,max=46){const s=String(text||'').trim();return s.length>max?s.slice(0,max-1).trimEnd()+'…':s}
function renderShapeCardSide(term,w,isCurrentSide){
 const myLoc=courseIndex.locById.get(w.id);
 const isSelfWord=isCurrentSide&&term===w.hanzi;
 const lookup=isSelfWord?{kind:'self',matches:myLoc?[myLoc]:[]}:lookupCourseMatches(term,w.id,w.hanzi);
 const matchedWord=isSelfWord?w:(lookup.kind==='exact'?lookup.matches[0].word:null);
 const py=matchedWord?((matchedWord.intro||[]).map(x=>x.pinyin).filter(Boolean).slice(0,2).join(' / ')||pinyinOf(term)):pinyinOf(term);
 const meaningRaw=matchedWord?matchedWord.meaning:(wordLookup?.lookup(term)?.meaning||'');
 let badges='';
 if(isSelfWord&&myLoc){
  badges=`<span class="shape-loc-current">Đang học · ${esc(formatLocBadge(myLoc))}</span>`;
 }else{
  const prefix=isCurrentSide?`<span class="shape-loc-current">Trong ${esc(w.hanzi)}</span>`:'';
  if(lookup.kind==='exact'){
   badges=prefix+lookup.matches.slice(0,2).map(m=>`<button type="button" class="shape-loc-btn" data-compare-open="${esc(m.word.id)}" aria-label="Mở từ ${esc(m.word.hanzi)} (${esc(formatLocBadge(m))})">${esc(formatLocBadge(m))} <span aria-hidden="true">↗</span></button>`).join('');
  }else if(lookup.kind==='in-word'){
   const m=lookup.matches[0];
   badges=prefix+`<button type="button" class="shape-loc-btn is-inword" data-compare-open="${esc(m.word.id)}" aria-label="Mở từ ${esc(m.word.hanzi)} (${esc(formatLocBadge(m))})">Trong ${esc(m.word.hanzi)} · ${esc(formatLocBadge(m))} <span aria-hidden="true">↗</span></button>`;
  }else{
   badges=prefix+`<span class="shape-loc-muted">Ngoài giáo trình HSK 1–3</span>`;
  }
 }
 return `<div class="shape-card ${isCurrentSide?'is-current':'is-peer'}"><div class="shape-card-top"><span class="shape-glyph" lang="zh-CN">${hanzi(term,[])}</span><button type="button" class="mini-say shape-say" data-say="${esc(term)}" aria-label="Nghe phát âm ${esc(term)}" title="Nghe phát âm">🔊</button></div>${py?`<span class="shape-py" lang="zh-Latn">${esc(py)}</span>`:''}${meaningRaw?`<span class="shape-meaning" title="${esc(meaningRaw)}">${esc(shortGloss(meaningRaw))}</span>`:''}<div class="shape-badges">${badges}</div></div>`;
}
function renderShapeCompare(w){
 const items=[];
 if(w.shape?.pair)items.push(w.shape);
 for(const rev of courseIndex.reverseShapes.get(w.id)||[])items.push(rev);
 if(!items.length)return '';
 return items.map(item=>{
  const parts=splitPair(item.pair);
  const grid=parts.length>=2?`<div class="shape-pair-grid">${renderShapeCardSide(parts[0],w,true)}${renderShapeCardSide(parts[1],w,false)}</div>`:`<h3>${hanzi(item.pair,[])}</h3>`;
  const examples=(item.examples||[]).map(x=>`<p class="contrast-line">${richWords(x)}</p>`).join('');
  return `<section class="comparison shape-compare" aria-label="Hán tự gần giống ${esc(item.pair)}"><div class="shape-head"><span class="tag">HÁN TỰ GẦN GIỐNG</span><span class="shape-pair-pill" lang="zh-CN">${esc(item.pair)}</span></div>${grid}<p class="shape-diff">${richWords(item.difference)}</p>${examples}<p class="shape-hint muted">Bấm thẻ <b>HSK · Bài · Từ số</b> để mở so sánh nhanh; bấm vào chữ Hán để xem phân tích nét và bộ thủ.</p></section>`;
 }).join('');
}
function renderNearCompare(w){
 if(!w.near?.pair)return '';
 const parts=splitPair(w.near.pair);
 const peerTerms=parts.filter(p=>p!==w.hanzi);
 const peerBadges=peerTerms.flatMap(term=>{
  const lk=lookupCourseMatches(term,w.id,w.hanzi);
  if(lk.kind==='exact')return lk.matches.slice(0,2).map(m=>`<button type="button" class="shape-loc-btn" data-compare-open="${esc(m.word.id)}"><b lang="zh-CN">${esc(m.word.hanzi)}</b> · ${esc(formatLocBadge(m))} <span aria-hidden="true">↗</span></button>`);
  return [];
 }).join('');
 return `<details class="comparison near-compare"><summary>Gần nghĩa · ${esc(w.near.pair)}</summary>${peerBadges?`<div class="near-badges">${peerBadges}</div>`:''}<p>${richWords(w.near.difference)}</p>${(w.near.examples||[]).map(x=>`<p class="contrast-line">${richWords(x)}</p>`).join('')}</details>`;
}
function compareBackBar(){
 if(!compareStack.length)return '';
 const prev=compareStack[compareStack.length-1];
 return `<div class="compare-back-bar"><button type="button" class="soft compare-back-btn" data-compare-back="1">← Quay lại ${esc(prev.hanzi)}</button><span class="muted">Đang xem so sánh nhanh</span></div>`;
}
let wakeLock=null,wakePending=false;
async function releaseWake(){const lock=wakeLock;wakeLock=null;if(lock)try{await lock.release()}catch{}}
async function keepAwake(){if(wakePending||wakeLock||!audioOptions.awake||player.state.status!=='playing'||document.visibilityState!=='visible')return;if(!navigator.wakeLock){if($('#wakeStatus'))$('#wakeStatus').textContent='Thiết bị chưa hỗ trợ giữ màn hình sáng.';return}wakePending=true;try{const lock=await navigator.wakeLock.request('screen');if(player.state.status==='playing'&&audioOptions.awake){wakeLock=lock;lock.addEventListener('release',()=>{if(wakeLock===lock)wakeLock=null;updatePlayerUI(player.state)})}else await lock.release()}catch{if($('#wakeStatus'))$('#wakeStatus').textContent='Chưa giữ được màn hình sáng. Hãy kiểm tra chế độ tiết kiệm pin.'}finally{wakePending=false}}
const voicePreferences={'zh-CN':'','vi-VN':''};
try{const saved=JSON.parse(storage.getItem('hanzi-viet-voices-v51')||'null');if(saved)for(const lang of Object.keys(voicePreferences))if(typeof saved[lang]==='string')voicePreferences[lang]=saved[lang]}catch{}
const player=createAudioPlayer({preferredVoice:lang=>voicePreferences[lang],synth:window.speechSynthesis,makeUtterance:t=>new SpeechSynthesisUtterance(t),changed:s=>{updatePlayerUI(s);if(s.status==='playing')keepAwake();else releaseWake()}});

const oneShot=createAudioPlayer({synth:window.speechSynthesis,makeUtterance:t=>new SpeechSynthesisUtterance(t),preferredVoice:lang=>voicePreferences[lang],changed:s=>{
 const box=$('#voiceTestStatus');
 if(s.status==='playing'&&box)box.textContent='Đang thử '+(s.item?.lang==='vi-VN'?'giọng Việt':'giọng Trung')+'…';
 if(s.status==='error'){const message=speechErrorMessage(s.error);if(box)box.textContent=message;notify(message);if($('#listenStatus'))$('#listenStatus').textContent=message;}
 if(s.status==='completed'){if(box)box.textContent='Bộ đọc đã báo phát xong câu thử. Nếu bạn không nghe thấy, hãy kiểm tra âm lượng và tai nghe.';if(stage===3&&quizMode==='listen'){heard=true;if($('#listenStatus'))$('#listenStatus').textContent='Đã phát xong. Hãy tự nhớ nghĩa trước khi xem câu.'}}
}});
function stop(){player.stop();oneShot.stop();conversationController?.stop();lpPausePilot();pauseMp3()}
function speak(text,slow=false,lang='zh-CN'){
 stop();oneShot.load([{text,lang,word:text,wordId:'test',wordIndex:0,label:'Thử giọng'}]);oneShot.setRate(slow?.65:audioOptions.rate);oneShot.play();
}
const hanzi=(s,target=selected?.hanzi)=>{const text=String(s??''),targets=Array.isArray(target)?target:target?[target]:[];let offset=0;const spans=[];for(const t of targets){let at=text.indexOf(t);while(t&&at>=0){spans.push([at,at+t.length]);at=text.indexOf(t,at+t.length)}}return `<span class="zh" lang="zh-CN">${[...text].map(ch=>{const mark=spans.some(([a,b])=>offset>=a&&offset<b);offset+=ch.length;const item=/\p{Script=Han}/u.test(ch)?`<a class="hanzi-char" href="${hanziURL(ch)}" aria-label="Phân tích chữ ${ch}">${ch}</a>`:esc(ch);return mark?`<strong class="target-hanzi">${item}</strong>`:item}).join('')}</span>`};
function hanziURL(char){const url=new URL('./index.html',location.href);url.searchParams.set('char',char);if(selected){url.searchParams.set('word',selected.id);url.searchParams.set('step',stage)}return url.pathname+url.search;}
const rich=s=>[...String(s??'')].map(ch=>/\p{Script=Han}/u.test(ch)?`<a class="hanzi-char" lang="zh-CN" href="${hanziURL(ch)}" aria-label="Phân tích chữ ${ch}">${ch}</a>`:esc(ch)).join('');

// ---- Segmented Chinese text: click a word for its meaning, not per-char links ----
const hanziWords=(s,target=selected?.hanzi)=>{
  const text=String(s??'');
  if(!wordLookup)return hanzi(s,target);
  const targets=Array.isArray(target)?target:target?[target]:[],ranges=[];
  for(const t of targets){let at=text.indexOf(t);while(t&&at>=0){ranges.push([at,at+t.length]);at=text.indexOf(t,at+t.length)}}
  let offset=0;
  const inner=part=>[...part].map(ch=>{const mark=ranges.some(([a,b])=>offset>=a&&offset<b);offset+=ch.length;return mark?`<strong class="target-hanzi">${esc(ch)}</strong>`:esc(ch)}).join('');
  const body=wordLookup.segment(text).map(p=>{
    if(!p.word){offset+=p.t.length;return esc(p.t)}
    return `<span class="wz" data-wz="${esc(p.t)}" tabindex="0" role="button" aria-label="Tra nghĩa: ${esc(p.t)}">${inner(p.t)}</span>`;
  }).join('');
  return `<span class="zh wz-text" lang="zh-CN" data-sent="${esc(text)}">${body}</span>`;
};
const richWords=s=>{const text=String(s??'');if(!wordLookup)return rich(s);let out='',run='';const flush=()=>{if(run){out+=hanziWords(run,[]);run=''}};for(const ch of text){if(/\p{Script=Han}/u.test(ch))run+=ch;else{flush();out+=esc(ch)}}flush();return out};
// ---- In-place word-meaning popup (one at a time; Hanzi opens only from its button) ----
const wzPopup=document.createElement('div');
wzPopup.id='wzPopup';wzPopup.className='wz-popup';wzPopup.hidden=true;wzPopup.setAttribute('role','dialog');wzPopup.setAttribute('aria-label','Tra nghĩa nhanh');wzPopup.tabIndex=-1;
document.body.appendChild(wzPopup);
let wzAnchor=null,wzCharsNow=[];
function wzHanziURL(ch){const u=new URL('./index.html',location.href);u.searchParams.set('char',ch);const p=new URLSearchParams(location.search);if(p.get('conversation')){u.searchParams.set('conversation',p.get('conversation'));u.searchParams.set('turn',p.get('turn')||'0')}else if(selected){u.searchParams.set('word',selected.id);u.searchParams.set('step',stage)}return u.pathname+u.search}
function closeWz(){wzPopup.hidden=true;wzAnchor=null;wzCharsNow=[]}
function placeWz(){if(!wzAnchor||wzPopup.hidden)return;if(window.matchMedia?.('(max-width: 680px)').matches){wzPopup.classList.add('sheet');wzPopup.style.left='';wzPopup.style.top='';return}wzPopup.classList.remove('sheet');const r=wzAnchor.getBoundingClientRect(),pw=wzPopup.offsetWidth||280,ph=wzPopup.offsetHeight||120;const left=Math.min(Math.max(8,r.left),Math.max(8,window.innerWidth-pw-8));let top=r.bottom+6;if(top+ph>window.innerHeight-8)top=Math.max(8,r.top-ph-6);wzPopup.style.left=left+'px';wzPopup.style.top=top+'px'}
function openWz(anchor){
  const seg=anchor.dataset.wz;if(!seg)return;
  const host=dialog.open?dialog:document.body;if(wzPopup.parentElement!==host)host.appendChild(wzPopup);
  const sent=anchor.closest('[data-sent]')?.dataset.sent||'';
  const info=wordLookup?wordLookup.lookup(seg,sent):{known:false};
  wzAnchor=anchor;wzCharsNow=[...seg].filter(c=>/\p{Script=Han}/u.test(c));
  const wzReadings=(info.readings&&info.readings.length?info.readings:null)||(pinyinOf(seg)?[pinyinOf(seg)]:[]);
  const wzHv=lookupHanViet(seg);
  wzPopup.innerHTML=`<div class="wz-head"><b class="wz-word" lang="zh-CN">${esc(seg)}</b><span class="wz-head-btns"><button type="button" class="wz-icon" data-wz-say="${esc(seg)}" aria-label="Nghe phát âm ${esc(seg)}">🔊</button><button type="button" class="wz-icon" data-wz-close aria-label="Đóng hộp nghĩa">✕</button></span></div>${wzReadings.length?`<p class="wz-pinyin" lang="zh-Latn">${esc(wzReadings.join(' / '))}</p>`:''}${wzHv.hv?`<div class="wz-hv"><span class="hv-label">HV: <b>${esc(wzHv.hv)}</b></span>${wzHv.falseFriend?` <span class="hv-trap-badge">⚠ Bẫy HV</span>`:''}</div>${wzHv.falseFriend?`<p class="hv-trap-note wz-hv-note">${esc(wzHv.falseFriend)}</p>`:''}`:''}`
  +(info.context?`${info.note?`<p class="wz-ctx">${esc(info.note)}</p>`:''}<p class="wz-meaning">${esc(info.meaning)}</p>`:info.known?`<p class="wz-label">Nghĩa thường gặp</p><p class="wz-meaning">${esc(info.meaning)}</p>${info.note?`<p class="wz-ctx">${esc(info.note)}</p>`:''}`:`<p class="wz-unknown">Chưa có nghĩa tiếng Việt trong dữ liệu của app cho từ này.</p>`)
  +`<div class="wz-actions">${info.id?`<button type="button" class="soft" data-wz-open="${esc(info.id)}">Xem cách dùng</button>`:''}${info.ambiguous?`<span class="wz-amb">Từ này có ${info.ambiguous} bài trong khóa học — mở từ danh sách từ để chọn đúng bài.</span>`:''}<button type="button" class="soft" data-wz-hanzi>字 Phân tích chữ</button></div>`
  +`<div class="wz-chars" hidden>${wzCharsNow.length>1?'<span>Chọn chữ:</span>':''}${wzCharsNow.map(c=>`<button type="button" data-wz-char="${esc(c)}" aria-label="Phân tích chữ ${esc(c)}">${esc(c)}</button>`).join('')}</div>`;
  wzPopup.hidden=false;placeWz();
}
document.addEventListener('click',e=>{
  const wzEl=e.target.closest?.('.wz');
  if(wzEl){e.preventDefault();openWz(wzEl);return}
  const say=e.target.closest?.('[data-wz-say]');if(say){speak(say.dataset.wzSay);return}
  if(e.target.closest?.('[data-wz-close]')){const back=wzAnchor;closeWz();back?.focus?.();return}
  const open=e.target.closest?.('[data-wz-open]');if(open){const id=open.dataset.wzOpen;closeWz();openWord(id,{stage:0});return}
  if(e.target.closest?.('[data-wz-hanzi]')){
    if(wzCharsNow.length===1){location.href=wzHanziURL(wzCharsNow[0]);return}
    const box=wzPopup.querySelector('.wz-chars');if(box){box.hidden=!box.hidden;placeWz()}return}
  const ch=e.target.closest?.('[data-wz-char]');if(ch){location.href=wzHanziURL(ch.dataset.wzChar);return}
  if(!wzPopup.hidden&&!e.target.closest?.('#wzPopup'))closeWz();
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!wzPopup.hidden){const back=wzAnchor;closeWz();back?.focus?.();return}
  const wzEl=e.target.closest?.('.wz');if(wzEl&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openWz(wzEl)}
});
window.addEventListener('resize',()=>{if(!wzPopup.hidden)placeWz()});



// ---- Listening-speaking pilot: unified into Practice for one lesson (data: data/listening-pilot.json) ----
let lpStep=1,lpAudio=null,lpFull=false,lpQueue=[],lpPos=0,lpToken=0,lpLoop=false,lpRate=1,lpState=null;
let lpYt=null,lpYtReady=false,lpYtPlaying=false,lpSegTimer=null,lpYtRate=1,lpYtSub=false;
function lpManifestEntry(key){return (practiceManifest?.lessons||[]).find(e=>e.key===key)||null}
function lpSetCurrent(data){listeningPilot=data;practiceKey=data?.lesson?.firstWordId||null;lpState=null}
// Canonical practice schema (the renderer's contract, same as the pilot file):
// lines[]{speaker:'F'|'M'|'N', name, zh, vi}, gist{q, options, answer(index), explain},
// details[]{q, a, explain}, task{prompt, frame, sample{zh, vi}, sampleNote},
// references[]{title, url}. Legacy field names from early per-lesson files are mapped
// here, at this single entry point only. A required field that is still missing after
// mapping is a data error: the file is rejected loudly, never rendered as empty text.
function lpNormalizePractice(data){
  if(!data||!Array.isArray(data.recordings)||!data.recordings.length)throw Error('Practice data: recordings missing');
  for(const r of data.references||[])if(!r.title&&r.label)r.title=r.label;
  for(const R of data.recordings){
    for(const ln of R.lines||[]){
      if(!ln.zh&&ln.text)ln.zh=ln.text;
      if(!ln.name&&typeof ln.speaker==='string'&&!['F','M','N'].includes(ln.speaker))ln.name=ln.speaker;
      if(!['F','M','N'].includes(ln.speaker))ln.speaker='N'; // never infer gender from a name
      if(typeof ln.zh!=='string'||!ln.zh.trim())throw Error(`Practice data ${R.id}: a transcript line has no Chinese text`);
      if(typeof ln.name!=='string'||!ln.name.trim())throw Error(`Practice data ${R.id}: a transcript line has no speaker name`);
      if(typeof ln.vi!=='string'||!ln.vi.trim())throw Error(`Practice data ${R.id}: a transcript line has no Vietnamese meaning`);
    }
    if(R.gist){if(!R.gist.q&&R.gist.question)R.gist.q=R.gist.question;
      if(typeof R.gist.q!=='string'||!R.gist.q.trim()||!Array.isArray(R.gist.options)||!R.gist.options[R.gist.answer])throw Error(`Practice data ${R.id}: gist question is incomplete`)}
    else throw Error(`Practice data ${R.id}: gist question missing`);
    for(const d of R.details||[]){
      if(!d.q&&d.question)d.q=d.question;
      if(!d.a&&Array.isArray(d.options)&&d.options[d.answer])d.a=d.options[d.answer];
      if(typeof d.q!=='string'||!d.q.trim()||typeof d.a!=='string'||!d.a.trim())throw Error(`Practice data ${R.id}: a detail question is incomplete`);
    }
    if(R.task){if(!R.task.sampleNote&&R.task.note)R.task.sampleNote=R.task.note;
      if(typeof R.task.prompt!=='string'||!R.task.prompt.trim()||typeof R.task.sample?.zh!=='string'||!R.task.sample.zh.trim()||typeof R.task.sampleNote!=='string'||!R.task.sampleNote.trim())throw Error(`Practice data ${R.id}: self-speaking task is incomplete`)}
    else throw Error(`Practice data ${R.id}: self-speaking task missing`);
    for(const n of R.repeat||[])if(!R.lines[n-1])throw Error(`Practice data ${R.id}: repeat line ${n} does not exist (repeat uses 1-based line numbers)`);
  }
  return data;
}
async function ensurePractice(key){if(practiceCache[key]){if(listeningPilot!==practiceCache[key])lpSetCurrent(practiceCache[key]);return practiceCache[key]}const e=lpManifestEntry(key);if(!e)return null;ensurePractice.pending=ensurePractice.pending||{};if(ensurePractice.pending[key])return null;ensurePractice.pending[key]=true;try{const r=await fetch('./'+e.file+'?v='+e.version);if(r.ok){const j=lpNormalizePractice(await r.json());if(j&&Array.isArray(j.lesson?.wordIds)&&Array.isArray(j.recordings?.[0]?.lines)&&j.lesson.firstWordId===key){practiceCache[key]=j;lpSetCurrent(j);if(!dialog.open)route()}}}catch(err){console.error(err)}delete ensurePractice.pending[key];return practiceCache[key]||null}
function lpIsPilotIds(ids){if(!ids||!ids.length)return false;if(!lpManifestEntry(ids[0]))return false;if(listeningPilot&&practiceKey===ids[0]){const L=listeningPilot.lesson;return ids.length===L.wordIds.length&&ids.every((id,i)=>id===L.wordIds[i])}ensurePractice(ids[0]);return false}
function lpStoreRoot(){try{const s=JSON.parse(storage.getItem('hanzi-viet-listen-v2')||'null');if(s&&s.store===2&&s.lessons)return s;if(s&&s.lessonId){const e=(practiceManifest?.lessons||[]).find(x=>x.anchorWordId===s.lessonId);const root={store:2,lessons:{}};root.lessons[e?e.key:s.lessonId]=s;return root}}catch{}return {store:2,lessons:{}}}
let lpRoot=null;
function lpLoad(){const L=listeningPilot?.lesson;if(!L||!practiceKey)return {lessonId:L?.anchorWordId,version:listeningPilot?.version,video:0,videos:{}};if(lpState&&lpState.__key===practiceKey&&lpState.lessonId===L.anchorWordId&&lpState.version===listeningPilot.version)return lpState;if(!lpRoot)lpRoot=lpStoreRoot();let dirty=!lpRoot.lessons[practiceKey]&&!!lpRoot.lessons[L.anchorWordId];let s=lpRoot.lessons[practiceKey]||lpRoot.lessons[L.anchorWordId];if(s&&s.lessonId===L.anchorWordId){if(s.version===listeningPilot.version)lpState=s;else if(typeof s.version==='number'&&s.version<listeningPilot.version){const ids=new Set(lpRecs().map(r=>r.id));const videos={};for(const [id,bk] of Object.entries(s.videos||{}))if(ids.has(id))videos[id]=bk;lpState={lessonId:s.lessonId,version:listeningPilot.version,video:0,saved:!!s.saved,self:s.self,videos};dirty=true}}if(!lpState||lpState.lessonId!==L.anchorWordId||lpState.version!==listeningPilot.version)lpState={lessonId:L.anchorWordId,version:listeningPilot.version,video:0,videos:{}};lpState.__key=practiceKey;lpState.videos=lpState.videos||{};lpRoot.lessons[practiceKey]=lpState;if(dirty)lpSave();return lpState}
function lpRecs(){return listeningPilot?.recordings||[]}
function lpRec(){const s=lpLoad(),rs=lpRecs();return rs[Math.max(0,Math.min(s.video||0,rs.length-1))]||rs[0]}
function lpBucket(){const s=lpLoad(),R=lpRec();if(!R)return{step:1,done:{}};if(!s.videos[R.id])s.videos[R.id]={step:1,done:{}};const b=s.videos[R.id];b.step=b.step||1;b.done=b.done||{};return b}
function lpSave(){if(!lpRoot||!practiceKey||!lpState)return;lpRoot.lessons[practiceKey]=lpState;const out={};for(const [k,v] of Object.entries(lpRoot.lessons)){const c={...v};delete c.__key;out[k]=c}try{storage.setItem('hanzi-viet-listen-v2',JSON.stringify({store:2,lessons:out}))}catch{}}
function lpMark(key){const b=lpBucket();if(!b.done[key]){b.done[key]=true;lpSave()}lpRenderState()}
function lpRenderState(){const s=lpLoad(),b=lpBucket(),sec=document.querySelector('.listening-pilot');if(!sec)return;sec.querySelectorAll('[data-act]').forEach(li=>{const on=!!b.done[li.dataset.act];li.classList.toggle('done',on);li.querySelector('.lp-check').textContent=on?'✓':'·'});sec.querySelectorAll('[data-lp-video]').forEach(btn=>{const rec=lpRecs()[Number(btn.dataset.lpVideo)];const vb=rec?s.videos[rec.id]:null;const st=btn.querySelector('.lp-video-state');if(st)st.textContent=vb&&vb.done&&vb.done.gist&&vb.done.played?'✓ Đã học':'· Chưa học xong'});const save=sec.querySelector('[data-lp="save"]');if(save){save.textContent=s.saved?'★ Đã lưu để ôn lại':'☆ Lưu để ôn lại';save.setAttribute('aria-pressed',s.saved?'true':'false')}sec.querySelectorAll('input[name="lpSelf"]').forEach(r=>{r.checked=s.self===r.value})}
// --- Extra-practice file player (self-authored AI dialogue, pre-made MP3 files) ---
function lpPlayer(){if(!lpAudio){lpAudio=new Audio();lpAudio.preload='none';lpAudio.addEventListener('ended',lpNext);lpAudio.addEventListener('play',lpSyncBtn);lpAudio.addEventListener('pause',lpSyncBtn)}return lpAudio}
function lpSyncBtn(){const b=document.querySelector('[data-lp="xplay"]');if(b)b.textContent=lpAudio&&!lpAudio.paused?'⏸ Tạm dừng':'▶ Nghe toàn bài (luyện thêm)'}
function lpSetNow(text){const el=document.querySelector('.lp-now');if(el)el.textContent=text}
function lpPlayLines(from){const X=listeningPilot?.extraPractice;if(!X)return;lpPauseYt();stop();const a=lpPlayer();lpFull=true;lpToken++;lpQueue=X.lines.map((_,i)=>i).slice(from);lpPos=0;lpPlayCurrent()}
function lpPlayCurrent(){const X=listeningPilot.extraPractice,a=lpPlayer();const idx=lpQueue[lpPos];if(idx==null){lpSetNow('');return}a.src='./'+X.lines[idx].audio+'?v=2';a.playbackRate=lpRate;lpSetNow(`Luyện thêm · Câu ${idx+1}/${X.lines.length} · ${X.lines[idx].name}`);try{const p=a.play();if(p&&p.catch)p.catch(()=>{})}catch{}}
function lpNext(){const X=listeningPilot.extraPractice;if(lpPos<lpQueue.length-1){lpPos++;const tk=lpToken;setTimeout(()=>{if(tk===lpToken)lpPlayCurrent()},350)}else if(lpLoop&&lpQueue.length===X.lines.length){lpPos=0;const tk=lpToken;setTimeout(()=>{if(tk===lpToken)lpPlayCurrent()},500)}else{lpSetNow(lpQueue.length===X.lines.length?'Đã nghe hết bài luyện thêm.':'Đã nghe xong câu.');lpSyncBtn()}}
function lpPausePilot(){if(lpAudio&&!lpAudio.paused)lpAudio.pause();lpPauseYt()}
function lpTogglePlay(){const a=lpPlayer();if(!a.paused){a.pause();return}if(lpFull&&lpQueue.length&&a.src&&!a.ended){try{const p=a.play();if(p&&p.catch)p.catch(()=>{})}catch{}return}lpPlayLines(0)}
// --- Main recording: official YouTube embed (IFrame API) ---
function lpYtSyncBtn(){const b=document.querySelector('[data-lp="ytplay"]');if(b)b.textContent=lpYtPlaying?'⏸ Tạm dừng':'▶ Nghe toàn đoạn'}
function lpYtState(e){if(!window.YT)return;lpYtPlaying=e.data===YT.PlayerState.PLAYING;if(e.data===YT.PlayerState.ENDED){lpMark('played');lpSetNow('Đã nghe hết đoạn.')}lpYtSyncBtn()}
function lpEnsureYt(){try{const R=lpRec();if(!R||R.kind!=='youtube')return;if(!document.getElementById('lpYtMount'))return;const create=()=>{if(lpYt||!document.getElementById('lpYtMount')||!window.YT?.Player)return;lpYt=new YT.Player('lpYtMount',{videoId:R.videoId,playerVars:{rel:0,playsinline:1},events:{onReady:()=>{lpYtReady=true;const rates=lpYt.getAvailablePlaybackRates?lpYt.getAvailablePlaybackRates():[];const rb=document.querySelector('[data-lp="ytrate"]');if(rb&&rates.includes(0.75))rb.hidden=false},onStateChange:lpYtState}})};if(window.YT?.Player)create();else{const tag=document.createElement('script');tag.src='https://www.youtube.com/iframe_api';document.head.appendChild(tag);const prev=window.onYouTubeIframeAPIReady;window.onYouTubeIframeAPIReady=()=>{if(prev)prev();create()}}}catch{}}
function lpWin(){const R=lpRec();if(!R)return null;if(lpYtSub&&R.subWindow)return R.subWindow;return R.playWindow||null}
function lpWinWatch(){if(lpSegTimer)clearInterval(lpSegTimer);const w=lpWin();if(!w)return;lpSegTimer=setInterval(()=>{if(!lpYt||!lpYt.getCurrentTime){clearInterval(lpSegTimer);lpSegTimer=null;return}if(lpYt.getCurrentTime()>=w.end){lpYt.pauseVideo();lpMark('played');clearInterval(lpSegTimer);lpSegTimer=null}},200)}
function lpYtToggle(){if(!lpYt||!lpYtReady)return;if(lpYtPlaying){lpYt.pauseVideo();return}stop();const w=lpWin();if(w){const t=lpYt.getCurrentTime?lpYt.getCurrentTime():0;if(t<w.start||t>=w.end-0.3)lpYt.seekTo(w.start,true)}lpYt.playVideo();lpWinWatch()}
function lpYtRestart(){if(!lpYt||!lpYtReady)return;stop();if(lpSegTimer){clearInterval(lpSegTimer);lpSegTimer=null}const w=lpWin();lpYt.seekTo(w?w.start:0,true);lpYt.playVideo();lpWinWatch()}
function lpSegPlay(start,end){if(!lpYt||!lpYtReady)return;stop();const R=lpRec();const off=lpYtSub&&R&&typeof R.subOffset==='number'?R.subOffset:0;start+=off;end+=off;lpYt.seekTo(start,true);lpYt.playVideo();if(lpSegTimer)clearInterval(lpSegTimer);lpSegTimer=setInterval(()=>{if(!lpYt||!lpYt.getCurrentTime){clearInterval(lpSegTimer);lpSegTimer=null;return}if(lpYt.getCurrentTime()>=end){lpYt.pauseVideo();clearInterval(lpSegTimer);lpSegTimer=null}},200)}
function lpPauseYt(){try{if(lpYt&&lpYtReady)lpYt.pauseVideo()}catch{}if(lpSegTimer){clearInterval(lpSegTimer);lpSegTimer=null}}
function lpShowStep(n){lpStep=n;const b=lpBucket();b.step=n;lpSave();document.querySelectorAll('.lp-panel').forEach(p=>{p.hidden=Number(p.dataset.panel)!==n});document.querySelectorAll('[data-lp-step]').forEach(b=>{const on=Number(b.dataset.lpStep)===n;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on?'true':'false')});if(n===3)lpMark('compare')}
function lpLessonLabel(){const L=listeningPilot.lesson;const les=(dataset.lessons||[]).find(x=>x.wordIds&&x.wordIds.includes(L.anchorWordId));if(les)return lessonLabel(les);const lw=words.filter(w=>w.level===L.level);return `HSK ${L.level} · Bài ${Math.floor(lw.findIndex(w=>w.id===L.anchorWordId)/24)+1}`}
function listeningEntryHTML(pageWords){
  if(!pageWords.length)return '';
  const key=pageWords[0].id;if(!lpManifestEntry(key))return '';
  const data=practiceCache[key];
  if(!data){ensurePractice(key);return `<section class="lp-entry" aria-label="Nghe nói theo bài"><div><h2>🎧 Nghe–nói theo bài</h2><p>Phần thực hành nghe–nói bằng video người thật của bài này đang được tải…</p></div><button class="primary" data-action="practiceLesson">Mở trong Thực hành →</button></section>`}
  if(listeningPilot!==data)lpSetCurrent(data);
  const L=data.lesson,recs=data.recordings||[];
  if(!recs.length||pageWords[0].id!==L.firstWordId||pageWords.length!==L.wordIds.length)return '';
  const covered=new Set();for(const R of recs)for(const ln of R.lines)for(const id of ln.words||[])covered.add(id);
  return `<section class="lp-entry" aria-label="Nghe nói theo bài"><div><h2>🎧 Nghe–nói theo bài</h2><p>Bộ ${recs.length} video người thật · ${esc(data.authorship.voiceLabel)}<br>Từ của bài xuất hiện trong bộ video: ${covered.size}/${L.wordIds.length}</p></div><button class="primary" data-action="practiceLesson">Mở trong Thực hành →</button></section>`;
}
function practicePilotHTML(){
  const L=listeningPilot.lesson,recs=lpRecs(),R=lpRec(),X=listeningPilot.extraPractice,s=lpLoad(),b=lpBucket();
  const byId=id=>words.find(w=>w.id===id);
  const lw=L.wordIds.map(byId).filter(Boolean);
  const covered=new Map();for(const ln of R.lines)for(const id of ln.words||[])if(!covered.has(id))covered.set(id,ln.zh);
  const union=new Set();for(const r2 of recs)for(const ln of r2.lines)for(const id of ln.words||[])union.add(id);
  const missing=L.wordIds.filter(id=>!union.has(id));
  const seen=new Set();const videoItems=recs.map((r2,i)=>{const mine=new Set();for(const ln of r2.lines)for(const id of ln.words||[])mine.add(id);const fresh=[...mine].filter(id=>!seen.has(id));fresh.forEach(id=>seen.add(id));const vb=s.videos[r2.id];const done=!!(vb&&vb.done&&vb.done.gist&&vb.done.played);return `<button class="lp-video-btn ${i===(s.video||0)?'active':''}" data-lp-video="${i}" aria-pressed="${i===(s.video||0)}"><span class="lp-video-top"><b>Video ${i+1}: ${esc(r2.title.split(' — ')[0])}</b><span class="lp-video-state">${done?'✓ Đã học':'· Chưa học xong'}</span></span><span class="lp-video-meta">${esc(r2.durationNote)} · Từ của bài: ${[...mine].map(id=>esc(byId(id)?.hanzi||'')).join('、')} · +${fresh.length} từ mới</span></button>`}).join('');
  const chip=id=>{const w=byId(id);return w?`<span class="lp-chip"><b lang="zh-CN">${esc(w.hanzi)}</b> ${esc(w.meaning)}</span>`:''};
  const segRow=(ln,withVi)=>`<div class="lp-line">${R.segmentMode==='clip'?'':`<button class="lp-play" data-lp-seg="1" data-start="${ln.start}" data-end="${ln.end}" aria-label="Nghe câu ${R.lines.indexOf(ln)+1}">▶</button>`}<div><span class="lp-speaker ${ln.speaker==='F'?'f':''}">${esc(ln.name)}</span> ${hanziWords(ln.zh,lw)}${withVi?`<div class="lp-vi">${esc(ln.vi)}</div>`:''}</div></div>`;
  const xRow=ln=>`<div class="lp-line"><button class="lp-play" data-lp-line="1" data-line-idx="${X.lines.indexOf(ln)}" aria-label="Nghe câu luyện thêm ${X.lines.indexOf(ln)+1}">▶</button><div><span class="lp-speaker ${ln.speaker==='F'?'f':''}">${esc(ln.name)}</span> ${hanziWords(ln.zh,lw)}<div class="lp-vi">${esc(ln.vi)}</div></div></div>`;
  const xCovered=new Set();if(X)for(const ln of X.lines)for(const id of ln.words||[])xCovered.add(id);
  const steps=['Chuẩn bị','Nghe hiểu','Xem lời thoại','Nhắc lại','Tự nói'];
  const cur=Math.min(5,Math.max(1,b.step||1));
  return `<section class="lp-head"><span class="eyebrow">THỰC HÀNH NGHE–NÓI THEO BÀI</span><h1>${esc(lpLessonLabel())} · ${esc(L.theme)} · ${L.wordIds.length} từ</h1>
  <p><b>Tình huống:</b> ${esc(R.situation)}</p><p><b>Mục tiêu:</b> ${esc(R.goal)}</p>
  <p class="lp-badges"><span class="lp-badge">${esc(listeningPilot.authorship.label)}</span><span class="lp-badge">${esc(listeningPilot.authorship.voiceLabel)}</span><span class="lp-badge">Bộ ${recs.length} video · Video đang học: “${esc(R.title)}” · ${esc(R.durationNote)} · <a href="${esc(R.watchUrl)}" target="_blank" rel="noopener">Xem trên YouTube ↗</a></span></p>
  <div class="lp-head-actions"><button class="primary" data-lp-start>Bắt đầu</button><button class="soft" data-lp-back>← Về bảng từ của bài</button></div>
  <details class="lp-more"><summary>Thông tin học liệu, bản quyền và nguồn liên quan</summary><p>${esc(listeningPilot.authorship.note)}</p><p>${esc(listeningPilot.authorship.voiceNote)}</p><p>${esc(R.rights)}</p><p>Nhật ký khảo sát nguồn, căn cứ thiết kế và giới hạn được lưu trong tài liệu dự án (docs/LISTENING_PILOT.md).</p><p><b>Nguồn liên quan (tham khảo):</b></p><ul>${listeningPilot.references.map(r=>`<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>${[r.sourceName,r.access].filter(Boolean).map(x=>` · ${esc(x)}`).join('')}${r.note?`. ${esc(r.note)}`:''}</li>`).join('')}</ul></details></section>
  <section class="listening-pilot" aria-label="Bài nghe nói theo bài">
  <div class="lp-videos" role="group" aria-label="Danh sách video của bài">${videoItems}</div>
  <div class="lp-yt"><div id="lpYtMount"></div></div>
  <div class="lp-player"><button class="primary" data-lp="ytplay">▶ Nghe toàn đoạn</button><button class="soft" data-lp="ytrestart">↺ Nghe lại từ đầu</button><button class="soft" data-lp="ytrate" hidden>Tốc độ: 1×</button><span class="lp-now" aria-live="polite"></span></div>
  <nav class="lp-steps" aria-label="Các bước học nghe">${steps.map((t,i)=>`<button data-lp-step="${i+1}" class="${i+1===cur?'active':''}" aria-pressed="${i+1===cur}">${i+1}. ${t}</button>`).join('')}</nav>
  <div class="lp-panel" data-panel="1" ${cur===1?'':'hidden'}><p><b>Tình huống:</b> ${esc(R.situation)}</p><p><b>Mục tiêu nghe:</b> ${esc(R.goal)}</p><p class="lp-covered">Từ cần biết trước khi nghe: ${R.prepWords.map(p=>`<span class="lp-chip">${hanziWords(p.zh,[])} ${esc(p.vi)}</span>`).join(' ')}</p><p>Khi sẵn sàng, bấm “Nghe toàn đoạn” ở trên rồi sang bước 2. Đây là video người thật nói tự nhiên nhưng câu ngắn và rõ; nghe lại bao nhiêu lần cũng được, không bước nào bị khóa.</p></div>
  <div class="lp-panel" data-panel="2" ${cur===2?'':'hidden'}><p><b>Lượt 1 — ý chính.</b> Nghe toàn đoạn trước (chưa cần nhìn chữ), rồi chọn:</p><p class="lp-q">${esc(R.gist.q)}</p><div class="lp-options">${R.gist.options.map((o,i)=>`<button class="soft" data-lp-gist="${i}">${esc(o)}</button>`).join('')}</div><p class="lp-feedback" hidden></p>${R.details.length?`<p><b>Lượt 2 — chi tiết.</b> Nghe lại nếu cần; mỗi câu hỏi có đáp án riêng, hãy tự trả lời trước khi mở.</p>${R.details.map((d,i)=>`<div class="lp-detail"><p class="lp-q">${i+1}. ${esc(d.q)}</p><button class="soft" data-lp-reveal="${i}">Xem đáp án</button><div class="lp-answer" hidden><p><b>Đáp án:</b> ${esc(d.a)}</p><p>${hanziWords(d.explain,[])}</p></div></div>`).join('')}`:''}</div>
  <div class="lp-panel" data-panel="3" ${cur===3?'':'hidden'}>${R.segmentMode==='clip'?`<p>Đối chiếu lời thoại: video này nghe theo <b>cả đoạn</b> bằng nút “Nghe toàn đoạn” ở trên. Bấm vào từng từ trong lời thoại để tra nghĩa, Pinyin và nghe phát âm. Từ của bài trong hội thoại được in đậm.</p><details class="lp-more"><summary>Vì sao video này nghe cả đoạn?</summary><p>Mốc từng câu của video này chưa đủ tin cậy để cắt đoạn mà không mất đầu hoặc cuối câu, nên app cho nghe cả đoạn thay vì cắt mạo hiểm.</p></details>`:`<p>Đối chiếu từng câu: bấm ▶ để nghe đúng đoạn của câu, bấm vào từng từ để tra nghĩa, Pinyin và nghe phát âm. Pinyin chỉ hiện cho từ bạn bấm, không phủ toàn bộ lời thoại. Từ của bài trong hội thoại được in đậm.</p>`}<p><button class="soft" data-lp="sub">Xem bản có phụ đề chữ Hán</button> <span class="lp-limit">Cùng video, bản do chính kênh đăng kèm phụ đề cháy hình — dùng khi đối chiếu.</span></p>${R.lines.map(ln=>segRow(ln,true)).join('')}${R.compareNote?`<p class="lp-note">${esc(R.compareNote)}</p>`:''}<p class="lp-limit">Loa ở từng từ là giọng đọc của thiết bị, chỉ để hỗ trợ tra từ — không phải giọng trong video.</p><p><b>Điểm nghe đáng chú ý:</b></p><ul>${R.listeningNotes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul></div>
  <div class="lp-panel" data-panel="4" ${cur===4?'':'hidden'}><p>Nghe mẫu từng câu trong video, tạm dừng, rồi nhắc lại thành tiếng. Có thể nghe lại và chuyển câu tùy ý.</p>${R.repeat.map((n,i)=>`<p class="lp-rep-label">Câu nhắc lại ${i+1}/${R.repeat.length}</p>${segRow(R.lines[n-1],true)}`).join('')}</div>
  <div class="lp-panel" data-panel="5" ${cur===5?'':'hidden'}><p class="lp-limit">Video này được nhúng từ YouTube nên không đóng vai theo câu được (trình phát không dừng đúng vai một cách tin cậy). Hãy nhắc lại ở bước 4, rồi tự nói theo nhiệm vụ dưới đây.</p><p class="lp-q">${esc(R.task.prompt)}</p><p>Khung câu gợi ý: ${hanziWords(R.task.frame,[])}</p><button class="soft" data-lp-sample>Xem câu mẫu</button><div class="lp-answer" hidden><p>${hanziWords(R.task.sample.zh,[])}</p><p class="lp-vi">${esc(R.task.sample.vi)}</p><p class="lp-limit">${esc(R.task.sampleNote)}</p></div></div>
  <div class="lp-stats"><p><b>Từ của bài xuất hiện trong video này: ${covered.size}/${L.wordIds.length}</b></p><p class="lp-covered">${[...covered.keys()].map(chip).join(' ')}</p><p><b>Tổng cả bộ ${recs.length} video: ${union.size}/${L.wordIds.length} từ của bài xuất hiện trong video</b> — đây là số từ của bài xuất hiện trong các video, không phải số từ bạn đã nhận ra hay đã thành thạo.</p><details class="lp-missing-box"><summary>${missing.length} từ của bài chưa xuất hiện trong bộ video</summary><p>${missing.map(id=>byId(id)?.hanzi).filter(Boolean).map(esc).join('、')}</p></details>
  <p><b>Hoạt động đã hoàn thành ở video này</b> (tự ghi lại trên máy này, tính riêng từng video):</p><ul class="lp-acts">${[['played','Đã nghe hết đoạn video'],['gist','Đã trả lời đúng câu ý chính'],...(R.details.length?[['detail','Đã mở ít nhất một đáp án chi tiết']]:[]),['compare','Đã mở bước xem lời thoại'],['task','Đã xem câu mẫu ở bước tự nói']].map(([k,t])=>`<li data-act="${k}"><span class="lp-check">·</span> ${t}</li>`).join('')}</ul>
  <p><b>Tự đánh giá mức hiểu của bạn:</b></p><div class="lp-self">${[['gist-ok','Tôi hiểu ý chính'],['need-text','Tôi còn cần xem chữ'],['again','Tôi muốn nghe lại']].map(([v,t])=>`<label><input type="radio" name="lpSelf" value="${v}"> ${t}</label>`).join('')}</div>
  <p><button class="soft" data-lp="save" aria-pressed="false">☆ Lưu để ôn lại</button></p></div>
  ${X?`<details class="lp-extra"><summary>Luyện thêm: hội thoại tự biên soạn “Đi sân bay bằng gì?” (giọng đọc máy AI)</summary><p>Đây là hội thoại do app tự biên soạn và đọc bằng giọng máy (AI) tạo sẵn thành file — <b>không phải bản nghe chính</b> của bài và không phải giọng người thật. Giữ lại để luyện thêm vì nội dung khớp nhóm từ đi lại; bản nghe chính của bài là video người thật ở trên.</p><p class="lp-badges"><span class="lp-badge warn">Tự biên soạn</span><span class="lp-badge">Giọng đọc máy (AI)</span><span class="lp-badge">Từ của bài xuất hiện trong đoạn này: ${xCovered.size}/${L.wordIds.length}</span></p><div class="lp-player"><button class="primary" data-lp="xplay">▶ Nghe toàn bài (luyện thêm)</button><button class="soft" data-lp="loop" aria-pressed="false">Lặp: Tắt</button><button class="soft" data-lp="rate">Tốc độ: 1×</button></div>${X.lines.map(ln=>xRow(ln)).join('')}</details>`:``}
  </section>
  <section class="lp-samples-head"><h2>Hội thoại mẫu</h2><p>Các tình huống mẫu dưới đây do app tự biên soạn và đọc bằng giọng tổng hợp của thiết bị, phục vụ luyện thêm (nghe, đọc, nhắc lại, đóng vai). Chúng <b>không</b> phải bài luyện chính của bài này và không tự gắn với nhóm từ của bài khi chưa được tuyển chọn.</p></section><div id="practiceSamples"></div>`;
}
document.addEventListener('click',e=>{
  if(e.target.closest('[data-lp-start]')){document.querySelector('.listening-pilot')?.scrollIntoView({behavior:'smooth',block:'start'});return}
  if(e.target.closest('[data-lp-back]')){const L=listeningPilot.lesson;courseLevel=L.level;filter='all';query='';const pages=coursePages(dataset,filtered());const pi=pages.findIndex(l=>l.wordIds.includes(L.anchorWordId));if(pi>=0)lessonPage=pi;if(location.hash==='#words')route();else location.hash='words';return}
  const sec=e.target.closest('.listening-pilot');if(!sec)return;
  const vBtn=e.target.closest('[data-lp-video]');if(vBtn){const i=Number(vBtn.dataset.lpVideo);const st=lpLoad();if(i!==(st.video||0)){st.video=i;lpSave();lpPausePilot();practiceView()}return}
  const stepBtn=e.target.closest('[data-lp-step]');if(stepBtn){lpPausePilot();lpShowStep(Number(stepBtn.dataset.lpStep));return}
  const segBtn=e.target.closest('[data-lp-seg]');if(segBtn){lpSegPlay(Number(segBtn.dataset.start),Number(segBtn.dataset.end));return}
  const lineBtn=e.target.closest('[data-lp-line]');if(lineBtn){const i=Number(lineBtn.dataset.lineIdx);const X=listeningPilot.extraPractice;stop();lpPauseYt();const a=lpPlayer();lpFull=false;lpToken++;lpQueue=[i];lpPos=0;lpPlayCurrent();return}
  const gistBtn=e.target.closest('[data-lp-gist]');if(gistBtn){const R=lpRec(),fb=sec.querySelector('.lp-feedback'),ok=Number(gistBtn.dataset.lpGist)===R.gist.answer;fb.hidden=false;fb.textContent=ok?`Đúng rồi. ${R.gist.explain}`:'Chưa đúng — nghe lại toàn đoạn rồi chọn lại nhé.';fb.className='lp-feedback '+(ok?'ok':'no');if(ok)lpMark('gist');return}
  const revBtn=e.target.closest('[data-lp-reveal]');if(revBtn){const box=revBtn.parentElement.querySelector('.lp-answer');box.hidden=!box.hidden;revBtn.textContent=box.hidden?'Xem đáp án':'Ẩn đáp án';if(!box.hidden)lpMark('detail');return}
  if(e.target.closest('[data-lp-sample]')){const box=sec.querySelector('[data-panel="5"] .lp-answer');box.hidden=!box.hidden;e.target.closest('[data-lp-sample]').textContent=box.hidden?'Xem câu mẫu':'Ẩn câu mẫu';if(!box.hidden)lpMark('task');return}
  const act=e.target.closest('[data-lp]');if(!act)return;
  if(act.dataset.lp==='ytplay')lpYtToggle();
  else if(act.dataset.lp==='ytrestart')lpYtRestart();
  else if(act.dataset.lp==='ytrate'){lpYtRate=lpYtRate===1?0.75:1;act.textContent=`Tốc độ: ${lpYtRate===1?'1×':'0,75×'}`;if(lpYt&&lpYtReady)lpYt.setPlaybackRate(lpYtRate)}
  else if(act.dataset.lp==='sub'){lpYtSub=!lpYtSub;act.textContent=lpYtSub?'Xem bản không phụ đề':'Xem bản có phụ đề chữ Hán';const R=lpRec();if(lpYt&&lpYtReady){if(R.subtitleVideoId!==R.videoId)lpYt.loadVideoById(lpYtSub?R.subtitleVideoId:R.videoId);else{lpPauseYt();const w=lpWin();if(w)lpYt.seekTo(w.start,true)}}}
  else if(act.dataset.lp==='xplay')lpTogglePlay();
  else if(act.dataset.lp==='loop'){lpLoop=!lpLoop;act.textContent=lpLoop?'Lặp: Bật':'Lặp: Tắt';act.setAttribute('aria-pressed',lpLoop?'true':'false')}
  else if(act.dataset.lp==='rate'){lpRate=lpRate===1?0.8:1;act.textContent=`Tốc độ: ${lpRate===1?'1×':'0,8×'}`;if(lpAudio)lpAudio.playbackRate=lpRate}
  else if(act.dataset.lp==='save'){const s=lpLoad();s.saved=!s.saved;lpSave();lpRenderState()}
});
document.addEventListener('change',e=>{if(e.target.name==='lpSelf'){const s=lpLoad();s.self=e.target.value;lpSave()}});

function sentence(s){return `${pinyinShown&&pinyinOf(s.zh)?`<p class="pinyin pinyin-above">${esc(pinyinOf(s.zh))}</p>`:''}<div class="example-zh">${hanziWords(s.zh)}</div><p class="translation">${esc(s.vi)}</p>${s.analysis?`<p class="analysis">${richWords(s.analysis)}</p>`:''}<div class="audio-row"><button class="soft" data-say="${esc(s.zh)}">◖ Nghe câu</button><button class="soft" data-say="${esc(s.zh)}" data-slow="1">Nghe chậm</button></div>`}
function playLessonSegments(segments){stop();if(!segments.length){notify('Phần này chưa có audio theo mẫu mới.');return}oneShot.load(segments.map(s=>({...s,wordId:selected?.id||'section',word:selected?.hanzi||'',wordIndex:0})));oneShot.setRate(audioOptions.rate);oneShot.play();}
function coverageNotice(word){const a=auditLesson(word);if(a.ready)return '';const missing=standardSections.filter(([key])=>a.issues.some(i=>i.path===key||i.path.startsWith(key+'.')));return `<details class="content-coverage"><summary>Đang bổ sung theo mẫu 5.1–5.6</summary><p>Mục này chưa đủ mẫu mới. Phần có sẵn có thể dùng để tham khảo; chưa được coi là bài giảng hoàn chỉnh.</p><ul>${missing.map(([,label])=>`<li>${esc(label)}</li>`).join('')}</ul></details>`;}
let auditPage=0,auditLevel=1,auditQuery='',auditFilter='pending';
function auditView(){
 const ready=words.filter(w=>auditLesson(w).ready).length;
 main.innerHTML=`<section class="welcome"><span class="eyebrow">RÀ SOÁT TỪNG MỤC</span><h1>Nội dung theo mẫu của bạn.</h1><p>${ready}/${words.length} mục đủ mẫu dữ liệu 5.1–5.6. ${words.length-ready} mục còn cần bổ sung. Kiểm tra này xác nhận độ đầy đủ và liên kết, chưa thay cho rà soát ngôn ngữ của giáo viên.</p></section><section class="panel"><table class="audit-table"><thead><tr><th>Cấp</th><th>Đủ mẫu</th><th>Cần bổ sung</th></tr></thead><tbody>${[1,2,3].map(level=>{const all=words.filter(w=>w.level===level),n=all.filter(w=>auditLesson(w).ready).length;return `<tr><td>HSK ${level}</td><td>${n}</td><td>${all.length-n}</td></tr>`}).join('')}</tbody></table><p><a href="./data/vocabulary/content-audit.json" download="BAO_CAO_NOI_DUNG_V8.json">Tải báo cáo đầy đủ từng mục ↓</a></p></section><section class="audit-browser"><label for="auditSearch">Tìm chữ hoặc nghĩa</label><input id="auditSearch" type="search" value="${esc(auditQuery)}" placeholder="Tìm mục cần xem…"><div class="audit-filters"><label>Cấp<select id="auditLevel">${[1,2,3].map(level=>`<option value="${level}">HSK ${level}</option>`).join('')}</select></label><label>Trạng thái<select id="auditFilter"><option value="pending">Cần bổ sung</option><option value="ready">Đủ mẫu</option><option value="all">Tất cả</option></select></label></div><div id="auditList"></div></section>`;
 $('#auditLevel').value=auditLevel;$('#auditFilter').value=auditFilter;
 $('#auditSearch').oninput=e=>{auditQuery=e.target.value;auditPage=0;renderAuditList()};$('#auditLevel').onchange=e=>{auditLevel=Number(e.target.value);auditPage=0;renderAuditList()};$('#auditFilter').onchange=e=>{auditFilter=e.target.value;auditPage=0;renderAuditList()};renderAuditList();
}
function renderAuditList(){const records=words.filter(w=>w.level===auditLevel&&(!auditQuery||normalize(w.hanzi+' '+w.meaning).includes(normalize(auditQuery)))).map(w=>({w,a:auditLesson(w)})).filter(({a})=>auditFilter==='all'||(auditFilter==='ready'?a.ready:!a.ready)),max=Math.max(1,Math.ceil(records.length/24));auditPage=Math.min(Math.max(0,auditPage),max-1);$('#auditList').innerHTML=`<div class="card-pager"><button class="soft" data-audit-page="-1" ${auditPage===0?'disabled':''}>←</button><span>${records.length} mục · ${auditPage+1}/${max}</span><button class="soft" data-audit-page="1" ${auditPage>=max-1?'disabled':''}>→</button></div><div class="audit-cards">${records.slice(auditPage*24,auditPage*24+24).map(({w,a})=>`<button data-start="${esc(w.id)}"><b lang="zh-CN">${esc(w.hanzi)}</b><span>${esc(w.meaning)}</span><small>${a.ready?'Đủ cấu trúc mẫu mới':'Cần biên soạn thêm · '+a.completeSections+'/6 phần theo mẫu'}</small></button>`).join('')||'<p>Không có mục phù hợp.</p>'}</div>`;}
function updateDue(){$('#vocabDue').textContent=progress.due(words).length}
function filtered(){return words.filter(w=>w.level===courseLevel&&(!['deep','editing','example','catalog'].includes(filter)||w.status===filter)&&(filter!=='favorite'||progress.card(w.id).favorite)&&(filter!=='new'||!progress.card(w.id).learned)&&(!query||normalize([w.hanzi,w.meaning,lookupHanViet(w.hanzi).hv,...w.intro.map(x=>x.pinyin)].join(' ')).includes(normalize(query))))}
function home(){
 main.innerHTML=`<section class="word-dashboard"><div class="compact-heading"><div><span class="eyebrow">TỪ VỰNG · 24 TỪ / BÀI</span><h1>Nhìn gọn. Nhớ sâu.</h1></div>${words.some(w=>w.id===progress.state.last?.id)?`<button class="resume-mini" data-start="${progress.state.last.id}" data-resume="1">Học tiếp</button>`:''}<details class="display-help"><summary>ⓘ</summary><p>${esc(dataset.description)} ${esc(dataset.editorial)} Bài đủ chia 12 từ mỗi cột. Lọc không đổi số bài gốc.</p></details></div><div class="course-levels" role="group" aria-label="Cấp độ từ vựng">${[1,2,3].map(l=>`<button data-level="${l}" aria-pressed="${courseLevel===l}" class="${courseLevel===l?'active':''}">HSK ${l}<small>${words.filter(w=>w.level===l).length} mục từ</small></button>`).join('')}</div><p class="course-caption">Bộ Hanzii · ${words.filter(w=>w.level===courseLevel&&w.status==='deep').length} mục đủ mẫu mới · ${words.filter(w=>w.level===courseLevel&&w.status==='editing').length} mục đang bổ sung · ${words.filter(w=>w.level===courseLevel&&w.status==='example').length} thẻ có ví dụ · ${words.filter(w=>w.level===courseLevel&&w.status==='catalog').length} thẻ tra cứu</p><div class="word-tools"><label class="sr-only" for="wordSearch">Tìm chữ, nghĩa hoặc phiên âm</label><input id="wordSearch" type="search" placeholder="Tìm chữ hoặc nghĩa…" value="${esc(query)}"><label class="sr-only" for="wordFilter">Lọc từ</label><select id="wordFilter"><option value="all">Tất cả</option><option value="new">Chưa học</option><option value="favorite">Yêu thích</option><option value="deep">Đủ mẫu mới</option><option value="editing">Đang bổ sung</option><option value="example">Có ví dụ</option><option value="catalog">Tra cứu</option></select></div><div class="display-switches" role="group" aria-label="Thông tin hiển thị">${[['hanzi','Hán tự'],['meaning','Nghĩa'],['pinyin','Pinyin']].map(([key,label])=>`<label><input type="checkbox" data-display="${key}" ${display[key]?'checked':''}> ${label}</label>`).join('')}</div><div id="lessonBoard"></div></section>`;
 $('#wordFilter').value=filter;
 $('#wordSearch').addEventListener('input',e=>{query=e.target.value;lessonPage=0;renderList()});
 $('#wordFilter').addEventListener('change',e=>{filter=e.target.value;lessonPage=0;renderList()});renderList();
}
function renderList(){
 const list=filtered(),pages=coursePages(dataset,list),current=lessonWords(),offset=lessonPage*24,cols=columnsOf(current);
 $('#lessonBoard').innerHTML=`<div class="lesson-navigation"><button class="soft" data-lesson="-1" ${lessonPage===0?'disabled':''} aria-label="Bài trước">←</button><div><label class="sr-only" for="courseLesson">Đến bài</label><select id="courseLesson" class="lesson-title-select">${pages.length?pages.map((l,i)=>`<option value="${i}" ${i===lessonPage?'selected':''}>${esc(lessonLabel(l))}</option>`).join(''):'<option>Không có kết quả</option>'}</select><small>${current.length}/24 từ · ${pages.length} bài khớp bộ lọc</small></div><button class="soft" data-lesson="1" ${lessonPage>=pages.length-1?'disabled':''} aria-label="Bài tiếp">→</button></div>${current.length?`<div class="two-column-board">${cols.map((col,ci)=>`<div class="word-column">${col.map((w,i)=>{const ordinal=courseOrdinal(w);return `<div class="compact-word"><button class="compact-word-open" data-start="${w.id}" aria-label="Mở từ số ${ordinal}: ${esc(w.hanzi)}"><span class="word-number" aria-label="Thứ tự từ ${ordinal}">${ordinal}</span><span class="compact-word-copy">${display.hanzi?`<b lang="zh-CN">${esc(w.hanzi)}</b>`:''}${display.meaning?`<span class="table-meaning" title="${esc(w.meaning)}">${esc(w.meaning)}</span>`:''}${display.pinyin?`<span class="table-pinyin">${esc(w.intro.map(x=>x.pinyin).filter(Boolean).join(' / '))}</span>`:''}${renderHanVietListTag(w.hanzi)}</span><span class="word-status" aria-hidden="true">${progress.card(w.id).favorite?'★':progress.card(w.id).learned?'✓':w.status==='deep'?'●':w.status==='editing'?'△':w.status==='example'?'◐':'○'}</span></button><button class="word-speak" data-say="${esc(w.audioText||w.hanzi)}" aria-label="Nghe phát âm ${esc(w.hanzi)}" title="Nghe phát âm"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12-1a6 6 0 0 1 0 8m2-11a10 10 0 0 1 0 14"/></svg></button></div>`}).join('')}</div>`).join('')}</div><div class="lesson-actions"><button class="primary" data-action="studyLesson">Học bài này →</button><button class="audio-cta" data-action="handsfree">◖ Nghe rảnh tay</button><button class="practice-entry" data-action="practiceLesson">◇ Thực hành hội thoại sau bài</button></div>`:'<p class="empty">Không có từ phù hợp. Thử đổi bộ lọc hoặc từ tìm kiếm.</p>'}${listeningEntryHTML(current)}<p class="board-note">● Đủ mẫu mới · △ Đang bổ sung · ◐ Có ví dụ · ○ Tra cứu. Số trước từ là thứ tự trong toàn khóa; ID dữ liệu được giữ phía sau và không hiển thị trong luồng học. Trái từ trên xuống, rồi đến phải. Bài cuối cấp có thể ít hơn 24 từ.</p>`;
 const jump=$('#courseLesson');if(jump)jump.onchange=e=>{lessonPage=Number(e.target.value);renderList()};
}
function review(){const due=progress.due(words);main.innerHTML=`<section class="welcome"><span class="eyebrow">ÔN ĐỂ NHỚ LÂU</span><h1>${due.length?'Có '+due.length+' từ đang chờ.':'Một nhịp nhớ, mỗi ngày.'}</h1><p>Tự đọc, nhớ nghĩa và dùng một câu trước khi mở gợi ý.</p></section><section class="panel"><h2>${due.length?'Bắt đầu lượt ôn':'Chưa có từ đến hạn'}</h2><p>${due.length?'Từ chọn “Quên” sẽ trở lại sau khoảng 10 phút.':'Học một từ và tự đánh giá ở bước Ôn. Bạn cũng có thể luyện lại các từ đã học.'}</p>${due.length?'<button class="primary" data-action="reviewDue">Ôn từ đến hạn →</button>':''}<button class="soft" data-action="practiceLearned">Luyện lại từ đã học</button></section><button class="text-button" data-action="refresh">Kiểm tra lại đến hạn</button><section class="panel"><h2>Lịch ôn có điều chỉnh</h2><p>Đã nhớ: 1 → 3 → 7 → 14 → 30 ngày. Còn khó: 1 ngày. Quên: 10 phút và bắt đầu lại chu kỳ.</p><p class="muted">Dựa trên tự đánh giá, chưa có chấm phát âm hoặc AI chấm câu.</p></section>`}
function settings(){main.innerHTML=`<section class="welcome"><span class="eyebrow">GÓC CỦA BẠN</span><h1>Giữ lại hành trình.</h1><p>Tiến độ từ vựng lưu riêng với tiến độ Hán tự trên trình duyệt này.</p></section><section class="panel"><h2>Rà soát nội dung 5.1–5.6</h2><p>${dataset.contentAuditSummary?.ready||0}/${words.length} mục đủ cấu trúc mẫu mới. Các mục còn lại có báo phần cần bổ sung.</p><button class="soft" data-action="audit">Xem kết quả rà soát toàn bộ</button></section><section class="panel"><h2>Sao lưu từ vựng</h2><p>Xuất trước khi đổi máy hoặc đổi địa chỉ website. Bản sao có yêu thích, lịch ôn và điểm dừng.</p><div class="button-row"><button class="primary" data-action="export">↓ Xuất tiến độ</button><button class="soft" data-action="import">↑ Nhập bản sao</button></div><input id="vocabImport" type="file" accept=".json,application/json" hidden></section><details class="panel"><summary>Cách học và liên kết Hán tự</summary><p>Đi qua Hiểu → Ghép câu → Phân biệt → Luyện → Ôn. Chạm chữ Hán có gạch chân để mở phân tích, rồi bấm “Quay lại từ vựng”.</p><p>Mỗi màn hình chỉ có một phần chính. Học thêm chứa nghĩa phụ. Pinyin chỉ xuất hiện trong Giới thiệu từ mới. Bảng 24 từ có thể bật/tắt Hán tự, nghĩa và Pinyin; nút loa phát âm từng từ.</p><p>Giọng đọc dùng bộ đọc zh-CN trên thiết bị; chưa phải audio thu âm. Không có nhận dạng giọng nói. Câu tự viết do bạn tự đối chiếu; đáp án mẫu không phải đáp án duy nhất.</p></details><details class="panel"><summary>Nội dung, nguồn và giới hạn</summary><p>${esc(dataset.description)}</p><p>${esc(dataset.editorial)}</p><p>${esc(dataset.countNotice)}</p><p>${esc(dataset.provenance?.pronunciationNote||'')}</p>${dataset.sources.map(s=>`<p><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)} ↗</a></p>`).join('')}<p>Tài liệu nguồn có thể hiển thị phiên âm theo cách riêng. Bài học chi tiết giữ Pinyin trong phần giới thiệu; bảng từ vựng có thể bật Pinyin. Kịch bản nghe không đọc Pinyin.</p></details><details class="panel"><summary>Khi gặp trục trặc</summary><p>Không nghe: tăng âm lượng và cài giọng tiếng Trung zh-CN. Một số giọng cần mạng. Đổi màn hình hoặc đóng bài sẽ dừng đọc.</p><p>Chưa phân tích được chữ: thư viện Hanzi hiện chỉ có 2.632 chữ, không bao phủ mọi chữ trong lời giảng. App sẽ thông báo rõ và cho quay lại bài.</p><p>Không lưu được: dùng trình duyệt thường và xuất bản sao; không coi chế độ ẩn danh là nơi lưu lâu dài.</p></details>`;$('#vocabImport').addEventListener('change',importFile)}
function route(){stop();practiceSerial++;if(conversationController){conversationController.destroy();conversationController=null;}if(dialog.open)closeWord(false);routeName=location.hash.slice(1)||'words';if(!['words','review','settings','audio','practice','audit'].includes(routeName))routeName='words';document.querySelectorAll('[data-route]').forEach(a=>a.classList.toggle('active',a.dataset.route===routeName));({words:home,review,settings,audio:audioView,practice:practiceView,audit:auditView})[routeName]();updateDue();window.scrollTo(0,0)}
function resetPractice(){lessonView='usages';usageIndex=0;standardExampleIndex=0;trapIndex=0;chosen=null;revealed=false;heard=false;listenShown=false;quizMode='choice';exampleIndex=0;moreIndex=0}
function openWord(id,options={}){
 const word=words.find(w=>w.id===id);if(!word){notify('Chưa có mục từ này trong khóa học.');return}
 if(!options.keepCompare)compareStack=[];
 returnFocus=document.activeElement;selected=word;stage=Number.isInteger(options.stage)&&options.stage>=0&&options.stage<5?options.stage:0;isReview=!!options.review;
 session=options.queue||lessonWords().map(w=>w.id);if(!session.includes(id))session=[id];pos=session.indexOf(id);resetPractice();if(!studySteps(word).includes(stage))stage=0;
 document.body.classList.add('word-open');if(!dialog.open)dialog.showModal();drawWord();
}
function stripLessonTechnicalMarkup(root){
 root.querySelectorAll('.course-word-source').forEach(el=>el.remove());
 root.querySelectorAll('small').forEach(el=>{if(/^Mã (ví dụ|cách dùng|câu hỏi):/.test(el.textContent.trim()))el.remove()});
 root.innerHTML=root.innerHTML.replace(/\[Từ số \d+\]\s*/g,'').replace(/\b5\.[1-6]\s*·\s*/g,'').replace(/mẫu 5\.1–5\.6/g,'mẫu bài học');
}
function drawWord(){
 stop();progress.remember(selected.id,stage);const c=progress.card(selected.id),steps=studySteps(selected),next=moveStep(selected,stage,1),lesson=dataset.lessons.find(l=>l.wordIds.includes(selected.id)),ordinal=courseOrdinal(selected);
 content.innerHTML=`<div class="lesson-top"><span>${lesson?esc(lessonLabel(lesson)):'TỪ VỰNG'} · Từ ${ordinal} · ${pos+1}/${session.length}${isReview?' · ÔN TẬP':''}</span><button data-action="close" class="round" aria-label="Đóng bài học">✕</button></div><div class="word-identity"><div><span class="eyebrow">${isReview?'TỰ NHỚ TRƯỚC KHI XEM':statusLabels[selected.status].toUpperCase()}</span><h2 lang="zh-CN">${stage===3&&quizMode==='listen'&&!listenShown?'•••':hanzi(selected.hanzi)}</h2></div><div class="identity-actions"><button class="soft pinyin-toggle-btn" data-action="togglePinyin" aria-pressed="${pinyinShown}">${pinyinShown?'Ẩn Pinyin':'Hiện Pinyin'}</button><button class="round" data-action="favorite" aria-label="${c.favorite?'Bỏ yêu thích':'Yêu thích'}" aria-pressed="${c.favorite}">${c.favorite?'★':'☆'}</button></div></div><div class="lesson-tabs" role="tablist" aria-label="Các bước học từ">${steps.map(i=>`<button id="vstep-${i}" role="tab" aria-selected="${stage===i}" aria-controls="lessonBody" tabindex="${stage===i?0:-1}" data-step="${i}"><small>0${steps.indexOf(i)+1}</small>${stages[i]}</button>`).join('')}</div><section id="lessonBody" class="lesson-body" role="tabpanel" aria-labelledby="vstep-${stage}">${compareBackBar()}${coverageNotice(selected)}${renderStage()}</section><div class="lesson-footer"><div class="step-caption"><span>${stage===3&&quizMode==='listen'&&!listenShown?'Luyện nghe':esc(selected.hanzi)} · Bước ${steps.indexOf(stage)+1}/${steps.length}</span><span>${c.learned?'✓ Đã học':'Chưa đánh dấu'}</span></div><div class="step-buttons"><button class="soft" data-action="back" ${stage===0&&pos===0?'disabled':''} aria-label="Bước trước">←</button><button class="primary" data-action="next">${stage===4?'Từ tiếp theo':'Tiếp: '+stages[next]} →</button><button class="soft" data-action="skip" ${pos===session.length-1?'disabled':''} aria-label="Bỏ qua sang từ tiếp">⇥</button></div></div>`;
 stripLessonTechnicalMarkup(content);
 const scroll=content.querySelector('.lesson-body');if(scroll)scroll.addEventListener('scroll',()=>content.classList.toggle('lesson-scrolled',scroll.scrollTop>24),{passive:true});
 content.querySelector('[data-action="close"]').focus();
}
function renderFoundation(w){
 const source=dataset.sources.find(s=>s.id===w.sourceId),example=w.examples[0],quiz=meaningQuiz(w,words);
 const note=w.status==='example'?'Thẻ có nghĩa và một câu ví dụ. Chưa có bài giảng đầy đủ về cấu trúc, đối chiếu và bẫy.':'Thẻ tra cứu nghĩa. Chưa có câu ví dụ hoặc bài giảng cách dùng; không coi việc nhớ nghĩa là đã dùng thành thạo.';
 if(stage===0)return `<p class="course-word-source">HSK ${w.level} · Mục ${w.sourceIndex} · ${statusLabels[w.status]}</p><section class="intro-word"><h3>Giới thiệu từ mới</h3>${w.intro.map((x,i)=>`${i===1?'<details><summary>Cách đọc khác · trong phần giới thiệu</summary>':''}<p class="intro-reading">${hanzi(w.hanzi)} — <span class="pinyin">${esc(x.pinyin)}</span> — <b class="intro-meaning-main">${richWords(x.meaning)}</b></p>${x.sourcePinyin?`<details class="source-reading"><summary>Cách ghi ở nguồn Hanzii</summary><p class="intro-reading">${esc(x.sourcePinyin)}</p><p class="muted">Bài dùng cách đọc đã đối chiếu với đề cương. Khác biệt có thể liên quan thanh nhẹ, biến điệu hoặc cách ghi.</p></details>`:''}${i>0&&i===w.intro.length-1?'</details>':''}`).join('')}${renderHanVietBlock(w.hanzi)}<button class="soft" data-say="${esc(w.audioText||w.hanzi)}">◖ Nghe ${w.audioText?'cụm gợi cách đọc':'từ'}</button></section>${example?`<h3>Trong một tình huống</h3>${sentence(example)}`:''}${renderShapeCompare(w)}<details><summary>Phạm vi nội dung và nguồn</summary><p>${note}</p><p>Nghĩa Việt: ${w.meaningOrigin==='cvdict'?'CVDICT · CC BY-SA 4.0, thẻ tham khảo chưa rà soát từng nghĩa':'app biên soạn'}. Câu ví dụ, nếu có, do app biên soạn. Câu có thể dùng từ hoặc ngữ pháp ngoài bài; bản này chưa chú giải từng phần vượt cấp.</p><a href="${esc(w.membershipUrl)}" target="_blank" rel="noopener">Bộ từ Hanzii · thứ tự nguồn ${w.sourceIndex} ↗</a></details>`;
 if(stage===3)return `<h3>Tự nhớ nghĩa</h3><div class="practice-tabs"><button class="${quizMode==='choice'?'active':''}" data-mode="choice">Nhìn chữ</button><button class="${quizMode==='listen'?'active':''}" data-mode="listen">Nghe</button></div>${quizMode==='listen'?`<p>Nghe ${example?'câu':'từ'}, tự nhớ nghĩa trước khi mở đáp án.</p><button class="primary" data-action="listen">◖ Phát ${example?'câu':'từ'}</button><p id="listenStatus" class="muted">Giọng đọc của thiết bị.</p><button class="soft" data-action="listenReveal">${listenShown?'Ẩn':'Xem'} chữ và nghĩa</button>${listenShown?`<div class="feedback">${example?sentence(example):`<p>${hanzi(w.hanzi)} — ${esc(w.meaning)}</p>`}</div>`:''}`:`<p>${esc(quiz.question)}</p><div class="answers">${quiz.choices.map((c,i)=>`<button data-answer="${i}" ${chosen!==null?'disabled':''} class="${chosen!==null&&i===quiz.answer?'correct':chosen===i?'incorrect':''}">${esc(c)}</button>`).join('')}</div>${chosen!==null?`<div class="feedback" role="status"><b>${chosen===quiz.answer?'Đúng.':'Hãy thử nhớ lại.'}</b><p>${esc(quiz.explain)}</p></div><button class="soft" data-action="retryQuiz">Thử lại</button>`:''}`}<p class="muted">${note}</p>`;
 return `<h3>Bạn còn nhớ nghĩa chính không?</h3><p>Nhìn chữ, tự đọc và nhớ nghĩa trước khi xem gợi ý.</p><div class="recall-word">${hanzi(w.hanzi)}</div><button class="soft" data-action="revealReview">${revealed?'Ẩn gợi ý':'Xem nghĩa'}</button>${revealed?`<div class="feedback"><b>${esc(w.meaning)}</b>${example?sentence(example):''}</div>`:''}<div class="grade-buttons"><button data-grade="again">Quên<small>10 phút</small></button><button data-grade="hard">Còn khó<small>1 ngày</small></button><button data-grade="good">Nhớ nghĩa<small>${intervals[Math.min(progress.card(w.id).step,4)]} ngày</small></button></div><p class="muted">Bạn có thể chọn mức nhớ ngay, không bắt buộc mở gợi ý. Đánh giá này hẹn ôn nghĩa, không chứng nhận đã biết dùng từ. ${note}</p>`;
}
function renderStage(){const w=selected;if(auditLesson(w).ready&&(stage<3||(w.lesson.version===2&&stage===3)))return renderStandardLesson(w,{stage,view:lessonView,usageIndex,exampleIndex:standardExampleIndex,trapIndex,checkState,esc,hanzi:hanziWords,rich:richWords,pinyinShown,py:pinyinOf,shapeHTML:stage===2?renderShapeCompare(w):'',nearHTML:stage===2?renderNearCompare(w):'',hvHTML:stage===0?renderHanVietBlock(w.hanzi):''});if(!['deep','editing'].includes(w.status))return renderFoundation(w);
 if(stage===0)return `<p class="course-word-source">HSK ${w.level} · Mục ${w.sourceIndex} · ${statusLabels[w.status]}</p><span class="eyebrow">01 / HIỂU NGHĨA CHÍNH</span><section class="intro-word"><h3>Giới thiệu từ mới</h3>${w.intro.map((x,i)=>`${i===1?'<details class="other-readings"><summary>Cách đọc khác · trong phần giới thiệu</summary>':''}<p class="intro-reading">${hanzi(w.hanzi)} — <span class="pinyin">${esc(x.pinyin)}</span> — <b class="intro-meaning-main">${richWords(x.meaning)}</b></p>${x.sourcePinyin?`<details class="source-reading"><summary>Cách ghi ở nguồn Hanzii</summary><p class="intro-reading">${esc(x.sourcePinyin)}</p><p class="muted">Bài dùng cách đọc đã đối chiếu với đề cương. Khác biệt có thể liên quan thanh nhẹ, biến điệu hoặc cách ghi.</p></details>`:''}${i>0&&i===w.intro.length-1?'</details>':''}`).join('')}${renderHanVietBlock(w.hanzi)}<div class="audio-row"><button class="soft" data-say="${w.hanzi}">◖ Nghe từ trong bài</button><button class="soft" data-say="${w.examples[0].zh}">Nghe trong câu</button></div><p class="muted">Cách đọc đã đối chiếu với đề cương chính thức khi có dữ liệu tương ứng.</p></section><h3>Hình dung tình huống</h3><p>${richWords(w.scene)}</p><div class="callout">${richWords(w.when)}</div><details><summary>Học thêm · ${w.more.length} mục</summary>${w.more.map(m=>`<h4>${esc(m.title)}</h4><p>${richWords(m.text)}</p>`).join('')}</details>`;
 if(stage===1){const ex=w.examples[exampleIndex];return `<span class="eyebrow">02 / GHÉP CÂU</span><h3>Từ đứng ở đâu?</h3><p class="pattern">${richWords(w.pattern)}</p><ul>${w.phrases.map(x=>`<li>${richWords(x)}</li>`).join('')}</ul><div class="example-card">${sentence(ex)}<div class="card-pager"><button class="soft" data-example="-1" ${exampleIndex===0?'disabled':''} aria-label="Ví dụ trước">←</button><span>Ví dụ ${exampleIndex+1}/${w.examples.length}</span><button class="soft" data-example="1" ${exampleIndex===w.examples.length-1?'disabled':''} aria-label="Ví dụ tiếp">→</button></div></div>${w.forms.length?`<details><summary>Phủ định và câu hỏi</summary>${w.forms.map(s=>`<div class="form-example">${sentence(s)}</div>`).join('')}</details>`:''}`}
 if(stage===2)return `<span class="eyebrow">03 / PHÂN BIỆT</span><div class="trap"><h3>Bẫy thường gặp</h3><p>${richWords(w.trap)}</p></div>${renderShapeCompare(w)}${renderNearCompare(w)}${w.recognize?`<p class="muted">${richWords(w.recognize)}</p>`:''}`;
 if(stage===3)return practiceHTML();
 return `<span class="eyebrow">05 / TỰ NHỚ VÀ HẸN ÔN</span><h3>Bạn dùng được từ này chưa?</h3><p>Nhìn chữ, tự đọc và nói một câu của bạn trước khi mở gợi ý.</p><div class="recall-word">${hanzi(w.hanzi)}</div><button class="soft" data-action="revealReview">${revealed?'Ẩn gợi ý':'Hiện gợi ý'}</button>${revealed?`<div class="feedback"><b>${esc(w.meaning)}</b><p>${esc(w.task)}</p>${sentence({zh:w.model,vi:'Một câu tham khảo; không phải đáp án duy nhất.'})}</div>`:''}<div class="grade-buttons"><button data-grade="again">Quên<small>10 phút</small></button><button data-grade="hard">Còn khó<small>1 ngày</small></button><button data-grade="good">Đã nhớ<small>${intervals[Math.min(progress.card(w.id).step,4)]} ngày</small></button></div><p class="muted">Bạn có thể chọn mức nhớ ngay, không bắt buộc mở gợi ý. Chỉ đánh dấu đã học khi bạn chọn một mức nhớ. “Từ tiếp theo” chỉ chuyển bài. Lịch gợi ý: 1, 3, 7, 14, 30 ngày.</p>`;
}
function practiceHTML(){const w=selected;return `<span class="eyebrow">04 / THỬ DÙNG</span><div class="practice-tabs" role="group" aria-label="Loại bài luyện"><button class="${quizMode==='choice'?'active':''}" data-mode="choice">Chọn câu</button><button class="${quizMode==='listen'?'active':''}" data-mode="listen">Nghe</button><button class="${quizMode==='self'?'active':''}" data-mode="self">Tự nói / viết</button></div>${quizMode==='choice'?`<h3>${esc(w.quiz.question)}</h3><div class="answers">${w.quiz.choices.map((x,i)=>`<button data-answer="${i}" ${chosen!==null?'disabled':''} class="${chosen!==null&&i===w.quiz.answer?'correct':chosen===i?'incorrect':''}">${esc(x)}</button>`).join('')}</div>${chosen!==null?`<div class="feedback" role="status"><b>${chosen===w.quiz.answer?'Đúng trong tình huống này.':'Hãy nhìn lại sự khác biệt.'}</b><p>${richWords(w.quiz.explain)}</p><p>Đáp án: ${esc(w.quiz.choices[w.quiz.answer])}</p></div><button class="soft" data-action="retryQuiz">Thử lại</button>`:''}`:quizMode==='listen'?`<h3>Nghe một câu, nhớ ý chính</h3><p>Chưa nhìn chữ: thử nhắc lại và nói nghĩa bằng tiếng Việt.</p><div class="listen-symbol" aria-hidden="true">◖</div><div class="audio-row"><button class="primary" data-action="listen">Phát câu</button><button class="soft" data-action="listenSlow">Nghe chậm</button></div><p id="listenStatus" class="muted">${heard?'Đã phát xong. Hãy tự nhớ trước khi xem.':'Giọng đọc zh-CN của thiết bị. Nếu chưa nghe được, kiểm tra giọng đọc trước.'}</p><button class="soft" data-action="listenReveal">${listenShown?'Ẩn câu và nghĩa':'Xem câu và nghĩa'}</button>${listenShown?`<div class="feedback">${sentence(w.examples[0])}</div>`:''}`:`<h3>${esc(w.task)}</h3><p>Hãy nói thành tiếng hoặc viết một câu trước khi mở gợi ý.</p><label for="selfAnswer">Câu của bạn (không lưu khi tải lại trang)</label><textarea id="selfAnswer" rows="3" placeholder="Viết bằng chữ Hán…">${esc(drafts.get(w.id)||'')}</textarea><button class="soft" data-action="selfReveal">${revealed?'Ẩn câu tham khảo':'Hiện câu tham khảo'}</button><div id="selfFeedback" ${revealed?'':'hidden'} class="feedback"><p lang="zh-CN">${hanziWords(w.model)}</p><p>Đây là một cách trả lời. App chưa tự chấm câu tự viết.</p><ul><li>Câu có đúng ý của tình huống không?</li><li>Từ mục tiêu đứng đúng vị trí chưa?</li><li>Cách ghép có giống mẫu đã học không?</li></ul><p>Khác câu mẫu chưa có nghĩa là sai. Cần phân biệt sai cấu trúc, khác nghĩa, thiếu ngữ cảnh và cách nói vẫn chấp nhận.</p></div>`}`;}
function redrawBody(){stop();closeWz();$('#lessonBody').innerHTML=compareBackBar()+coverageNotice(selected)+renderStage()}
function nextWord(){if(pos<session.length-1){openWord(session[pos+1],{queue:session,review:isReview,stage:isReview?4:0})}else{stop();content.innerHTML=`<section class="completion"><span class="complete-glyph">好</span><h2>Đã đi hết lượt này.</h2><p>Những từ đã tự đánh giá được lưu vào lịch ôn. Từ bỏ qua chưa tự đánh dấu đã học.</p><button class="primary" data-action="practiceSession">◇ Thực hành hội thoại bài vừa học</button><button class="soft" data-action="handsfreeSession">◖ Nghe rảnh tay bài vừa học</button><button class="soft" data-action="close">Về danh sách</button></section>`;}}
function closeWord(render=true){stop();closeWz();compareStack=[];dialog.close();document.body.classList.remove('word-open');if(render){if(routeName==='words')home();else if(routeName==='review')review();updateDue()}if(returnFocus?.isConnected)returnFocus.focus()}
function exportProgress(){const blob=new Blob([JSON.stringify(progress.state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='hanzi-viet-tu-vung-tien-do.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function importFile(e){const file=e.target.files[0];if(!file)return;try{if(file.size>5000000)throw Error('Bản sao phải nhỏ hơn 5 MB.');const s=JSON.parse(await file.text());if(!confirm('Thay tiến độ từ vựng hiện tại bằng bản sao này?'))return;progress.replace(s);notify('Đã nhập tiến độ từ vựng.');route()}catch(err){notify(err.message||'Không đọc được file.')}finally{e.target.value=''}}
document.addEventListener('input',e=>{if(e.target.dataset.v2Draft&&selected)checkState.set(selected.id+':draft:'+e.target.dataset.v2Draft,e.target.value);if(e.target.id==='selfAnswer'&&selected)drafts.set(selected.id,e.target.value)});
document.addEventListener('click',e=>{
 const button=e.target.closest('button');if(!button||button.disabled||!dataset)return;const d=button.dataset;
 if(d.compareOpen){if(selected)compareStack.push({id:selected.id,hanzi:selected.hanzi,stage});openWord(d.compareOpen,{stage:0,keepCompare:true});return}
 if(d.compareBack){const prev=compareStack.pop();if(prev)openWord(prev.id,{stage:prev.stage,keepCompare:true});return}
 if(d.auditPage){auditPage+=Number(d.auditPage);renderAuditList();return}
 if(d.v2Hint){const key=selected.id+':hint:'+d.v2Hint;checkState.set(key,Math.min(3,(checkState.get(key)||0)+1));redrawBody();return}
 if(d.v2Unlock){checkState.set(selected.id+':self-unlocked',true);redrawBody();return}
 if(d.lessonView){lessonView=d.lessonView;redrawBody();return}
 if(d.lessonPage){const key=d.lessonPage,total=key==='usage'?selected.lesson.usages.length:key==='example'?selected.lesson.examples.length:tierSplit(selected).tier1Traps.length,delta=Number(d.delta);if(key==='usage')usageIndex=Math.max(0,Math.min(total-1,usageIndex+delta));else if(key==='example')standardExampleIndex=Math.max(0,Math.min(total-1,standardExampleIndex+delta));else trapIndex=Math.max(0,Math.min(total-1,trapIndex+delta));redrawBody();return}
 if(d.lessonStop){stop();return}
 if(d.lessonAudio){playLessonSegments(lessonAudio(selected,d.lessonAudio,Number(d.lessonIndex||0)));return}
 if(d.standardCheck){checkState.set(selected.id+':'+d.standardCheck,Number(d.checkChoice));redrawBody();return}
 if(d.revealCheck){checkState.set(selected.id+':'+d.revealCheck,'requested');redrawBody();return}
 if(d.checkQuestionAudio){playLessonSegments(checkAudio(selected,d.checkQuestionAudio,'question'));return}
 if(d.checkAnswerAudio){playLessonSegments(checkAudio(selected,d.checkAnswerAudio,'answer',{revealed:checkState.has(selected.id+':'+d.checkAnswerAudio)}));return}

 if(d.level){courseLevel=Number(d.level);lessonPage=0;query='';filter='all';try{storage.setItem('hanzi-course-level-v7',String(courseLevel))}catch{}home();return}
 if(d.start){const target=words.find(w=>w.id===d.start);if(target&&target.level!==courseLevel){courseLevel=target.level;query='';filter='all';lessonPage=0}if(d.resume){const i=coursePages(dataset,filtered()).findIndex(l=>l.wordIds.includes(d.start));if(i>=0)lessonPage=i}const resume=d.resume&&progress.state.last?.id===d.start?progress.state.last.stage:0;openWord(d.start,{stage:resume});return}
 if(d.filter){filter=d.filter;lessonPage=0;home();return}
 if(d.lesson){lessonPage+=Number(d.lesson);renderList();return}
 if(d.player){handlePlayer(d.player);return}
 if(d.say){speak(d.say,!!d.slow);return}
 if(d.step!==undefined){stage=Number(d.step);revealed=false;drawWord();$('#vstep-'+stage).focus();return}
 if(d.example){exampleIndex=Math.max(0,Math.min(selected.examples.length-1,exampleIndex+Number(d.example)));redrawBody();return}
 if(d.mode){quizMode=d.mode;revealed=false;listenShown=false;drawWord();return}
 if(d.answer!==undefined){if(e.target.closest('a'))return;chosen=Number(d.answer);redrawBody();return}
 if(d.grade){progress.grade(selected.id,d.grade);notify('Đã lưu '+selected.hanzi+' · '+(d.grade==='again'?'Ôn lại sau 10 phút':d.grade==='hard'?'Ôn lại sau 1 ngày':'Đã cập nhật lịch ôn'));updateDue();nextWord();return}
 switch(d.action){case'podcastReady':audioOptions.scope='ready';$('#audioScope').value='ready';$('#audioLessonRow').hidden=true;$('#audioRangeRow').hidden=true;loadAudioPlan();break;case'audit':location.hash='audit';break;case'retryPractice':practiceView();break;case'practiceLesson':openPractice(lessonWords().map(w=>w.id));break;case'practiceSession':openPractice(session);break;case'handsfree':openHandsfree(lessonWords());break;case'handsfreeSession':openHandsfree(session.map(id=>words.find(w=>w.id===id)).filter(Boolean));break;case'studyLesson':{const list=lessonWords();if(list.length)openWord(list[0].id,{queue:list.map(w=>w.id)});break}case'close':closeWord();break;case'next':if(stage<4){stage=moveStep(selected,stage,1);revealed=false;drawWord()}else nextWord();break;case'back':if(stage>0){stage=moveStep(selected,stage,-1);revealed=false;drawWord()}else if(pos>0)openWord(session[pos-1],{queue:session,review:isReview});break;case'skip':nextWord();break;case'favorite':progress.favorite(selected.id);button.textContent=progress.card(selected.id).favorite?'★':'☆';button.setAttribute('aria-pressed',progress.card(selected.id).favorite);button.setAttribute('aria-label',progress.card(selected.id).favorite?'Bỏ yêu thích':'Yêu thích');break;case'retryQuiz':chosen=null;redrawBody();break;case'togglePinyin':pinyinShown=!pinyinShown;try{storage.setItem('hanzi-viet-pinyin-v1',pinyinShown?'1':'0')}catch{}drawWord();break;case'listen':speak(selected.examples[0]?.zh||selected.audioText||selected.hanzi);break;case'listenSlow':speak(selected.examples[0]?.zh||selected.audioText||selected.hanzi,true);break;case'listenReveal':listenShown=!listenShown;drawWord();break;case'selfReveal':revealed=!revealed;$('#selfFeedback').hidden=!revealed;button.textContent=revealed?'Ẩn câu tham khảo':'Hiện câu tham khảo';break;case'revealReview':revealed=!revealed;redrawBody();break;case'reviewDue':{const list=progress.due(words);if(list.length)openWord(list[0].id,{queue:list.map(w=>w.id),review:true,stage:4});else review();break}case'practiceLearned':{const list=words.filter(w=>progress.card(w.id).learned);if(!list.length){notify('Chưa có từ đã học. Hãy tự đánh giá ở bước Ôn trước.');break}openWord(list[0].id,{queue:list.map(w=>w.id),review:true,stage:4});break}case'refresh':route();break;case'export':exportProgress();break;case'import':$('#vocabImport').click();break;}
});
dialog.addEventListener('cancel',e=>{e.preventDefault();closeWord()});
dialog.addEventListener('keydown',e=>{if(!e.target.closest('[data-step]')||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const steps=studySteps(selected);stage=e.key==='Home'?steps[0]:e.key==='End'?steps.at(-1):steps[(steps.indexOf(stage)+(e.key==='ArrowRight'?1:-1)+steps.length)%steps.length];revealed=false;drawWord();$('#vstep-'+stage).focus()});
window.addEventListener('hashchange',()=>dataset&&route());window.addEventListener('pagehide',()=>{stop();releaseWake()});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')keepAwake()});
function openPractice(ids){practiceIds=[...ids];if(dialog.open)closeWord(false);if(location.hash==='#practice')route();else location.hash='practice'}
async function practiceView(){
 const token=++practiceSerial;
 const pilotHere=!!(listeningPilot&&lpIsPilotIds(practiceIds));
 let samplesRoot=main;
 if(pilotHere){
  lpYt=null;lpYtReady=false;lpYtPlaying=false;lpYtSub=false;
  main.innerHTML=practicePilotHTML();
  lpRenderState();lpEnsureYt();
  try{const u=new URL(location.href);u.searchParams.set('practice',listeningPilot.lesson.anchorWordId);history.replaceState(null,'',u.pathname+u.search+u.hash)}catch{}
  samplesRoot=$('#practiceSamples');
 }else{
  main.innerHTML='<section class="panel"><h1>Đang mở hội thoại…</h1><p>Chuẩn bị tình huống, lời thoại và phần thực hành.</p></section>';
  try{const u=new URL(location.href);if(u.searchParams.has('practice')){u.searchParams.delete('practice');history.replaceState(null,'',u.pathname+u.search+u.hash)}}catch{}
 }
 try{const module=await import('./conversation.js?v=8.1.0');const params=new URLSearchParams(location.search);const controller=await module.mountConversations(samplesRoot,{words,lessonIds:practiceIds,notify,stopOthers:()=>{player.stop();oneShot.stop()},isActive:()=>routeName==='practice'&&token===practiceSerial,initialId:params.get('conversation'),initialTurn:Number(params.get('turn')||0),wzHTML:text=>hanziWords(text)});if(routeName==='practice'&&token===practiceSerial)conversationController=controller;else controller.destroy()}
 catch(e){if(routeName==='practice'&&token===practiceSerial)main.innerHTML=`<section class="panel"><h1>Chưa mở được hội thoại</h1><p>${esc(e.message)}</p><p>Kiểm tra js/conversation.js và data/vocabulary/conversations-demo.json.</p><button class="soft" data-action="retryPractice">Thử lại</button></section>`;else if(pilotHere)samplesRoot.innerHTML='<p class="callout">Chưa mở được khu hội thoại mẫu. Phần nghe–nói theo bài ở trên vẫn dùng được.</p>'}
}

let selectedAudioIds=[];let vocabAudioManifest=null,mp3Rate=1;
function audioWords(){if(audioOptions.scope==='selection')return selectedAudioIds.map(id=>words.find(w=>w.id===id)).filter(Boolean);if(audioOptions.scope==='lesson')return(dataset.lessons[audioOptions.lesson]?.wordIds||[]).map(id=>words.find(w=>w.id===id)).filter(Boolean);return selectAudioWords(words,audioOptions,id=>progress.card(id))}
function openHandsfree(list){selectedAudioIds=list.map(w=>w.id);audioOptions.scope='selection';if(dialog.open)closeWord(false);if(location.hash==='#audio')route();else location.hash='audio'}
function pauseMp3(){const a=document.querySelector('#mp3Audio');if(a&&!a.paused)a.pause()}
function currentMp3Entry(){if(!vocabAudioManifest||!dataset)return null;let lesson=null;if(audioOptions.scope==='lesson')lesson=dataset.lessons[audioOptions.lesson]||null;else if(audioOptions.scope==='selection'){const ids=new Set(selectedAudioIds);lesson=dataset.lessons.find(l=>l.wordIds.length===ids.size&&l.wordIds.every(id=>ids.has(id)))||null}if(!lesson)return null;return (vocabAudioManifest.groups||[]).find(g=>g.group_id===lesson.id&&g.status==='ready'&&g.file)||null}
function updateMp3Panel(){const panel=$('#mp3Panel');if(!panel)return;const entry=currentMp3Entry();if(!entry){panel.hidden=true;pauseMp3();return}panel.hidden=false;$('#mp3Title').textContent=entry.title||entry.group_id;$('#mp3Meta').textContent=(entry.words?entry.words+' từ · ':'')+'Bản thu giọng thật cho cả bài, nghe liên tục.';const a=$('#mp3Audio');if(a){const src='./'+entry.file;if(a.getAttribute('src')!==src){a.setAttribute('src',src);a.load()}a.playbackRate=mp3Rate}}
function audioView(){
 const lessons=dataset.lessons;
 main.innerHTML=`<section class="audio-heading"><span class="eyebrow">NGHE RẢNH TAY</span><h1>Chọn nhịp nghe của bạn.</h1><p>Tự chuyển từ và câu. Không cần dừng để làm bài tập.</p></section><div class="audio-mode-grid" role="radiogroup" aria-label="Chế độ nghe">${audioModes.map((m,i)=>`<label class="mode-card ${audioOptions.mode===m.id?'selected':''}"><input type="radio" name="audioMode" value="${m.id}" ${audioOptions.mode===m.id?'checked':''}><span class="mode-icon">${m.icon}</span><b>${i+1} · ${m.title}</b><small>${m.description}</small></label>`).join('')}</div><section class="audio-scope panel"><h2>Phạm vi nghe</h2><label for="audioScope">Chọn các từ</label><select id="audioScope">${selectedAudioIds.length?'<option value="selection">Bài / nhóm vừa chọn</option>':''}<option value="ready">Chỉ bài học đầy đủ</option><option value="lesson">Một bài 24 từ</option><option value="all">Cả ${words.length.toLocaleString('vi-VN')} mục từ · HSK 1–3</option><option value="favorite">Chỉ từ yêu thích</option><option value="new">Chỉ từ chưa học</option><option value="learned">Chỉ từ đã học</option><option value="range">Từ số… đến số…</option></select><div id="audioLessonRow" class="scope-extra" ${audioOptions.scope==='lesson'?'':'hidden'}><label for="audioLesson">Bài muốn nghe</label><select id="audioLesson">${lessons.map((l,i)=>`<option value="${i}">${esc(l.title)} · ${l.wordIds.length}/24 từ</option>`).join('')}</select></div><div id="audioRangeRow" class="scope-extra range-inputs" ${audioOptions.scope==='range'?'':'hidden'}><label>Từ số<input id="audioFrom" type="number" min="1" max="${words.length}" value="${audioOptions.from}"></label><label>Đến số<input id="audioTo" type="number" min="1" max="${words.length}" value="${audioOptions.to}"></label></div><p id="audioCount" class="scope-count"></p><button id="podcastReady" class="soft" data-action="podcastReady" hidden>Nghe các mục đủ mẫu hiện có</button></section><section id="mp3Panel" class="panel mp3-panel" hidden><span class="eyebrow">BẢN THU GIỌNG THẬT</span><h2 id="mp3Title">Bản thu sẵn</h2><p id="mp3Meta" class="muted"></p><audio id="mp3Audio" controls preload="none"></audio><div class="mp3-rates" role="group" aria-label="Tốc độ phát bản thu"><span>Tốc độ</span><button type="button" class="soft" data-mp3-rate="0.75">0.75×</button><button type="button" class="soft active" data-mp3-rate="1">1×</button><button type="button" class="soft" data-mp3-rate="1.25">1.25×</button></div><p class="muted">Bài này đã có bản thu sẵn: nghe liên tục cả bài, không cần chạm màn hình. Trình đọc giọng máy ở dưới vẫn dùng được nếu bạn muốn đổi nhịp nghe.</p></section><section class="player-panel" aria-label="Trình phát nghe rảnh tay"><div class="player-meta"><span id="playerState" role="status" aria-live="polite">Sẵn sàng</span><span id="playerCount"></span></div><div class="player-toggles" role="group" aria-label="Hiện thêm khi nghe"><button type="button" class="player-toggle" data-audio-display="wordPinyin" aria-pressed="false">Pinyin từ</button><button type="button" class="player-toggle" data-audio-display="example" aria-pressed="false">Câu ví dụ</button><button type="button" class="player-toggle" data-audio-display="examplePinyin" aria-pressed="false">Pinyin câu</button></div><p id="playerWordPinyin" class="player-word-pinyin" hidden></p><div id="playerWord" class="player-word" lang="zh-CN">◖</div><p id="playerSegment" class="player-segment">Chọn chế độ, rồi bấm Bắt đầu nghe.</p><p id="playerExample" class="player-example" lang="zh-CN" hidden></p><p id="playerExamplePinyin" class="player-example-pinyin" hidden></p><p id="playerText" class="player-text"></p><progress id="audioProgress" value="0" max="1" aria-label="Tiến độ phát"></progress><div class="player-controls"><button class="soft" data-player="previous" aria-label="Nghe từ trước">←</button><button class="primary" id="audioPlay" data-player="play">Bắt đầu nghe</button><button class="soft" data-player="next" aria-label="Nghe từ tiếp">→</button><button class="soft" data-player="stop" aria-label="Dừng và về đầu">■</button></div><label class="rate-label" for="audioRate">Tốc độ <output id="rateValue">${audioOptions.rate.toFixed(2)}×</output></label><input id="audioRate" type="range" min="0.5" max="1.5" step="0.05" value="${audioOptions.rate}"><div class="player-options"><label><input id="audioRepeat" type="checkbox" ${audioOptions.repeat?'checked':''}> Lặp lại phạm vi</label><label><input id="audioAwake" type="checkbox" ${audioOptions.awake?'checked':''}> Giữ màn hình sáng</label></div><p id="wakeStatus" class="muted"></p><p class="audio-caveat">Giọng đọc trên thiết bị: Trung phổ thông và tiếng Việt. Khi khóa màn hình hoặc đổi ứng dụng, trình duyệt có thể ngắt tiếng. “Giữ màn hình sáng” hoạt động khi thiết bị hỗ trợ.</p></section><section class="panel voice-check"><h2>Giọng đọc · Bản sửa 5.1</h2><p id="voiceStatus">Đang kiểm tra giọng đọc…</p><div class="voice-selectors"><label for="zhVoice">Giọng Trung phổ thông</label><select id="zhVoice"></select><label for="viVoice">Giọng tiếng Việt</label><select id="viVoice"></select></div><p id="voiceTestStatus" role="status" class="muted">Bấm từng nút để kiểm tra âm thanh thực tế.</p><div class="button-row"><button class="soft" data-player="testZh">Thử giọng Trung</button><button class="soft" data-player="testVi">Thử giọng Việt</button></div><p>Ôn nhanh đọc từ và nghĩa. Ngấm ngữ cảnh thêm giải thích ngắn và ví dụ. Podcast chỉ phát mục đủ mẫu mới: phần nghĩa, cách dùng, ví dụ, bẫy và hướng dẫn đọc. Câu hỏi và lời giải được mở riêng. Tắm ngôn ngữ chỉ phát chữ Hán.</p><p>Tạm dừng sẽ dừng đoạn hiện tại; Tiếp tục đọc lại đầu đoạn đó để tránh bỏ mất lời. Thay tốc độ khi đang nghe cũng đọc lại đoạn hiện tại. Đổi chế độ hoặc phạm vi sẽ dừng và về đầu.</p><p>Nghe không tự đánh dấu đã học. Hãy tự đánh giá trong bài học để tạo lịch ôn.</p><details><summary>Nếu điện thoại chưa phát được tiếng</summary><ol><li>Mở trang trực tiếp bằng Chrome.</li><li>Vào Cài đặt điện thoại, tìm “Chuyển văn bản thành giọng nói” hoặc “Text-to-speech”.</li><li>Chọn bộ đọc Google nếu có; mở cài đặt bộ đọc và cài dữ liệu tiếng Trung (Trung Quốc) và tiếng Việt.</li><li>Trở lại Chrome, tải lại trang rồi thử từng giọng.</li></ol><p><a href="https://support.google.com/accessibility/android/answer/6006983?hl=vi" target="_blank" rel="noopener">Hướng dẫn cài giọng của Google ↗</a></p><p>Nếu còn lỗi, gửi lại dòng có [Mã: …] trong app. Không cần xóa tiến độ.</p></details></section>`;
 $('#audioScope').value=audioOptions.scope;$('#audioLesson').value=audioOptions.lesson;
 document.querySelectorAll('[name="audioMode"]').forEach(input=>input.addEventListener('change',()=>{audioOptions.mode=input.value;document.querySelectorAll('.mode-card').forEach(label=>label.classList.toggle('selected',label.contains(input)));loadAudioPlan()}));
 $('#audioScope').addEventListener('change',e=>{audioOptions.scope=e.target.value;$('#audioLessonRow').hidden=audioOptions.scope!=='lesson';$('#audioRangeRow').hidden=audioOptions.scope!=='range';loadAudioPlan()});
 $('#audioLesson').addEventListener('change',e=>{audioOptions.lesson=Number(e.target.value);loadAudioPlan()});
 for(const [id,key] of [['audioFrom','from'],['audioTo','to']])$('#'+id).addEventListener('input',e=>{audioOptions[key]=Number(e.target.value);loadAudioPlan()});
 $('#audioRate').addEventListener('input',e=>{audioOptions.rate=Number(e.target.value);$('#rateValue').value=audioOptions.rate.toFixed(2)+'×';player.setRate(audioOptions.rate)});
 $('#audioRepeat').addEventListener('change',e=>{audioOptions.repeat=e.target.checked;player.setRepeat(audioOptions.repeat)});
 $('#audioAwake').addEventListener('change',e=>{audioOptions.awake=e.target.checked;if(audioOptions.awake)keepAwake();else releaseWake()});
 document.querySelectorAll('[data-audio-display]').forEach(b=>b.addEventListener('click',()=>{const key=b.dataset.audioDisplay;audioDisplay[key]=!audioDisplay[key];saveAudioDisplay();renderAudioDisplay(player.state)}));
 document.querySelectorAll('[data-mp3-rate]').forEach(b=>b.addEventListener('click',()=>{mp3Rate=Number(b.dataset.mp3Rate);const a=$('#mp3Audio');if(a)a.playbackRate=mp3Rate;document.querySelectorAll('[data-mp3-rate]').forEach(x=>x.classList.toggle('active',x===b))}));
 const mp3El=$('#mp3Audio');if(mp3El)mp3El.addEventListener('play',()=>{player.stop();oneShot.stop()});
 loadAudioPlan();showVoices();renderAudioDisplay(player.state);
}
function loadAudioPlan(){
 let valid=true;if(audioOptions.scope==='range')valid=Number.isInteger(audioOptions.from)&&Number.isInteger(audioOptions.to)&&audioOptions.from>=1&&audioOptions.to<=words.length&&audioOptions.to>=audioOptions.from;
 const list=valid?audioWords():[];const plan=buildPlaylist(list,audioOptions.mode);
 // Display anchor: the example sentence shown for each queue position is the latest
 // example segment reached for that word (Vietnamese fragments inherit it), or the
 // word's first example before its example phase starts. Pinyin prefers the authored
 // example pinyin and falls back to the verified dictionary pipeline.
 planExamples=[];{const byId=new Map(words.map(w=>[w.id,w])),anchor=new Map();for(const item of plan){const w=byId.get(item.wordId),exs=w?.examples||[];let ex=null;const m=/^(?:Ví dụ|Câu ví dụ) (\d+)$/.exec(item.label||'');if(m)ex=exs[Number(m[1])-1]||null;if(!ex&&item.lang==='zh-CN')ex=exs.find(e=>e.zh===item.text)||exs.find(e=>item.text.includes(e.zh))||null;if(ex)anchor.set(item.wordId,ex);const use=anchor.get(item.wordId)||exs[0]||null;planExamples.push(use?{zh:use.zh,pinyin:use.pinyin||pinyinOf(use.zh)}:null)}}
 player.load(plan);player.setRate(audioOptions.rate);player.setRepeat(audioOptions.repeat);
 if($('#audioCount'))$('#audioCount').textContent=!valid?'Nhập số đầu và cuối trong khoảng 1–'+words.length+', số đầu không lớn hơn số cuối.':list.length?list.length+' từ · '+plan.length+' đoạn đọc · '+audioModes.find(m=>m.id===audioOptions.mode).title:'Phạm vi chưa có từ. Chọn phạm vi khác hoặc thêm yêu thích / học từ trước.';
 if($('#audioCount')&&list.some(w=>w.status!=='deep'))$('#audioCount').textContent+=' · Thẻ tra cứu chỉ đọc từ và nghĩa; thẻ có ví dụ thêm câu; Podcast đủ phần giảng chỉ ở bài chi tiết.';
 if(audioOptions.mode==='podcast'&&$('#audioCount'))$('#audioCount').textContent=new Set(plan.map(s=>s.wordId)).size+' mục đủ mẫu có lời giảng · '+(list.length-new Set(plan.map(s=>s.wordId)).size)+' mục chưa đủ mẫu được bỏ qua. Có thể chọn phạm vi Chỉ bài học đầy đủ.';
 if($('#podcastReady'))$('#podcastReady').hidden=audioOptions.mode!=='podcast'||list.every(w=>auditLesson(w).ready);
 if($('#audioPlay'))$('#audioPlay').disabled=!plan.length;
 updateMp3Panel();
}
function updatePlayerUI(s){
 const dock=$('#listeningDock');if(dock){dock.hidden=routeName!=='audio'||!['playing','paused'].includes(s.status);if(!dock.hidden){$('#dockWord').textContent=s.item?.word||'';$('#dockPlay').textContent=s.status==='playing'?'Tạm dừng':'Tiếp tục';}}
 if(!$('#playerState'))return;
 const labels={idle:'Sẵn sàng',playing:'Đang phát',paused:'Đã tạm dừng',completed:'Đã nghe hết',error:'Chưa phát được giọng đọc'};
 $('#playerState').textContent=labels[s.status];$('#audioPlay').textContent=s.status==='playing'?'Tạm dừng':s.status==='paused'?'Tiếp tục':s.status==='completed'?'Nghe lại từ đầu':'Bắt đầu nghe';
 const item=s.item;$('#playerWord').textContent=item?.word||'◖';$('#playerCount').textContent=item?'Từ '+(item.wordIndex+1)+'/'+new Set(s.queue.map(x=>x.wordId)).size:'';$('#playerSegment').textContent=item?.label||'Chọn phạm vi để bắt đầu.';$('#playerText').textContent=item?.text||'';$('#audioProgress').max=Math.max(1,s.total);$('#audioProgress').value=s.status==='completed'?s.total:s.index;
 const currentWord=item?.wordIndex||0,lastWord=s.queue.at(-1)?.wordIndex||0;document.querySelector('[data-player="previous"]').disabled=!s.total||currentWord===0;document.querySelector('[data-player="next"]').disabled=!s.total||currentWord===lastWord;
 if(s.status==='error'){$('#playerText').textContent=speechErrorMessage(s.error);}
 renderAudioDisplay(s);
 if($('#wakeStatus'))$('#wakeStatus').textContent=wakeLock?'Đang giữ màn hình sáng.':s.status==='playing'&&audioOptions.awake?'Đang yêu cầu giữ màn hình sáng…':'';
}
function audioWordPinyin(w){if(!w)return '';const ps=[...new Set((w.intro||[]).map(x=>x.pinyin).filter(Boolean))];return ps.length?ps.join(' / '):pinyinOf(w.hanzi)}
function renderAudioDisplay(s){
 const wpEl=$('#playerWordPinyin');if(!wpEl)return;
 const item=s.item,w=item?words.find(x=>x.id===item.wordId):null;
 const wp=audioDisplay.wordPinyin&&w?audioWordPinyin(w):'';
 wpEl.hidden=!wp;wpEl.textContent=wp;
 const ex=item?planExamples[s.index]:null,showEx=!!(audioDisplay.example&&ex);
 const exEl=$('#playerExample');exEl.hidden=!showEx;exEl.textContent=showEx?ex.zh:'';
 const showPy=!!(showEx&&audioDisplay.examplePinyin&&ex.pinyin);
 const pyEl=$('#playerExamplePinyin');pyEl.hidden=!showPy;pyEl.textContent=showPy?ex.pinyin:'';
 document.querySelectorAll('[data-audio-display]').forEach(b=>{const on=!!audioDisplay[b.dataset.audioDisplay];b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
}
function showVoices(){
 if(!$('#voiceStatus'))return;const voices=window.speechSynthesis?.getVoices()||[];
 for(const [id,lang] of [['zhVoice','zh-CN'],['viVoice','vi-VN']]){
  const select=$('#'+id),list=voices.filter(v=>voiceMatches(v,lang));
  select.innerHTML='<option value="">Tự động · để hệ thống chọn theo ngôn ngữ</option>'+list.map(v=>`<option value="${esc(v.voiceURI)}">${esc(v.name)} · ${esc(v.lang)}</option>`).join('');
  select.value=list.some(v=>v.voiceURI===voicePreferences[lang])?voicePreferences[lang]:'';
  select.onchange=()=>{stop();voicePreferences[lang]=select.value;try{storage.setItem('hanzi-viet-voices-v51',JSON.stringify(voicePreferences))}catch{};$('#voiceTestStatus').textContent='Đã đổi giọng. Bấm Thử giọng để kiểm tra.'};
 }
 const zh=voices.filter(v=>voiceMatches(v,'zh-CN')),vi=voices.filter(v=>voiceMatches(v,'vi-VN'));
 $('#voiceStatus').textContent='Trình duyệt đang liệt kê '+zh.length+' giọng Trung phổ thông và '+vi.length+' giọng Việt. Danh sách có thể tải chậm; nếu chưa liệt kê giọng, chế độ Tự động vẫn gửi yêu cầu đúng ngôn ngữ cho hệ thống.';
}
function handlePlayer(action){
 if(action==='play'){oneShot.stop();if(player.state.status==='playing')player.pause();else{player.play();keepAwake()}return}
 if(action==='stop'){stop();return}if(action==='previous'){oneShot.stop();player.moveWord(-1);return}if(action==='next'){oneShot.stop();player.moveWord(1);return}
 if(action==='testZh'||action==='testVi'){const lang=action==='testZh'?'zh-CN':'vi-VN';speak(lang==='zh-CN'?'我想学习汉语。':'Xin chào. Đây là giọng tiếng Việt.',false,lang);}
}
window.speechSynthesis?.addEventListener('voiceschanged',showVoices);
document.addEventListener('change',e=>{const key=e.target.dataset.display;if(!key)return;display[key]=e.target.checked;if(!Object.values(display).some(Boolean)){display[key]=true;e.target.checked=true;notify('Giữ ít nhất một mục hiển thị để chọn được từ.');return}saveDisplay();renderList()});

async function boot(){try{const r=await fetch('./data/vocabulary/hanzii-course.json?v=batch-090');if(!r.ok)throw Error('Thiếu file data/vocabulary/hanzii-course.json.');dataset=validateCourse(await r.json());courseIndex=buildCourseIndex(dataset);try{const pr=await fetch('./data/pinyin-dict.json?v=1');if(pr.ok){wzDict=await pr.json();pinyinOf=createPinyin(wzDict)}}catch{}try{const hvr=await fetch('./data/hanviet-dict.json?v=1');if(hvr.ok){const hvj=await hvr.json();if(hvj&&typeof hvj==='object')hanVietDict=hvj}}catch{}words=dataset.words;try{const or2=await fetch('./data/word-overrides.json?v=1');if(or2.ok){const oj=await or2.json();if(oj&&typeof oj==='object'&&(oj.sentences||oj.words))wzOverrides=oj}}catch{}wordLookup=createWordLookup({courseWords:words,dict:wzDict,overrides:wzOverrides});try{const mr=await fetch('./data/practice/manifest.json?v=1');if(mr.ok){const mj=await mr.json();if(mj&&Array.isArray(mj.lessons))practiceManifest=mj}}catch{}try{const vr=await fetch('./audio/vocab/manifest.json?v=1');if(vr.ok){const vj=await vr.json();if(vj&&Array.isArray(vj.groups))vocabAudioManifest=vj}}catch{}audioOptions.to=words.length;const p=new URLSearchParams(location.search),id=p.get('word');const listenId=p.get('practice')||p.get('listen');if(listenId&&practiceManifest){const e=practiceManifest.lessons.find(x=>x.anchorWordId===listenId||x.key===listenId);const les=(dataset.lessons||[]).find(l=>l.wordIds.includes(listenId));if(e&&les&&les.wordIds[0]===e.key){practiceIds=[...les.wordIds];ensurePractice(e.key);if(!location.hash||location.hash==='#words')location.hash='practice'}}const saved=words.find(w=>w.id===id),step=Number(p.get('step')||0);if(saved)courseLevel=saved.level;route();if(saved){lessonPage=coursePages(dataset,filtered()).findIndex(l=>l.wordIds.includes(saved.id));openWord(saved.id,{stage:step,queue:lessonWords().map(w=>w.id)})}else if(id)notify('Từ được liên kết chưa có trong khóa học.');}catch(err){main.innerHTML=`<section class="panel"><h1>Chưa mở được bài học</h1><p>${esc(err.message)}</p><p>Hãy mở qua địa chỉ GitHub Pages, không mở file HTML trực tiếp.</p><button class="primary" id="retryLoad">Thử lại</button></section>`;$('#retryLoad').onclick=()=>location.reload()}}
boot();

