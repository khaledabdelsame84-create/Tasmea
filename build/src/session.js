/* ================= session engine (ported from v15, generalized) ================= */
const $ = id => document.getElementById(id);
const suraSel = $('sura'), fromInp = $('from'), toInp = $('to');

function suraData(i){ return SET.riwaya==='warsh' ? {n:Q[i].n, name:Q[i].name, a:WARSH[i]} : Q[i]; }
/* «آل عمران» و«سبأ» و«النبأ»: the Uthmani data writes the madda as a combining mark (ا + U+0653) and
   two sura names with the hamza below (سَبَإٍ، النَّبَإِ). The diacritic strip turned the madda into a
   bare alef, so the dropdown read «ال عمران», and «سبإ»/«النبإ» are not how those names are written in
   normal Arabic. The composed alef-with-madda (U+0622) survives the strip, and the two names are
   spelled with the hamza on the alef. The Quran text itself is untouched. */
const SURA_NAME_ALIAS={34:'سَبَأٍ',78:'النَّبَأِ'};
function suraDisplayName(i){ const n=(Q[i]&&Q[i].name)||''; return SURA_NAME_ALIAS[i+1]||n.replace(/\u0627\u0653/g,'\u0622'); }
function sname(i){ return suraDisplayName(i).replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g,'').replace(/ٱ/g,'ا'); }
function p3(n){ return String(n).padStart(3,'0'); }
function hasTimings(){ return SET.riwaya==='hafs' && (RECITERS.hafs.find(r=>r.id===SET.reciterHafs)||{}).timings; }
function timingsFor(suraIdx, ay){ return (TM[suraIdx]||[])[ay-1]; }
/* Where in the ayah's clip this word begins, in milliseconds. The timings and the written ayah
   do not always split into the same number of words, and when they did not, every path fell back
   to 0 — the clip then started at the beginning of the ayah, which is exactly «بيجيب لي من أول
   ما بدأت». Map the word proportionally instead of giving up. */
function wordStartMs(suraIdx, ay, j0, cnt){
  if(!hasTimings())return 0;
  const tm=timingsFor(suraIdx,ay);
  if(!tm||!tm.length)return 0;
  let k=j0;
  if(tm.length!==cnt)k=Math.min(tm.length-1,Math.round(j0*tm.length/Math.max(1,cnt)));
  const v=tm[k];
  return (v===undefined||isNaN(v))?0:Math.max(0,v-120);
}

/* Where the Nth word after this one begins, in ms: the end of a run of complete words. 0 when the
   run would run past the end of the ayah (then the ayah's own end stops the clip) or when there
   are no timings for this riwaya. */
function wordEndMs(suraIdx, ay, j0, cnt, extra){
  if(!hasTimings())return 0;
  const tm=timingsFor(suraIdx,ay);
  if(!tm||!tm.length)return 0;
  const endIdx=j0+(extra||0);
  if(endIdx<0||endIdx>=cnt)return 0;
  let k=endIdx;
  if(tm.length!==cnt)k=Math.min(tm.length-1,Math.round(endIdx*tm.length/Math.max(1,cnt)));
  const v=tm[k];
  return (v===undefined||isNaN(v))?0:Math.max(0,v);
}

/* words: [{t(display), n(norm), ay, sura(0-based)}]; session over a list of (sura, from, to) parts */
let parts=[], words=[], st=null, rec=null, running=false, busy=false, rev=[], errCount=[], segs=[], tent=0,
    showErr=-1, errTimer=null, sdone=0, errWord=false, lastErrIdx=-1;
/* a word that has been shown as recited stays shown for the rest of the session. The recognizer
   rewrites its hypothesis several times a second and every restart begins its speculation again,
   so a class derived only from the current hypothesis flickers: shown, hidden, shown. seen[] is
   the monotonic record the screen is drawn from. Reveal only. */
let seen=[];
/* the furthest word this session has shown, and the last time his own finger scrolled:
   the screen follows the words, but never over his hand. */
let seenMax=-1, userScrollAt=0, progScrollTop=-1, scrollWatch=false;
/* the furthest word this session has ever reached: a correction may never take him back
   behind it, whatever a stale pointer or a rebuilt session thinks */
let maxPos=0;
let errKeys={};            /* ayah key -> has a mistake, so the strip never rescans errCount */
let stripCur=null;
/* smooth follow: the screen glides towards the word he is on instead of jumping to it */
let followRaf=null, followTarget=null;
let paused=false, restoreOffer=false, saveTimer=null, savedPos=-1;
let autoPlay = true;
let sessMode='tasmee';       // tasmee | test | final | mut | review
let testHidden=false;        // text fully hidden (test/final)
let assistAllowed=true;      // listen buttons allowed (false in final test)
let wordTimes=[];            // commit timestamps per word idx (tajweed prototype)
let sessStart=0, firstTryOk=0;
/* what this session actually recited, keyed by the word itself (sura:ayah:position) instead of by
   an array index, so it survives any re-render, page move, tab switch or rebuild of the range:
   1 = recited, 2 = mistake. Cleared only when a new session starts. */
let sessMap=Object.create(null);
let lastRangeKey='';
/* the finished session's own screen: a re-render must show it again, counter included */
let endPos=0,endReport='',endExtra='',endMsg='',endErrs=[];
let ended=false;                 /* a session finished and its screen is on display */
function wid(w){return w?(w.sura+':'+w.ay+':'+(w.j||0)):'?'}
function markWord(w,v){if(w)sessMap[wid(w)]=v}

/* ---------- Madinah mushaf paging (Hafs) ---------- */
let selMode='sura', curPage=1;
const JUZ_ORD=['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','الحادي عشر','الثاني عشر','الثالث عشر','الرابع عشر','الخامس عشر','السادس عشر','السابع عشر','الثامن عشر','التاسع عشر','العشرون','الحادي والعشرون','الثاني والعشرون','الثالث والعشرون','الرابع والعشرون','الخامس والعشرون','السادس والعشرون','السابع والعشرون','الثامن والعشرون','التاسع والعشرون','الثلاثون'];
function arD(n){ return String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[+d]); }
function ayatWord(n){ if(n===1)return 'آية واحدة'; if(n===2)return 'آيتان'; if(n<=10)return arD(n)+' آيات'; return arD(n)+' آية'; }
function rangeSplit(s1,a1,s2,a2){
  // contiguous mushaf range -> parts split at surah boundaries (0-based sura)
  const out=[];let s=s1,a=a1;
  while(true){
    const last=suraData(s-1).a.length;
    if(s===s2){out.push({sura:s-1,from:a,to:a2});break}
    out.push({sura:s-1,from:a,to:last});s++;a=1;
  }
  return out;
}
function partStart(kind,n){ return kind==='juz'?PG.juzStart[n]:kind==='hizb'?PG.hizbStart[n]:PG.rubStart[n]; }
function resolveParts(){
  if(selMode==='page'){
    const pg=PG.pages[curPage-1];
    return rangeSplit(pg.s,pg.a,pg.es,pg.ea);
  }
  if(selMode==='juz'||selMode==='hizb'||selMode==='rub'){
    const max=selMode==='juz'?30:selMode==='hizb'?60:240;
    const n=Math.max(1,Math.min(max,+$('partSel').value||1));
    const st0=partStart(selMode,n);
    const en=(n<max)?partStart(selMode,n+1):[115,1];
    // end = ayah before next part start
    let es=en[0],ea=en[1]-1;
    if(ea<1){es--;ea=suraData(es-1).a.length}
    return rangeSplit(st0[0],st0[1],es,ea);
  }
  const si=+suraSel.value;
  const s=suraData(si);
  let f=Math.max(1,+fromInp.value||1), t=Math.min(s.a.length, Math.max(f,+toInp.value||f));
  return [{sura:si,from:f,to:t}];
}
function scopeName(){
  // short human name of the current scope for stats/report
  const p=parts[0];
  if(selMode==='page'){const pg=PG.pages[curPage-1];return 'صفحة '+arD(curPage)+' ('+ayatWord(pg.count)+') — الجزء '+JUZ_ORD[pg.juz-1]+' — '+sname(p.sura)+' '+arD(p.from)+'–'+arD(p.to)+(parts.length>1?' إلى '+sname(parts[parts.length-1].sura)+' '+arD(parts[parts.length-1].to):'')}
  if(selMode==='juz'){const n=+$('partSel').value;return 'الجزء '+JUZ_ORD[n-1]}
  if(selMode==='hizb'){const n=+$('partSel').value;return 'الحزب '+arD(n)}
  if(selMode==='rub'){const n=+$('partSel').value;return 'ربع الحزب '+arD(n)}
  return sname(p.sura)+' '+p.from+'–'+p.to;
}

const SKEY='tas16_session';
function syncAutoPlay(){ autoPlay = (SET.mode!=='manual'); }

function basmalaText(){ return ((suraData(0).a[0])||'').replace(/[\uFEFF]/g,'').trim(); }
function buildWords(){
  words=[];
  for(const p of parts){
    const s = suraData(p.sura);
    const from=Math.max(1,p.from), to=Math.min(s.a.length,p.to);
    // basmala opening a surah — never Al-Fatiha (it is ayah 1) and never At-Tawbah (none exists)
    if(SET.bsmRec && from===1 && p.sura!==0 && p.sura!==8){
      let jb=0;
      basmalaText().split(' ').filter(Boolean).forEach(w=>{ const n=norm(w); if(n) words.push({t:w,n,ay:0,sura:p.sura,bsm:true,j:jb++}); });
    }
    for(let i=from;i<=to;i++){
      const txt = s.a[i-1]; if(!txt) continue;
      let j=0;
      txt.split(' ').filter(Boolean).forEach(w=>{ const n=norm(w); if(n) words.push({t:w,n,ay:i,sura:p.sura,j:j++}); });
    }
  }
}
function buildFlags(){
  const first=[],bsm=[];
  words.forEach((w,i)=>{
    bsm[i]=!!w.bsm;
    first[i]=(w.ay===0||w.ay===1)&&(i===0||words[i-1].sura!==w.sura);
  });
  return {first,bsm};
}

function wordsKey(){return words.length?(words[0].sura+':'+words[0].ay+'→'+words[words.length-1].sura+':'+words[words.length-1].ay+'#'+words.length):'none'}
function load(){
  if(!parts.length){
    parts=resolveParts();
  }
  buildWords();
  /* a different range is a different session: what he recited before must not sit on new words.
     The same range re-rendered (tab return, a re-layout, a settings touch) keeps it. */
  const rk=wordsKey(), sameRange=(rk===lastRangeKey);
  if(!sameRange){sessMap=Object.create(null);lastRangeKey=rk}
  /* v17.31: a re-render of the same range is a repaint, not a reset. Rebuilding the word list
     used to put the pointer back at 0 while sessMap kept the recited words painted, so the app
     announced the first word of the hizb as «الصحيح» while the screen showed him 40 words in.
     A live session keeps its own arrays — the word list is identical for the same range — and a
     session whose arrays no longer fit is rebuilt from sessMap instead of from zero. */
  const keep=!!(sameRange&&(running||paused)&&st&&rev.length===words.length);
  const orev=keep?rev.slice():null, oseen=keep?seen.slice():null, oseenMax=keep?seenMax:-1,
        oerr=keep?errCount.slice():null, opos=keep?st.pos:0, oshow=keep?showErr:-1,
        ocur=keep?st.cur:0;
  st=mk(words.map(w=>w.n),buildFlags()); rev=words.map(()=>false); seen=words.map(()=>false); seenMax=-1; errCount=[]; errKeys={}; stripCur=null; tent=0; showErr=-1; wordTimes=[]; lastErrIdx=-1;
  if(keep){
    rev=orev;seen=oseen;seenMax=oseenMax;errCount=oerr;st.pos=Math.min(opos,words.length);tent=st.pos;
    st.cur=ocur;showErr=oshow;
    for(let e=0;e<errCount.length;e++)errKeys[errCount[e].sura+':'+errCount[e].ay]=1;
  }else if(sameRange&&(running||paused)){
    let last=-1;
    for(let i=0;i<words.length;i++){
      const mk0=sessMap[wid(words[i])];
      if(mk0===1){rev[i]=true;seen[i]=true;last=i}
    }
    seenMax=last;
    let p0=0;while(p0<words.length&&rev[p0])p0++;
    st.pos=Math.min(p0,words.length);tent=st.pos;
  }
  firstTryOk=0; sessStart=0;
  maxPos=st.pos;
  setPend(null,true); $('rep').style.display='none'; if(!sameRange)errCardHide();
  setMsg(''); $('msg').classList.remove('pz');
  clearSaved(); savedPos=-1;
  const tv=$('view-tasmee'); if(tv)tv.scrollTop=0;
  renderStrip();
  /* coming back to a finished session must show the same screen, not a reset one */
  if(ended&&lastRangeKey===wordsKey()&&endPos>0){
    st.pos=Math.min(endPos,words.length);errCount=endErrs.slice();
    $('report').innerHTML=endReport;$('repExtra').innerHTML=endExtra;$('rep').style.display='block';
    setMsg(endMsg);
  }
  render();
}

function setMsg(t){ $('msg').textContent=t; }

/* ---------- diagnostics (opt-in from settings) ---------- */
let diagRaw='',diagN=0,diagErr='',diagMiss='',diagStale=0,diagDup=0,diagDrop=0,diagCat=0;
/* «listening but nothing has arrived yet» is its own state, so a slow start never looks like a hang */
let waiting=false;
function setWaiting(v){v=!!v;if(waiting===v)return;waiting=v;if(running)setUI()}
/* delivery timing for the diag panel: how often the recognizer actually hands us a result, how
   far apart they are, how long the page takes from receiving one to having painted it, and how
   many words a single delivery carries. Counters only - nothing here changes behaviour. */
let dgTimes=[],dgStartAt=0,dgLastAt=0,dgGapSum=0,dgGapN=0,dgGapMax=0,dgPaintSum=0,dgPaintN=0,
    dgBatchN=0,dgBatchMax=0,dgLastTok=0,dgPartN=0;
function dgReset(){dgTimes=[];dgStartAt=performance.now();dgLastAt=0;dgGapSum=0;dgGapN=0;dgGapMax=0;
  dgPaintSum=0;dgPaintN=0;dgBatchN=0;dgBatchMax=0;dgLastTok=0;dgPartN=0;
  /* every line of the panel describes this session: what an earlier session heard must never sit
     there as «آخر ما سمع» while the live session has heard nothing */
  diagRaw='';diagN=0;diagErr='';diagMiss='';diagStale=0;diagDup=0;diagDrop=0;diagCat=0;comN=-1;comAt=0}
function dgPartN_in10(){const now=performance.now();let n=0;for(let i=dgTimes.length-1;i>=0;i--){if(now-dgTimes[i]>10000)break;n++}return n}
function diagShow(){const el=$('diag');if(!el)return;el.style.display=SET.diag?'block':'none';diagUpd()}
function diagUpd(){
 if(!SET.diag)return;const el=$('diag');if(!el||el.style.display==='none')return;
 const w=(st&&words.length)?words[Math.min(st.pos,words.length-1)]:null;
 $('dgState').textContent=running?(busy?'مشغول بالصوت':'يسمع'):(paused?'متوقف مؤقتًا':'غير مشغّل');
 $('dgRaw').textContent=diagRaw||'—';
 $('dgN').textContent=String(diagN);
 $('dgExp').textContent=w?('«'+w.t+'» — '+(w.ay===0?'البسملة':'آية '+arD(w.ay))):'—';
 $('dgPtr').textContent=st?String(st.cur):'0';
 $('dgTot').textContent=String(words.length);
 const dcom=committedN(), dsaid=creditedN();
 const drv=$('dgRev');if(drv)drv.textContent=String(dcom)+' / '+String(words.length);
 const ddf=$('dgDrift');if(ddf)ddf.textContent=(dsaid-dcom>=5)?('فرق '+String(dsaid-dcom)):'';
 $('dgErr').textContent=diagErr||'لا يوجد';
 const dmi=$('dgMic');if(dmi)dmi.textContent=micNote||'—';
 const dem=$('dgEmpty');if(dem)dem.textContent=String(recEmptyN);
 const ds=$('dgStale');if(ds)ds.textContent=String(diagStale);
 const ddp=$('dgDup');if(ddp)ddp.textContent=String(diagDup)+' / '+String(diagDrop)+' / '+String(diagCat);
 const drb=$('dgReb');if(drb)drb.textContent=micRebuildNote||'لا يوجد';
 const dm=$('dgMiss');if(dm)dm.textContent=diagMiss||'لا يوجد';
 const now=performance.now();
 const rt=$('dgRate');if(rt){const span=Math.min(10000,now-dgStartAt);
   rt.textContent=span>800?((dgPartN_in10()*1000/span).toFixed(1)+' / ث'):'—'}
 const gp=$('dgGap');if(gp)gp.textContent=dgGapN?((dgGapSum/dgGapN).toFixed(0)+' / '+dgGapMax.toFixed(0)+' مللي ثانية'):'—';
 const pt=$('dgPaint');if(pt)pt.textContent=dgPaintN?((dgPaintSum/dgPaintN).toFixed(1)+' مللي ثانية'):'—';
 const bt=$('dgBatch');if(bt)bt.textContent=dgBatchN?(dgBatchN+' — أكبرها '+dgBatchMax+' كلمة'):'0';
}

/* ---------- rendering ---------- */
function renderStrip(){
  const el=$('strip'); el.innerHTML='';
  const ays=[]; let last=null;
  words.forEach((w,i)=>{ const k=w.sura+':'+w.ay; if(k!==last){ays.push({k,i,sura:w.sura,ay:w.ay}); last=k;} });
  ays.forEach((a,idx)=>{
    const d=document.createElement('div'); d.className='seg'; d.dataset.k=a.k; d.title=sname(a.sura)+(a.ay?' '+a.ay:' — البسملة');
    d.dataset.i0=String(a.i);
    const nx=ays[idx+1];
    d.dataset.i1=String((nx?nx.i:words.length)-1);
    el.appendChild(d);
  });
}
function updStrip(changed){
  const segsEl=$('strip').children;
  const cw=words[Math.min(st.pos,words.length-1)];
  const curKey=cw?(cw.sura+':'+cw.ay):null;
  const showDone=(running||busy||paused||st.pos>=words.length);
  const curOn=!!(cw&&(running||busy||paused));
  for(const seg of segsEl){
    const k=seg.dataset.k;
    /* only the segments that could have changed: the ones whose words were repainted, the one
       that was current and the one that is current now. Everything else is left alone. */
    if(changed&&!changed[k]&&k!==curKey&&k!==stripCur)continue;
    const i0=+seg.dataset.i0||0, i1=(seg.dataset.i1!==undefined?+seg.dataset.i1:words.length-1);
    let done=true;
    for(let i=i0;i<=i1;i++){if(!rev[i]&&i>=st.pos){done=false;break}}
    seg.classList.toggle('done', done&&showDone);
    seg.classList.toggle('err', !!errKeys[k]);
    seg.classList.toggle('cur', !!(curOn&&k===curKey));
  }
  stripCur=curKey;
  updAcc(); updStats();
}
/* a word is credited when the page paints it green: recited now (rev), seen in this hypothesis
   (seen), or recited in an earlier session over the same range (sessMap). The counter and the
   accuracy ring both read this, so the number can never disagree with the words on screen. */
function creditedN(){
  let n=0;for(let i=0;i<words.length;i++){
    if(rev[i]||seen[i])n++;
  }
  return n;
}
/* words this range already carries from an earlier session. They stay painted — he can see how
   far he had got — but they are not this session's progress and are never counted as it. */
function prevN(){
  let n=0;for(let i=0;i<words.length;i++){const w=words[i];
    if(!(rev[i]||seen[i])&&w&&sessMap[wid(w)]===1)n++;}
  return n;
}
/* words the session has actually committed: rev alone. The counter above is deliberately as
   optimistic as the screen, so this second number is the honest one: when a session stops
   advancing while the screen still looks green, the two drift apart and it is visible. */
function committedN(){
  let n=0;for(let i=0;i<words.length;i++)if(rev[i])n++;
  return n;
}
let comN=-1,comAt=0;
function updAcc(){
  const total=words.length; if(!total){ $('accPct').textContent='—'; $('ringFg').style.strokeDashoffset=100.5; return; }
  const said=creditedN();
  const pct = said>0 ? Math.round(100*(said-errCount.length)/said) : 100;
  $('accPct').textContent = said>0 ? pct+'٪' : '—';
  $('ringFg').style.strokeDashoffset = 100.5*(1-Math.max(0,Math.min(1,pct/100)));
}
function updStats(){
  const said=creditedN();
  const com=committedN();
  const prev=prevN();
  const now=performance.now();
  if(com!==comN){comN=com;comAt=now}
  /* results are arriving but nothing has been committed for 8 s: the screen can look green while
     the session has stopped advancing. Only then does the header add the committed number, so a
     freeze is visible here and in تشخيص at the same time and a normal lookahead stays quiet. */
  const arriving=(lastResultAt&&Date.now()-lastResultAt<=4000);
  const frozen=(running&&said-com>=5&&arriving&&(now-comAt>=8000));
  const drift=frozen?(' — مثبت '+com+' فقط'):'';
  const before=prev?(' — سابقًا '+prev):'';
  const p=parts[0];
  $('headstats').textContent = (sessMode==='review'&&parts.length>1)
    ? ('مراجعة '+parts.length+' مواضع — '+said+'/'+words.length+' كلمة'+(errCount.length?' — '+errCount.length+' خطأ':'')+before+drift)
    : (scopeName()+' — '+said+'/'+words.length+' كلمة'+(errCount.length?' — '+errCount.length+' خطأ':'')+before+drift);
}

/* one word's classes: the live session state plus what this session already recited */
function wordClass(i,showE,follow){
  const w=words[i];
  const mk=w?sessMap[wid(w)]:0;
  let c='w';
  if(i===showE)c+=' bad';
  else if(mk===2&&!rev[i])c+=' bad';
  else if(rev[i]||seen[i]||mk===1)c+=' ok';
  else if(testHidden||SET.hide){c+=' hid';
    /* «فيه مربعات فاضية... كلها كلمات عديتها»: hiding is for words he has not reached. A word
       behind the pointer keeps its box but always shows its text, whatever path moved the pointer
       past it (a recorded mistake, a catch-up jump, the tentative commit). */
    if(i>=0&&i<follow)c+=' past'}
  if(i===follow)c+=' cur';
  return c;
}
function followIdx(){
  if(!(running||busy||paused))return -1;
  if(showErr>=0)return showErr;
  /* «الكلام بيطلع لوحده ويظهر الكلمة اللي بتكلم فيها»: the screen follows the furthest word he
     has actually reached. st.pos alone is the committed pointer, which can sit at the start of
     the range while words are already showing, and following it scrolled him back to the top. */
  const at=Math.max(seenMax,st.pos);
  return Math.min(Math.max(at,0),words.length-1);
}
let wEls=null,wCls=null,wShow=null,textTapBound=false;
/* he must be able to look back at the first ayahs without the page pulling him forward again:
   any scroll of his own suspends auto-follow for a few seconds, and a programmatic scroll is
   told apart from his by comparing with the position we last set. */
const FOLLOW_HOLD_MS=4000;
const LOOKAHEAD_WORDS=4;   /* the next few words must already be on screen */
function ensureScrollWatch(){
  if(scrollWatch)return;
  const sc=$('view-tasmee');if(!sc)return;
  scrollWatch=true;
  let lastTop=sc.scrollTop;
  sc.addEventListener('scroll',()=>{
    const t=sc.scrollTop;
    const base=progScrollTop<0?lastTop:progScrollTop;
    if(Math.abs(t-base)>2)userScrollAt=Date.now();
    lastTop=t;
  },{passive:true});
  ['touchstart','touchmove','pointerdown','wheel'].forEach(ev=>sc.addEventListener(ev,()=>{userScrollAt=Date.now()},{passive:true}));
}
/* the absolute position of a word inside the scrolling view */
function wordOffset(i){
  const sc=$('view-tasmee'), el=wEls&&wEls[i];
  if(!sc||!el||!el.getBoundingClientRect)return null;
  const er=el.getBoundingClientRect(), sr=sc.getBoundingClientRect();
  return sc.scrollTop + (er.top - sr.top);
}
/* where the view should sit for the word he is on: about a third from the top, with the next
   few words already on screen so a word is never revealed below the fold */
function followGoal(){
  const sc=$('view-tasmee');
  const follow=followIdx();
  if(!sc||follow<0)return null;
  if(userScrollAt&&Date.now()-userScrollAt<FOLLOW_HOLD_MS)return null;   /* his finger wins */
  if(running&&!paused&&seenMax<0&&st.pos<=0&&follow<=0)return null;      /* nothing recited yet */
  const abs=wordOffset(follow);
  if(abs==null)return null;
  let want=abs-sc.clientHeight*0.33;
  const la=wordOffset(Math.min(follow+LOOKAHEAD_WORDS,words.length-1));
  if(la!=null){
    const bottomLimit=sc.clientHeight*0.82;
    if(la-want>bottomLimit)want=la-bottomLimit;
  }
  return Math.max(0,want);
}
function followTick(){
  followRaf=null;
  const sc=$('view-tasmee');
  if(!sc)return;
  const goal=followGoal();
  if(goal!=null){
    const d=goal-sc.scrollTop;
    if(Math.abs(d)>3*Math.max(1,sc.clientHeight)){          /* a whole screen away: place it */
      sc.scrollTop=goal; progScrollTop=sc.scrollTop;
    }else if(Math.abs(d)>0.5){
      /* interpolate, with a speed limit: continuous motion the eye can follow, never a jump
         per word even when a burst of words lands at once */
      const cap=Math.max(36,sc.clientHeight*0.06);
      const step=Math.max(-cap,Math.min(cap,d*0.20));
      sc.scrollTop=sc.scrollTop+step; progScrollTop=sc.scrollTop;
      followTarget=goal;
    }
  }
  if(running||paused||busy)scheduleFollow();
}
function scheduleFollow(){
  if(followRaf!=null)return;
  try{followRaf=requestAnimationFrame(followTick)}catch(_){followRaf=null}
}
function stopFollow(){if(followRaf!=null){try{cancelAnimationFrame(followRaf)}catch(_){}followRaf=null}}
/* kept as the call site paint()/render() use: a paint only asks the screen to move */
function scrollFollow(follow){
  const sc=$('view-tasmee');
  if(!sc)return;
  ensureScrollWatch();
  scheduleFollow();
}
/* repaint only: the spans already exist, so a partial result touches a handful of class names
   instead of rebuilding every word of the range (a hizb is 1232 words) */
let dirtyLo=Infinity, dirtyHi=-1, prevFollow=-2;
function markRange(a,b){
  if(a>b){const t=a;a=b;b=t}
  if(a<dirtyLo)dirtyLo=a;
  if(b>dirtyHi)dirtyHi=b;
}
function paint(){
  if(!wEls||wEls.length!==words.length||wShow!==showErr){render();return}
  const follow=followIdx();
  if(follow!==prevFollow)markRange(prevFollow<0?follow:prevFollow,follow);
  const lo=Math.max(0,dirtyLo), hi=Math.min(words.length-1,dirtyHi);
  const changed={};
  if(hi>=lo){
    for(let i=lo;i<=hi;i++){
      const c=wordClass(i,showErr,follow);
      if(wCls[i]!==c){wCls[i]=c;wEls[i].className=c}
      const w=words[i];if(w)changed[w.sura+':'+w.ay]=1;
    }
  }
  dirtyLo=Infinity;dirtyHi=-1;prevFollow=follow;
  scrollFollow(follow);
  updStrip(changed);
}
function render(){
  /* «أدوس على الكلمة اللي وقفت عليها فيبدأ منها الشيخ»: one tap on any word is the way to move
     the session there, so the listener must exist whatever the session state is. */
  bindErrSwipe();
  if(!textTapBound){const tx=$('text');if(tx){textTapBound=true;tx.addEventListener('click',e=>{
    let t=e.target;while(t&&t!==tx&&!(t.classList&&t.classList.contains('w')))t=t.parentNode;
    if(!t||t===tx)return;const i=+(t.getAttribute('data-i'));if(isNaN(i))return;
    e.preventDefault();seekToWord(i);
  })}}
  /* the written correction stays only while it is still the word he is on */
  if(showErr>=0&&st&&st.pos>showErr){showErr=-1}
  let html='';
  const follow=followIdx();
  const pageMode=(selMode==='page'&&SET.riwaya==='hafs');
  const pg=pageMode?PG.pages[curPage-1]:null;
  const rubSet={},newS={};
  if(pg){pg.rub.forEach(r=>{rubSet[r.s+':'+r.a]=r.r});pg.newSurahs.forEach(s=>{newS[s]=1})}
  if(pg)html+='<div class="phead"><span class="pj">الجزء '+JUZ_ORD[pg.juz-1]+'</span><span class="ps">'+sname(pg.s-1)+'</span></div>';
  // group words by ayah
  const groups=[];let cur=null;
  words.forEach((w,i)=>{if(!cur||cur.ay!==w.ay||cur.sura!==w.sura){cur={sura:w.sura,ay:w.ay,items:[]};groups.push(cur)}cur.items.push({w,i})});
  const wordSpan=(w,i)=>'<span class="'+wordClass(i,showErr,follow)+'" data-i="'+i+'">'+w.t+'</span> ';
  let prevSura=-1;
  groups.forEach(g=>{
    const s1=g.sura+1;
    const bsmG=(g.ay===0);   /* basmala words are part of the session */
    const surahStartsHere=(g.ay===1||bsmG)&&g.sura!==prevSura&&(!pageMode||!!newS[s1]);
    if(surahStartsHere)html+='<div class="sbanner">﴿ '+sname(g.sura)+' ﴾</div>';
    if(bsmG){
      html+='<div class="bsmline">'+g.items.map(({w,i})=>wordSpan(w,i)).join('')+'</div>';
      prevSura=g.sura;return;
    }
    if(surahStartsHere&&s1!==1&&s1!==9)html+='<div class="bsm">'+basmalaText()+'</div>';
    const rk=rubSet[s1+':'+g.ay];
    if(rk)html+='<div class="rubmark"><span class="glyph">۞</span> ربع الحزب '+arD(rk)+' — الحزب '+arD(Math.ceil(rk/4))+'</div>';
    const spans=g.items.map(({w,i})=>wordSpan(w,i)).join('');
    const bd=(showErr>=0&&words[showErr]&&words[showErr].ay===g.ay&&words[showErr].sura===g.sura)?' baday':'';
    html+='<div class="ay"><div class="ayw">'+spans+'</div><span class="num'+bd+'" onclick="hearAyah('+g.sura+','+g.ay+')">'+arD(g.ay)+'</span></div>';
    prevSura=g.sura;
  });
  if(pg)html+='<div class="pfoot">— '+arD(curPage)+' —</div>';
  $('text').innerHTML=html;
  wEls=[].slice.call(document.querySelectorAll('#text .w'));
  wCls=wEls.map(e=>e.className);
  wShow=showErr;
  dirtyLo=Infinity;dirtyHi=-1;prevFollow=follow;
  scrollFollow(follow);
  updStrip();
}

function resetSpeech(){segs=[];segsBase=null;st.cur=0;tent=st.pos;prevAllKey='';prevCur=-1;clearTimeout(errTimer);errTimer=null}
/* soft reset for recognizer restarts: keep the consumed pointer st.cur and hand the old transcript to the new recognizer session, so the word index only ever advances */
function softResetSpeech(){if(segs.length)segsBase=segs.slice();segs=[];tent=st.pos;prevAllKey='';prevCur=-1;clearTimeout(errTimer);errTimer=null}
/* A chunk of two or more tokens that is word for word a run of words already consumed is a
   re-delivery (a restarted session re-hearing its own tail), not new speech: applying it would
   credit words he has not said yet. Single tokens are never checked, so a repeated word —
   «الرحمن الرحيم» twice, 530 such places in the first hizb — still advances exactly as before. */
/* Only the tail counts. A restarted recognizer re-hears the end of what he just said, so its
   first chunk repeats the LAST tokens already consumed — that is the re-delivery signature, and
   it is the only one. A chunk that repeats a phrase from earlier in the passage is not evidence
   of anything: «يا أيها الذين آمنوا» opens many ayahs, and «يا بني إسرائيل اذكروا» opens both
   2:40 and 2:47, so those words are dropped only when they are the words he has just said. */
function dupTail(toks,consumed){
  const n=toks.length;if(n<2||!consumed||consumed.length<n)return false;
  const o=consumed.length-n;
  for(let j=0;j<n;j++)if(consumed[o+j]!==toks[j])return false;
  return true;
}
/* ri = e.resultIndex: the first result that changed in this event. Items before it are results
   the recognizer has already delivered, so only the items from ri on carry new speech. */
/* a chunk of two or more tokens that is word for word a run of words already consumed */
function dupRun(toks,consumed){
  const n=toks.length;if(n<2||!consumed||consumed.length<n)return -1;
  outer:for(let s=consumed.length-n;s>=0;s--){
    for(let j=0;j<n;j++)if(consumed[s+j]!==toks[j])continue outer;
    return s;
  }
  return -1;
}
/* the words expected next at the pointer: a chunk that is the next thing to say is new speech,
   never a re-delivery, even when the same words also appeared earlier in the passage */
function nextMatches(chunk){
  if(!words||!st)return false;
  const n=Math.min(chunk.length,6);
  if(!n||st.pos+n>words.length)return false;
  for(let j=0;j<n;j++){const w=words[st.pos+j];if(!w||best([chunk[j]],w.n)<0.8)return false}
  return true;
}
function mergeSegs(base,fresh,ri){
  if(!fresh.length)return base||fresh;
  let merged;
  if(!base||!base.length)merged=fresh;
  else{
    const n=Math.min(3,base.length,fresh.length);let same=true;
    for(let i=0;i<n;i++){const a=(base[i].alts[0]||[]).join(' '),b=(fresh[i].alts[0]||[]).join(' ');if(a!==b){same=false;break}}
    if(same&&fresh.length>=base.length)merged=fresh;
    else{
      /* the recognizer re-heard the beginning of the transcript it was handed: keep one copy */
      let k=0;
      while(k<fresh.length&&k<base.length&&(base[k].alts[0]||[]).join(' ')===(fresh[k].alts[0]||[]).join(' '))k++;
      if(k>0){diagCat++;try{if(SET.diag)diagUpd()}catch(_){}}
      merged=base.concat(fresh.slice(k));
    }
  }
  /* A chunk of two or more tokens that repeats words already consumed is a re-delivery, and
     applying it would credit words he has not said yet. Two things keep that check from doing
     damage: it never fires when the chunk is also the next thing to say (al-Baqarah 1:3 opens
     «الرحمن الرحيم», words 8-9, which also sit in 1:1 — dropping those froze the session at
     word 8), and a rejection never leaves the stream unable to advance: the repeated tokens are
     marked consumed instead of being thrown away. */
  if(st&&st.cur>0&&fresh.length){
    /* Only the tokens past the cursor can be a re-delivery: a growing partial that starts at the
       ayah opening repeats words he has already been credited with, and reading the whole partial
       as the chunk made the guard eat the new word that followed them («إِنَّ اللَّهَ»: «إِنَّ»
       consumed, «اللَّهَ» swallowed, and the next word carded as a mistake). A replaced segment (a
       recognizer restart) is entirely new to this stream, so all of it is the chunk — that is the
       case a far-back chunk arrives in, and skipping it there let the chunk be credited as speech. */
    const mergedFlat=flatOf(merged), freshFlat=flatOf(fresh);
    const baseLen=mergedFlat.length-freshFlat.length;
    const consumedHere=(st.cur>mergedFlat.length)?0:Math.max(0,Math.min(freshFlat.length,st.cur-baseLen));
    const chunk=freshFlat.slice(consumedHere).map(t=>t.c[0]);
    if(chunk.length>=2){
      const prev=segs.length?segs:(base||[]);
      const consumed=flatOf(prev).slice(0,st.cur).map(t=>t.c[0]);
      const at=dupRun(chunk,consumed);
      /* how far back the repeated run sits: a re-heard tail is a phrase away, a phrase from
         earlier in the passage is far back — and that is the case that credits words he has not
         said yet (2:47 opens with 2:40's words). */
      /* the only thing that may reject is a chunk that is NOT what he should say next: rejecting
         a chunk that matches the next words costs him a real word, and at 8-9 (al-Baqarah 1:3
         opening with 1:1's words) it froze the whole session */
      if(at>=0&&!nextMatches(chunk)){
        diagDup++;try{if(SET.diag)diagUpd()}catch(_){}
        st.cur=flatOf(merged).length;   /* never leave the stream unable to advance */
      }
    }
  }
  return merged;
}
function ayStart(i){let k=i;while(k>0&&words[k-1].ay===words[i].ay&&words[k-1].sura===words[i].sura)k--;return k}

/* ---------- error handling (self-correcting feedback) ---------- */
function wHere(w){return (w&&w.ay===0)?'البسملة':'الآية '+(w?w.ay:'')}
/* «الإشعار يبقى ثابت لغايه ما أحركه أنا»: once the card is up it stays exactly as written until
   he swipes it away or a new mistake replaces its content. Nothing else hides it and nothing
   swaps its text: not a partial, not the mic resuming, not a session tick, not a repaint, not a
   scroll, not the pointer moving on. A transient status goes to the message line under it. */
let errCardOn=false;
function errCardHide(){errCardOn=false;const eb=$('errbox');if(eb)eb.style.display='none'}
function errBox(w, said, kind){
  const eb=$('errbox');
  const correct='«'+w.t+'»';
  eb.innerHTML = '<div>الصحيح <span class="right">'+correct+'</span> في '+wHere(w)+
    (said? ' — أنت قلت <span class="said">«'+said+'»</span>' : ' — يبدو أنك تخطيتها أو نسيتها')+'</div>'+
    '<div class="fix">'+(autoPlay?'🔊 سيشتغل الآن صوت الشيخ من هذا الموضع — استمع ثم أكمل من الكلمة التالية.'
      :'🔊 اضغط «من الكلمة» لتسمع الشيخ من هذا الموضع، ثم أكمل من الكلمة التالية.')+'</div>';
  eb.style.display='block';errCardOn=true;
}
let errAudioTok=0;
/* «بيقفل عليّ كلمة أنا قلتها»: a card must not come from one hypothesis. The recognizer rewrites
   its transcript several times a second, so a word that looks wrong on one delivery can be right on
   the next. An error is parked instead of carded: the microphone stays open, the pointer stays where
   it is, and the error is confirmed ERR_HOLD_MS later on the transcript as it stands then. If the
   word came back, nothing happens and he never sees a card. A real mistake keeps failing every
   delivery, so it is still carded, two seconds later. */
const ERR_HOLD_MS=2000;
let pendErr=null, pendTimer=null;
function pendClear(){pendErr=null;if(pendTimer){clearTimeout(pendTimer);pendTimer=null}}
function pendPark(ev){
  if(!ev||!st)return;
  if(!pendErr||pendErr.idx!==ev.idx||pendErr.kind!==ev.kind){pendErr={idx:ev.idx,kind:ev.kind,said:ev.said,after:ev.after,pos:st.pos,n:1}}
  else pendErr.n++;
  /* the next hypothesis still shows the same word wrong: that is the confirmation, and the card
     comes at once instead of making him recite another two seconds into a correction that has
     already been confirmed */
  if(pendErr.n>=2){const pe=pendErr;pendClear();if(st.pos===pe.pos)handleErr(ev);return}
  if(!pendTimer)pendTimer=setTimeout(pendFire,ERR_HOLD_MS);
}
function pendFire(){
  pendTimer=null;const pe=pendErr;
  if(!pe)return;
  if(!running||paused||busy||!st){pendErr=null;return}
  let ev=null;
  try{const s3=clone(st);const ev3=step(s3,flat(),true);ev=ev3.find(x=>x.type==='err')||null}catch(_){ev=null}
  pendErr=null;
  /* the pointer must not have moved: if the word was credited in the meantime, the error is gone */
  if(ev&&st.pos===pe.pos)handleErr(ev);
}
function handleErr(r){
  /* a re-delivered tail is not a mistake: drop it, keep the microphone open, never move him */
  if(dStale){
    dStale=false;diagStale++;try{if(SET.diag)diagUpd()}catch(_){}
    /* leave the stream able to advance: everything already delivered is behind the cursor, so the
       next words he says are compared with the word he is on, not with the start of the transcript */
    st.cur=flat().length;tent=st.pos;
    if(words[st.pos])setMsg('تابع من كلمة «'+words[st.pos].t+'» في '+wHere(words[st.pos]));
    return;
  }
  /* «مش عايز يرجعني لكلمة عديتها»: a correction never moves him backwards. If the word the
     engine reports is behind the furthest word he has reached, the pointer was stale (a saved
     position, a rebuilt session, a late result from before a restart): snap it forward to where
     he actually is — no card, no error counted, the microphone stays open. */
  if(r.idx>=0&&r.idx<maxPos){
    st.pos=maxPos;st.cur=0;tent=st.pos;showErr=-1;lastErrIdx=-1;errWord=false;setPend(null,true);
    render();
    if(words[st.pos])setMsg('تابع من كلمة «'+words[st.pos].t+'» في '+wHere(words[st.pos]));
    return;
  }
  busy=true;killRec();stopAudio();
  const i=r.idx,w=words[i];
  /* A recorded mistake lives in the report only: the word keeps its normal colour, nothing stays
     marked on the page, and the session moves past the word he missed — it never comes back to a
     word he has already passed. */
  showErr=-1;
  const repeat=(i===lastErrIdx&&!rev[i]);
  lastErrIdx=i;
  diagMiss='«'+w.t+'» ← «'+(r.said||(r.kind||'؟'))+'»';try{if(SET.diag)diagUpd()}catch(_){}
  if(!repeat){
    errCount.push({ay:w.ay,sura:w.sura,exp:w.t,said:r.kind==='wrong'?r.said:null,idx:i});
    errKeys[w.sura+':'+w.ay]=1;
    logMistake(SET.riwaya, w.sura+1, w.ay, w.t, r.kind==='wrong'?r.said:null);
  }
  const k=ayStart(i),j0=i-k;
  let cnt=0;while(k+cnt<words.length&&words[k+cnt].ay===w.ay&&words[k+cnt].sura===w.sura)cnt++;
  const smStart=wordStartMs(w.sura,w.ay,j0,cnt);
  /* «الشيخ بيقول كلمة والأوديو بيقف في نصها»: the clip used to be cut at a flat 4 s, which lands
     inside a word. It now runs to the start of the fifth word after the mistake word, so it always
     ends on a word boundary and he hears four complete words. When the ayah ends first, the clip
     ends with the ayah. */
  const smEnd=wordEndMs(w.sura,w.ay,j0,cnt,5);
  const clipMs=(smEnd>smStart)?Math.min(15000,smEnd-smStart):4000;
  const okT=smStart>0;
  errWord=okT;
  /* forward only: consume the word he missed and the token that missed it, so the next words he
     says are scored against the next word and nothing he has passed is ever read again */
  st.pos=Math.min(i+1,words.length);st.cur=st.cur+1;tent=st.pos;
  if(st.pos>maxPos)maxPos=st.pos;
  const nextT=words[st.pos]?('كلمة «'+words[st.pos].t+'» في '+wHere(words[st.pos])):'آخر النطاق';
  lastStall={ay:w.ay,sura:w.sura,j0:j0,okT:okT};updLW();saveState();
  errBox(w, r.kind==='wrong'?r.said:null, r.kind);
  render();
  if(!autoPlay){
    setPend({ay:w.ay,sura:w.sura,j0:j0,okT:okT});
    setMsg('غلطت في '+wHere(w)+' — اضغط «من الكلمة» لتسمع التصحيح، ثم تابع من '+nextT);
    resetSpeech();resumeMic(250);return;
  }
  if(repeat){
    setPend({ay:w.ay,sura:w.sura,j0:j0,okT:okT});
    setMsg('استمع لها — ثم تابع من '+nextT);
    resetSpeech();resumeMic(250);return;
  }
  /* the written correction must never depend on the shaikh clip playing: if the audio is
     missing, blocked or fails, the box stays and «من الكلمة» is offered instead of vanishing */
  const myTok=++errAudioTok;
  let guard=0;
  const afterAudio=(ok)=>{
    if(myTok!==errAudioTok)return;
    errAudioTok++;
    if(guard)clearTimeout(guard);
    if(ok){
      render();setMsg('تابع من '+nextT);
    }else{
      setPend({ay:w.ay,sura:w.sura,j0:j0,okT:okT});
      setMsg('الصوت غير متاح الآن — اضغط «من الكلمة» أو اضغط على الكلمة نفسها لتسمعها، ثم تابع من '+nextT);
    }
    resetSpeech();resumeMic(120);
  };
  /* a clip that never starts must not leave the session deaf or the box half-promising audio */
  const checkAudio=(tok)=>{
    if(tok!==errAudioTok)return;
    if(aud&&!aud.paused){guard=setTimeout(()=>checkAudio(tok),5000);return}
    try{stopAudio()}catch(_){}
    afterAudio(false);
  };
  /* the correction clip is the only deaf window in the session: keep it short and come back fast */
  guard=setTimeout(()=>checkAudio(myTok),2500);
  setTimeout(()=>{if(myTok!==errAudioTok)return;if(aud){try{stopAudio()}catch(_){};afterAudio(true)}},clipMs);
  setMsg((okT?'توقفت عند كلمة «'+w.t+'» في '+wHere(w):'غلطت في '+wHere(w))+'، استمع ثم تابع من '+nextT);
  playOneAyah(w.sura,w.ay,afterAudio,smStart);
}
/* ---------- the correction card can be swiped away ---------- */
/* «ممكن أنا بصباعي أشيلها يمين أو شمال... أشيل الإشعارات اللي بتطلع لي بسبب الغلط عشان أبص على
   الكلام بعدها»: a swipe in either direction hides the card and nothing else. The mistake stays
   marked on the word, the pointer does not move, the pending correction stays pending, and the
   next mistake shows the card again. */
let errSwipeBound=false;
/* One gesture family for every surface he uses. A finger on Android WebView, a mouse on the
   Windows build and a real browser drag all raise POINTER events; only older WebViews raise
   touch events alone. Listening to touch only made the card impossible to swipe anywhere else,
   so pointer events drive it when the platform has them and touch is the fallback. */
function bindErrSwipe(){
  const eb=$('errbox');if(!eb||errSwipeBound)return;errSwipeBound=true;
  let x0=0,y0=0,dx=0,dragging=false,horizontal=false,pid=null;
  const reset=()=>{eb.classList.remove('swiping');eb.style.transform='';dx=0;dragging=false;horizontal=false;pid=null};
  const start=(x,y)=>{x0=x;y0=y;dx=0;dragging=true;horizontal=false;eb.classList.remove('swiping')};
  const move=(x,y,e)=>{
    if(!dragging)return;
    const ax=x-x0, ay=y-y0;
    if(!horizontal){
      if(Math.abs(ay)>Math.abs(ax)&&Math.abs(ay)>8){dragging=false;reset();return}  /* he is scrolling */
      if(Math.abs(ax)>10)horizontal=true;
    }
    if(horizontal){dx=ax;eb.style.transform='translateX('+dx+'px)';if(e&&e.cancelable)e.preventDefault()}
  };
  const end=()=>{
    if(!dragging){reset();return}
    const far=Math.abs(dx)>40;
    if(far){eb.classList.add('swiping');eb.style.transform='translateX('+(dx>0?120:-120)+'%)';
      setTimeout(()=>{errCardHide();reset()},110);
    }else{eb.classList.add('swiping');reset()}
  };
  if(window.PointerEvent){
    eb.addEventListener('pointerdown',e=>{
      if(e.pointerType==='mouse'&&e.button!==0)return;
      pid=e.pointerId;start(e.clientX,e.clientY);
      try{eb.setPointerCapture(e.pointerId)}catch(_){}
    },{passive:true});
    eb.addEventListener('pointermove',e=>{if(pid!==null&&e.pointerId!==pid)return;move(e.clientX,e.clientY,e)},{passive:false});
    eb.addEventListener('pointerup',e=>{if(pid!==null&&e.pointerId!==pid)return;end()});
    eb.addEventListener('pointercancel',()=>reset());
  }else{
    eb.addEventListener('touchstart',e=>{
      if(!e.touches||e.touches.length!==1)return;
      start(e.touches[0].clientX,e.touches[0].clientY);
    },{passive:true});
    eb.addEventListener('touchmove',e=>{
      if(!e.touches||e.touches.length!==1)return;
      move(e.touches[0].clientX,e.touches[0].clientY,e);
    },{passive:false});
    eb.addEventListener('touchend',end);
    eb.addEventListener('touchcancel',()=>reset());
  }
}
function resumeMic(ms){const tk=++resumeSeq;setTimeout(()=>{if(tk!==resumeSeq)return;busy=false;if(running)startRec()},ms)}

/* ---------- tap a word: the session moves there and the shaikh starts from that word ---------- */
/* He asked for this in his own words: he taps the word he stopped on, the shaikh recites from
   that word — not from the top of the ayah, not from the top of the range — and he carries on
   from it. It is also the way back after a mistake, so it works in every state: running, paused,
   finished, or before a session has started. */
function seekToWord(i){
  if(!words.length||!st)return;
  i=Math.max(0,Math.min(words.length-1,i));
  const w=words[i];if(!w)return;
  ended=false;endPos=0;
  if(!running&&!paused){startSession()}
  else{paused=false;running=true;busy=false;restoreOffer=false}
  errAudioTok++;lastErrIdx=-1;showErr=-1;errWord=false;
  /* the card stays: a tap moves the pointer, it does not dismiss what he has not read yet */
  setPend(null,true);stopAudio();
  st.pos=i;st.cur=0;tent=i;maxPos=i;
  /* from this word on, nothing counts as recited yet: he is starting again here */
  for(let k=i;k<words.length;k++){rev[k]=false;seen[k]=false}
  seenMax=i-1;
  const k0=ayStart(i),j0=i-k0;
  let cnt=0;while(k0+cnt<words.length&&words[k0+cnt].ay===w.ay&&words[k0+cnt].sura===w.sura)cnt++;
  const sm=wordStartMs(w.sura,w.ay,j0,cnt);
  lastAct=Date.now();lastProg=Date.now();stallRestarts=0;
  saveState();render();renderStrip();setUI();
  const go=()=>{if(!running)return;resetSpeech();resumeMic(300)};
  if(!autoPlay||!assistAllowed){
    setMsg('من كلمة «'+w.t+'» في '+wHere(w)+' — تابع من هنا');
    busy=true;killRec();go();return;
  }
  setMsg('من كلمة «'+w.t+'» في '+wHere(w)+' — يقرأ الشيخ منها ثم تابع');
  busy=true;killRec();
  playOneAyah(w.sura,w.ay,(ok)=>{
    if(!ok)setMsg('الصوت غير متاح الآن — تابع أنت من كلمة «'+w.t+'»');
    go();
  },sm);
}

/* ---------- flatten recognized segments (from v15) ---------- */
function flatOf(list){const out=[];(list||[]).forEach(sg=>{const a0=sg.alts[0]||[];for(let j=0;j<a0.length;j++){const c=[a0[j]];sg.alts.slice(1).forEach(al=>{if(al.length===a0.length){if(al[j])c.push(al[j])}else c.push(al.join(''))});out.push({c,fin:sg.fin})}});return out}
function flat(){return flatOf(segs)}

/* «مش عايز يرجعني لكلمة عديتها»: a delivery whose tokens are a contiguous run of words he has
   already passed is the recognizer re-hearing its own tail (a restart, or the shell re-sending a
   final). It is not speech and it is not a mistake. The question is asked only AFTER the matcher
   has failed on that delivery: asking it up front, token by token, also threw away clean
   recitation whose words happen to repeat earlier in the passage (210 of 1208 deliveries on a
   full hizb walk), and the stall that followed is what he hears as the app not taking his voice. */
/* «مش عايز يرجعني لكلمة عديتها»: a delivery whose tail is a contiguous run of words he has
   already passed, ending strictly behind the pointer, is the recognizer re-hearing its own tail
   (a restart, or the shell re-sending a final). It is not speech and it is not a mistake. The
   question is asked only AFTER the matcher has failed on that delivery: asking it up front, token
   by token against the last 80 words, also threw away clean recitation whose words repeat earlier
   in the passage (210 of 1208 deliveries on a full hizb walk), and the stall that followed is what
   he hears as the app not taking his voice. */
let dStale=false;
function staleTail(toks){
  if(!words||!st)return false;
  const hi=Math.min(st.pos-2,words.length-1);
  const maxN=Math.min(5,toks.length);
  for(let n=maxN;n>=3;n--){
    const tail=toks.slice(toks.length-n);
    for(let k=Math.max(0,st.pos-80);k<=hi-n+1;k++){
      let hit=true;
      for(let j=0;j<n;j++){if(!ok([tail[j]],words[k+j].n)){hit=false;break}}
      if(hit)return true;
    }
  }
  return false;
}
function onWords(){
  if(busy)return;clearTimeout(errTimer);errTimer=null;
  if(lastErrIdx>=0&&(rev[lastErrIdx]||st.pos>lastErrIdx))lastErrIdx=-1;
  const all=flat();
  /* A late chunk that belongs to words already passed (the previous ayah) must never be applied
     to the current position. The old form of this compared the newest token with EVERY word
     already passed, and the comparison ignores diacritics and the article, so every repeated
     word in the passage matched at 1.0 and the whole partial was thrown away: 42% of them, and
     the ones that were dropped were exactly the deliveries that would have moved the screen.
     Two O(1) checks keep the intent:
       1. a hypothesis shorter than what has already been consumed is a rewind, not news;
       2. a chunk that ends on the word we just consumed, while the word we are waiting for is
          different, and that carries no token beyond the cursor, is the previous ayah arriving late. */
  if(all.length&&st&&st.pos>0){
    /* nothing new: the final of an ayah the growing partial has already delivered. Not a rewind and
       not a re-heard tail, just a duplicate — say nothing and count nothing. */
    if(all.length===st.cur){try{if(SET.diag)diagUpd()}catch(_){}return}
    if(all.length<st.cur){diagStale++;diagDrop++;try{if(SET.diag)diagUpd()}catch(_){}return}
    const lastT=all[all.length-1];
    const behind=words[st.pos-1], ahead=words[Math.min(st.pos,words.length-1)];
    if(behind&&ahead&&all.length<=st.cur+1&&
       best(lastT.c,behind.n)>=0.98&&best(lastT.c,ahead.n)<0.90){
      diagStale++;diagDrop++;try{if(SET.diag)diagUpd()}catch(_){}return
    }
  }
  const posB=st.pos;
  const finToks=[];for(const t of all){if(!t.fin)break;finToks.push(t)}
  const hasInterim=all.length>finToks.length;
  let newFin=0;for(const t of all){if(!t.fin)break;newFin++}
  // recognizer revised its earlier tokens: resync the consumed pointer instead of waiting on tokens that will never come again
  const allKey=all.map(t=>t.c[0]).join('\u0001');
  if(st.cur>0&&prevAllKey){
    const prev=prevAllKey.split('\u0001');
    let i0=-1;
    for(let i=0;i<st.cur&&i<prev.length&&i<all.length;i++)if(prev[i]!==all[i].c[0]){i0=i;break}
    if(i0>=0){
      /* a token he has already been credited with was revised: re-walk from the revision, never
         from the start of the transcript (from zero, the surah's first word was compared with the
         word he was on and he was carded for it: «الصحيح «قُلْ» … أنت قلت «بسم»») */
      st.cur=i0;tent=st.pos;
    }else if(st.cur>all.length){
      /* the interim tail was replaced by a shorter one, which is what every new utterance does:
         what stays consumed is the final prefix, not the whole old transcript */
      st.cur=Math.min(finToks.length,all.length);tent=st.pos;
    }
  }
  /* the recognizer re-delivers the same interim transcript several times a second. Nothing can
     change when the tokens and the consumed pointer are identical, and re-running the whole match
     pass over a long transcript for an identical partial is what made the reveal lag his voice. */
  if(allKey===prevAllKey&&st.cur===prevCur&&!newFin){return}
  prevAllKey=allKey;prevCur=st.cur;
  const evs=step(st,finToks,!hasInterim);
  let errEv=null;
  for(const ev of evs){if(ev.type==='ok'){rev[ev.idx]=true;markWord(words[ev.idx],1);markRange(ev.idx,ev.idx);if(!wordTimes[ev.idx]){wordTimes[ev.idx]=Date.now();firstTryOk++}}else if(ev.type==='err'){errEv=ev;break}}
  if(st.pos>maxPos)maxPos=st.pos;
  if(st.pos>posB){lastProg=Date.now();stallRestarts=0;hideStall()}
  if(showErr>=0&&rev[showErr]){showErr=-1;setPend(null)}
  if(SET.taj){const note=tajCheck();if(note){const tn=$('tajnote');tn.textContent=note;tn.style.display='block';clearTimeout(tn._t);tn._t=setTimeout(()=>{tn.style.display='none'},7000)}}
  const sim2=clone(st);const ev2=step(sim2,all,false);
  tent=sim2.pos;const er=ev2.find(x=>x.type==='err');
  /* whatever this hypothesis showed as recited stays recited */
  if(tent>st.pos){for(let k=st.pos;k<tent&&k<seen.length;k++){seen[k]=true;if(k>seenMax)seenMax=k}markRange(st.pos,tent-1)}
  /* The screen must never claim a word the pointer has not reached. When he recites two ayahs
     without a pause the recognizer sends interim hypotheses only, and the committed pointer, which
     moved only on finals, stayed at the start of ayah 11 while ayahs 11 and 12 were painted green.
     The next card then named ayah 11 and the shaikh played there. The tentative pointer comes from
     the same evidence the paint uses, so it commits: no word is ever green behind the pointer. */
  if(tent>st.pos){
    for(let k=st.pos;k<tent&&k<rev.length;k++)rev[k]=true;
    st.pos=tent;st.cur=sim2.cur;if(st.pos>maxPos)maxPos=st.pos;
    if(st.pos>posB){lastProg=Date.now();stallRestarts=0;hideStall()}
  }
  if(tent>lastTent){lastTent=tent;lastProg=Date.now();stallRestarts=0;hideStall()}
  paint();
  if(st.pos!==savedPos){savedPos=st.pos;queueSave()}
  if(SET.diag)diagUpd();
  if(st.pos>=words.length){finish();return}
  /* park the error, never card it on the spot. A later delivery that no longer shows it does not
     cancel the check (that is what made the first hypothesis win before); the timer re-runs the
     matcher on the transcript as it stands then and drops the error if the word came back. */
  if(!errEv&&er)errEv=er;
  if(errEv)pendPark(errEv);
}

/* ---------- stall guard: a session must never hang ---------- */
const SIL_MS=window.__STALL_SILENCE||18000, NOPROG_MS=window.__STALL_NOPROG||20000, QUIET_MS=window.__STALL_QUIET||12000, TICK_MS=window.__STALL_TICK||1000;
let lastAct=0, lastProg=0, lastTent=0, stallRestarts=0, stallTimer=null, prevAllKey='', prevCur=-1, segsBase=null, stallKind=null, stallMsg='';
function hideStall(){const b=$('stallbar');if(b)b.style.display='none';const m=$('msg');if(m&&stallMsg&&m.textContent===stallMsg)m.textContent='';stallKind=null;stallMsg=''}
function showStall(kind){
  if(!running||busy||paused||!st||!words.length)return;
  kind=kind||'match';
  const bar=$('stallbar'),shown=bar.style.display==='flex';
  if(shown&&stallKind===kind)return;
  const i=Math.min(st.pos,words.length-1),w=words[i];
  const word=w?('«'+w.t+'» — '+(w.ay===0?'البسملة':'آية '+arD(w.ay))):'';
  $('stallWord').textContent=word;
  if(kind==='silent'){
    $('stallWhy').textContent='لا يصلني صوت الآن — توقّفنا عند';
    $('stallHint').textContent='تأكد من الميكروفون، أو تابع القراءة:';
    stallMsg='لا يصلني صوت الآن — تأكد من الميكروفون أو تابع القراءة';
  }else{
    $('stallWhy').textContent='لم تُطابق بعد';
    $('stallHint').textContent='استمع لها، أو تخطَّها، أو تابع القراءة:';
    stallMsg='لم تُطابق بعد كلمة '+word+' — استمع لها أو تخطَّها، أو تابع القراءة';
  }
  $('stallListen').style.display=(!assistAllowed&&sessMode==='final')?'none':'';
  bar.style.display='flex';
  stallKind=kind;
  setMsg(stallMsg);
}
function stallReset(){lastAct=Date.now();lastProg=Date.now();lastTent=st?st.pos:0;stallRestarts=0;hideStall()}
function stallKick(){
  clearInterval(stallTimer);stallReset();
  stallTimer=setInterval(()=>{
    if(!running||busy||paused){lastAct=Date.now();lastProg=Date.now();return}
    if(!st||st.pos>=words.length)return;
    const now=Date.now(), quiet=now-lastAct;
    if(quiet>SIL_MS){          /* nothing arriving at all */
      stallRestarts++;lastAct=now;lastProg=now;lastTent=st.pos;
      /* a recognizer that is listening and simply has nothing to report must not be reopened:
         each reopen is an audible microphone-open in his ear for no reason */
      if(rec&&rec._started){showStall('silent');return}
      try{killRec()}catch(_){}softResetSpeech();try{startRec()}catch(_){}
      if(stallRestarts>=3&&quiet>QUIET_MS)showStall('silent');
      return;
    }
    /* speech is arriving but no word has matched for a while: a matching problem, never blame the mic */
    if(now-lastProg>NOPROG_MS)showStall('match');
  },TICK_MS);
}
function stallStop(){clearInterval(stallTimer);stallTimer=null;hideStall()}


/* read a speech result list defensively: an Android shim may hand us a plain object, a single
   result, or alternatives without .transcript — any of which used to yield zero tokens */
/* delivery counters for the diag panel (counters only, no effect on the word path) */
function dgCount(t0,fresh){
  try{
    const t1=performance.now();
    dgPaintSum+=t1-t0;dgPaintN++;
    if(!dgStartAt)dgStartAt=t1;
    if(dgLastAt){const g=t1-dgLastAt;
      /* a gap longer than five seconds is a pause or a restart, not a slow delivery */
      if(g<5000){dgGapSum+=g;dgGapN++;if(g>dgGapMax)dgGapMax=g}}
    dgLastAt=t1;
    dgTimes.push(t1);while(dgTimes.length&&t1-dgTimes[0]>10000)dgTimes.shift();
    const d=diagN-dgLastTok;
    if(d>1){dgBatchN++;if(d>dgBatchMax)dgBatchMax=d}
    if(d!==0)dgLastTok=diagN;   /* a restart hands us a shorter list: resync, never go negative */
    if(!fresh.length||!fresh[fresh.length-1].fin)dgPartN++;
    if(SET.diag)diagUpd();
  }catch(_){}
}
function readResults(e){
  const out=[];const RL=e&&e.results;if(!RL)return {items:out,ri:0};
  let items=[];
  if(typeof RL.length==='number'&&RL.length>0){for(let i=0;i<RL.length;i++)items.push(RL[i])}
  else if(Array.isArray(RL))items=RL.slice();
  else{const ks=Object.keys(RL).filter(k=>/^\d+$/.test(k)).sort((a,b)=>+a-+b);for(const k of ks)items.push(RL[k])}
  if(!items.length&&(RL.transcript!==undefined||typeof RL==='string'))items=[RL];
  for(let ii=0;ii<items.length;ii++){
    const R=items[ii];
    if(R===undefined||R===null)continue;
    const alts=[];const nalt=(typeof R.length==='number'&&R.length>0)?R.length:1;
    for(let k=0;k<nalt;k++){const alt=R[k]||R;const tx=(alt&&alt.transcript!==undefined)?alt.transcript:alt;
      if(typeof tx!=='string'||!tx)continue;
      const t=tx.split(/\s+/).map(norm).filter(Boolean);if(t.length)alts.push(t)}
    if(alts.length)out.push({alts,fin:!!(R.isFinal!==undefined?R.isFinal:R.final),idx:ii});
  }
  const ri=(e&&typeof e.resultIndex==='number'&&e.resultIndex>0)?e.resultIndex:0;
  return {items:out,ri:ri};
}
/* ---------- recognition lifecycle (from v15) ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let recSeq=0, recErrN=0, resumeSeq=0;
let micNote='—',recEmptyN=0,recStarts=0,lastResultAt=0,recStallN=0,micRebuildNote='';
function killRec(){recSeq++;if(rec){const o=rec;rec=null;try{o.onend=null;o.onresult=null;o.onerror=null;o.abort()}catch(_){}}}
function startRec(){
  killRec();const my=recSeq;const r=new SR();rec=r;r._base=segsBase;segsBase=null;
  recStarts++;let gotResult=false;lastResultAt=Date.now();micNote='يستمع — محاولة '+recStarts;
  if(recStallN>=3)recStallN=0;   /* a deliberate new attempt starts the count over */
  /* the shim in the Android shell can start and then never answer: after 8s with no result at all,
     say so instead of claiming «يسمعك الآن» forever */
  setTimeout(()=>{if(running&&!busy&&!gotResult&&rec===r){micNote='لا نتيجة منذ ٨ ثوانٍ — خدمة التعرف لم تُجب';try{if(SET.diag)diagUpd()}catch(_){}
    /* silence only blames the microphone when the recognizer never even reported listening */
    if(!r._started){if(recStallN<3)setMsg('لم يصل أي صوت من الميكروفون — تأكد من السماح للميكروفون');
      try{if(window.__tasmeeApp)showOpenChrome(true)}catch(_){}}}},8000);
  r.lang='ar-SA';r.continuous=true;r.interimResults=true;r.maxAlternatives=5;
  /* the shell ends and reopens the recognizer by itself at every breath, and that new listen is
     real progress: without this the page counted a healthy quiet session as a dead microphone */
  r._started=false;
  r.onstart=()=>{r._started=true;lastResultAt=Date.now();lastAct=Date.now();recStallN=0;
    micNote='يستمع — محاولة '+recStarts;try{if(SET.diag)diagUpd()}catch(_){}};
  r.onresult=e=>{if(busy||my!==recSeq||rec!==r)return;recErrN=0;gotResult=true;recEmptyN=0;recStallN=0;lastResultAt=Date.now();lastAct=Date.now();if(waiting){waiting=false;setUI()}
   try{
    const t0=performance.now();
    const rd=readResults(e);const fresh=rd.items;
    dStale=false;
    try{const raw=[];for(const it of fresh){const a0=it.alts[0]||[];for(const t of a0)raw.push(t)}
      if(raw.length>=3)dStale=staleTail(raw);}catch(_){}
    diagN=fresh.reduce((n,r)=>n+((r.alts[0]||[]).length),0);diagRaw=fresh.length?(fresh[fresh.length-1].alts[0]||[]).join(' '):'';
    segs=mergeSegs(r._base,fresh,rd.ri);
    onWords();
    dgCount(t0,fresh);
   }catch(err){ /* a throw in the word path must never silence the session */
    diagErr=(err&&err.message?err.message:String(err));
    try{setMsg('خطأ داخلي — افتح لوحة التشخيص من الإعدادات');diagUpd()}catch(_){}
   }};
  r.onend=()=>{if(my!==recSeq||rec!==r)return;if(r._dead)return;
   micNote='انتهى الاستماع'+(gotResult?' (بنتائج)':' (بلا نتائج)');try{if(SET.diag)diagUpd()}catch(_){}
   if(!running||busy)return;
   if(!gotResult){
    /* the recognizer ended without hearing anything: restarting it instantly made the phone blip
       over and over (he called it a continuous tone). Back off, then stop and say so. */
    recEmptyN++;
    /* giving up after six silent segments ended sessions he was still reciting in. Keep trying at a
       slow cadence and tell him plainly; stop only when it is clearly the microphone, not a pause. */
    if(recEmptyN>=20){micNote='توقف بعد '+recEmptyN+' محاولة بلا صوت';setMsg('لم أسمعك — تأكد من الميكروفون ثم اضغط «متابعة»');pauseSession();try{if(SET.diag)diagUpd()}catch(_){}return}
    if(recEmptyN===6)setMsg('لم يصل صوت منذ قليل — ما زلت أحاول، تابع القراءة');
    const d=Math.min(4000,400*Math.pow(2,recEmptyN-1));
    micNote+=' — إعادة بعد '+Math.round(d/100)+' ث';
    setTimeout(()=>{if(running&&!busy&&rec===r){softResetSpeech();r._base=segsBase;segsBase=null;try{r.start()}catch(_){if(rec===r)rec=null;setTimeout(()=>{if(running&&!busy&&!rec)startRec()},600)}}},d);
    return;
   }
   recEmptyN=0;softResetSpeech();r._base=segsBase;segsBase=null;try{r.start()}catch(_){if(rec===r)rec=null;setTimeout(()=>{if(running&&!busy&&!rec)startRec()},600)}};
  r.onerror=e=>{
   micNote='خطأ: '+((e&&e.error)||'؟');try{if(SET.diag)diagUpd()}catch(_){}
   if(e.error==='not-allowed'||e.error==='service-not-allowed'){running=false;releaseWake();setUI();alert('اسمح للميكروفون من إعدادات المتصفح');return}
   if(e.error==='audio-capture'){r._dead=true;pauseSession();return}
   r._dead=true;
   if(!running||busy)return;
   recErrN++;const d=Math.min(20000,700*Math.pow(2,Math.min(recErrN,5)));
   /* a deaf window he cannot see looks like the app ignoring him: say how long the wait is */
   if(d>=2000&&running)try{setMsg('انقطع الاتصال بالتعرف على الكلام — أعيد المحاولة بعد '+arD(Math.round(d/1000))+' ث، تابع القراءة')}catch(_){}
   setTimeout(()=>{if(running&&!busy&&rec===r){softResetSpeech();startRec()}},d);
  };
  try{r.start()}
  catch(_){ /* a refused start must not leave a dead recognizer armed: clear it so the watchdog re-arms the mic */
   if(rec===r){rec=null;segsBase=r._base||segsBase;
    setTimeout(()=>{if(running&&!busy&&!rec)startRec()},600)}
  }
}

/* ---------- audio ---------- */
let aud=null,playGen=0;
function audioURL(suraIdx, ay){
  if(ay===0){ /* basmala: 001001 is the basmala recitation for every listed reciter */
    const rid=SET.riwaya==='warsh'?SET.reciterWarsh:SET.reciterHafs;
    return 'https://everyayah.com/data/'+rid+'/001001.mp3';
  }
  if(SET.riwaya==='warsh'){
    const rid=SET.reciterWarsh;
    let fnum=ay;
    const rc=RECITERS.warsh.find(r=>r.id===rid);
    if(rc&&rc.map==='ab'){ fnum=(ABMAP[String(suraIdx+1)]||{})[String(ay)]; if(!fnum) return null; }
    return 'https://everyayah.com/data/'+rid+'/'+p3(suraIdx+1)+p3(fnum)+'.mp3';
  }
  return 'https://everyayah.com/data/'+SET.reciterHafs+'/'+p3(suraIdx+1)+p3(ay)+'.mp3';
}
function stopAudio(){playGen++;resumeSeq++;if(aud){const a=aud;aud=null;a.onended=null;a.onerror=null;try{a.pause()}catch(_){}}$('stopaud').style.display='none';syncWake()}
function showStopAud(){$('stopaud').style.display='block';syncWake()}
function playOneAyah(suraIdx,ay,done,startMs){
  const url=audioURL(suraIdx,ay);
  if(!url){setMsg('لا يتوفر ملف صوتي لهذه الآية بهذه الرواية/القارئ');done&&done(false);return}
  stopAudio();const g=playGen;const st0=startMs>0?startMs/1000:0;const a=new Audio(url+(st0?'#t='+st0.toFixed(2):''));aud=a;showStopAud();
  if(st0){a.preload='auto';a.addEventListener('loadedmetadata',()=>{if(a.currentTime<st0-0.3)try{a.currentTime=st0}catch(_){}})}
  const fin=ok=>{if(g!==playGen)return;if(a.__fin)return;a.__fin=true;aud=null;$('stopaud').style.display='none';syncWake();if(!ok)setMsg('تعذر تشغيل الصوت (تأكد من الإنترنت أو نزّل السورة من الإعدادات)');done&&done(ok)};
  a.onended=()=>fin(true);a.onerror=()=>fin(false);
  const p=a.play();if(p&&p.catch)p.catch(()=>{if(aud===a)fin(false)});
}
function playAyahs(suraIdx,f,t,done,startMs){
  stopAudio();const g=playGen;const q=[];for(let i=f;i<=t;i++)q.push(i);showStopAud();
  let first=true;
  const stepFn=()=>{if(g!==playGen)return;
   if(!q.length){aud=null;$('stopaud').style.display='none';syncWake();done&&done();return}
   const ay=q.shift();
   const url=audioURL(suraIdx,ay);
   if(!url){stepFn();return}
   const st0=(first&&startMs>0)?startMs/1000:0;first=false;
   const a=new Audio(url+(st0?'#t='+st0.toFixed(2):''));aud=a;
   if(st0){a.preload='auto';a.addEventListener('loadedmetadata',()=>{if(a.currentTime<st0-0.3)try{a.currentTime=st0}catch(_){}})}
   a.onended=()=>{if(g===playGen)stepFn()};
   a.onerror=()=>{if(g!==playGen)return;aud=null;$('stopaud').style.display='none';setMsg('تعذر تشغيل الصوت (تأكد من الإنترنت أو نزّل السورة من الإعدادات)')};
   const p=a.play();if(p&&p.catch)p.catch(()=>{if(aud===a&&a.onerror)a.onerror()});
  };stepFn();
}
let busyTok=0;
function listenThenResume(playFn){
  const wasRunning=running;if(running){busy=true;killRec()}
  const tok=++busyTok;
  /* if the audio never reports ended/error (stalled network on mobile data) the session must not stay deaf */
  const guard=setTimeout(()=>{
    if(tok!==busyTok||!busy)return;
    try{stopAudio()}catch(_){}
    busy=false;
    if(wasRunning&&running){resetSpeech();resumeMic(700)}
  },25000);
  playFn(()=>{if(tok!==busyTok)return;clearTimeout(guard);if(wasRunning&&running){resetSpeech();resumeMic(700)}});
}
window.hearAyah=(suraIdx,ay)=>{ if(!assistAllowed&&sessMode==='final')return; listenThenResume(done=>playOneAyah(suraIdx,ay,done)); };

/* listen-from-word */
let pendPlay=null, lastStall=null;
/* «من الكلمة» may stay, but it must never be the thing that refuses to work when he needs it:
   it is enabled for the whole session, and without a pending correction it does the same thing
   a tap on the word does — start the shaikh at the word he is on. */
function updLW(){const b=$('btnListenWord');if(!b)return;const on=!!(running||paused)&&words.length>0;b.disabled=!on;b.style.opacity=on?'1':'.45';
  b.classList.toggle('hidden', !(running||paused)); }
function setPend(v,clr){pendPlay=v;if(v)lastStall=v;if(clr)lastStall=null;updLW()}

/* ---------- pause / resume / persisted position (from v15) ---------- */
function saveState(){
  try{
   if(!words.length||!st||(!running&&!paused))return;
   /* the range controls travel with the session: restoring the words without them put a hizb
      session's screen back on the boot default range */
   let part=null;try{if(selMode!=='sura'&&$('partSel'))part=+$('partSel').value||null}catch(_){}
   const o={v:2,parts,mode:sessMode,pos:st.pos,rev:rev.map(x=>x?1:0),showErr,
    errCount,pend:pendPlay,last:lastStall,ts:Date.now(),
    sel:selMode,page:(selMode==='page'?curPage:null),part};
   localStorage.setItem(SKEY,JSON.stringify(o));
  }catch(_){}
}
function clearSaved(){try{localStorage.removeItem(SKEY)}catch(_){}}
function queueSave(){if(saveTimer)return;saveTimer=setTimeout(()=>{saveTimer=null;saveState()},600)}
function curWord(){return words[Math.min(Math.max(st?st.pos:0,0),words.length-1)]||null}
function pauseMsg(){
  const w=curWord();
  return 'متوقف مؤقتًا عند '+(w?'كلمة «'+w.t+'» في '+wHere(w):'آخر كلمة')+' — اضغط «▶ متابعة» للاستمرار من نفس المكان';
}
function pauseSession(){
  if(!running)return;
  stallStop();
  running=false;paused=true;busy=false;resumeSeq++;stopFollow();killRec();stopAudio();releaseWake();
  setMsg(pauseMsg());
  setUI();render();saveState();
}
function resumeSession(){
  if(!paused)return;
  if(!SR){alert('المتصفح لا يدعم التعرف على الكلام. استخدم Chrome.');return}
  const wasOffer=restoreOffer;
  paused=false;running=true;busy=false;restoreOffer=false;recStallN=0;
  stopAudio();syncWake();ensureScrollWatch();softResetSpeech();startRec();savedPos=st.pos;
  stallKick();
  const w=curWord();
  setMsg((wasOffer?'كمّلنا من حيث وقفت — ':'')+'تابع من '+(w?'كلمة «'+w.t+'» في '+wHere(w):'آخر كلمة'));
  setUI();render();saveState();
}
function tryRestore(raw){
  let o=null;try{o=raw?JSON.parse(raw):JSON.parse(localStorage.getItem(SKEY)||'null')}catch(_){o=null}
  if(!o||o.v!==2||!Array.isArray(o.rev)||!Array.isArray(o.parts))return false;
  parts=o.parts; sessMode=o.mode||'tasmee';
  applyModeUI();
  /* put the range controls back where the session was before the words are rebuilt: a hizb
     session restored with the boot defaults produced a different word list, the length check
     below then threw the whole session away, and he was left standing at word 0 */
  try{
    if(o.sel&&o.sel!==selMode&&!(SET.riwaya==='warsh'&&o.sel!=='sura')){selMode=o.sel;const ms=$('selMode');if(ms)ms.value=selMode}
    if(o.page)curPage=Math.max(1,Math.min(604,+o.page||1));
    renderModeCtl();
    if(selMode!=='sura'&&o.part){const psel=$('partSel');if(psel)psel.value=String(o.part)}
    if(selMode==='page'){const pn=$('pageNum');if(pn)pn.value=String(curPage)}
  }catch(_){}
  // reflect single-part sessions into the selectors
  if(parts.length===1){const p=parts[0];suraSel.value=p.sura;fromInp.value=p.from;toInp.value=p.to;}
  load();
  if(o.rev.length!==words.length||o.pos>=words.length)return false;
  st.pos=o.pos;tent=st.pos;st.cur=0;rev=o.rev.map(x=>!!x);seen=rev.slice();
  seenMax=-1;for(let i=0;i<seen.length;i++)if(seen[i])seenMax=i;
  /* the pointer can never come back behind the words the saved state says he recited */
  let pr=0;while(pr<words.length&&rev[pr])pr++;
  if(pr>st.pos){st.pos=pr;tent=pr}
  maxPos=st.pos;
  showErr=(o.showErr!=null&&o.showErr>=0&&o.showErr<words.length)?o.showErr:-1;
  errCount=Array.isArray(o.errCount)?o.errCount:[];
  errKeys={};for(let e=0;e<errCount.length;e++)errKeys[errCount[e].sura+':'+errCount[e].ay]=1;
  pendPlay=o.pend||null;lastStall=o.last||null;updLW();
  paused=true;running=false;busy=false;restoreOffer=true;
  setMsg('كمّل من حيث وقفت: '+(curWord()?'كلمة «'+curWord().t+'» في '+wHere(curWord()):'آخر كلمة'));
  setUI();render();
  saveState();   /* load() clears the stored session: put it back so the next reload can restore too */
  return true;
}

/* ---------- finish: report, grading, history, auto-next ---------- */
function repHTML(errs){
  if(!errs.length)return '<li>ما شاء الله، بدون أخطاء ✅</li>';
  return errs.map(e=>'<li>'+(e.ay===0?'البسملة':'آية '+e.ay)+(parts.length>1?' — '+sname(e.sura):'')+': الصحيح «'+e.exp+'»'+(e.said?' وأنت قلت «'+e.said+'»':' (نسيان أو تخطٍّ)')+'</li>').join('');
}
function gradeSession(done){
  /* score what he actually recited: a session ended after nine words must never report
     the whole hizb as recited (it used to score total=words.length and congratulate him) */
  const reached=(done===undefined)?words.length:Math.max(0,Math.min(done,words.length));
  const total=reached;
  const wrong=errCount.length;
  const score=Math.max(0,total-wrong);
  const pct=total?Math.round(100*score/total):0;
  return {total, wrong, score, pct, grade: gradeOf(pct)};
}
function finish(){
  const completedAll=st&&words.length>0&&st.pos>=words.length;
  const errs=errCount.slice();
  const doneN=st?Math.min(words.length,st.pos):0;
  const g=gradeSession(completedAll?words.length:doneN);
  const durSec=sessStart?Math.round((Date.now()-sessStart)/1000):0;
  const p=parts[0];
  /* the end screen is exactly when he wants to look at what he did: keep the words he recited
     revealed and his mistakes marked, until a new session or a new range replaces them */
  /* everything he saw as recited belongs to what this session recited, including words the
     recognizer only ever reported as interim when he stopped */
  for(let i=0;i<words.length;i++){
    const k=wid(words[i]);
    if((rev[i]||seen[i])&&sessMap[k]!==2)sessMap[k]=1;
  }
  ended=true;
  stallStop();
  running=false;busy=false;paused=false;restoreOffer=false;resumeSeq++;stopFollow();killRec();stopAudio();setPend(null,true);syncWake();
  showErr=-1;errCardHide();  /* the session is over and the report takes the screen: the one time the card goes without his swipe */
  clearSaved();savedPos=-1;
  // persist report
  if(words.length){
    HISTORY.push({ts:Date.now(), sura:p.sura+1, from:p.from, to:p.to, parts:parts.length>1?parts.map(x=>[x.sura+1,x.from,x.to]):null,
      mode:sessMode, scope:scopeName(), page:selMode==='page'?curPage:undefined, words:g.total, correct:g.score, mistakes:errs.map(e=>({ay:e.ay,sura:e.sura+1,exp:e.exp,said:e.said})),
      score:g.score, pct:g.pct, durSec, riwaya:SET.riwaya});
    saveHistory();
  }
  const gline=completedAll
    ?('النتيجة: '+g.score+'/'+g.total+' ('+g.pct+'٪) — '+g.grade)
    :('أوقفت الجلسة عند '+arNum(doneN)+' من '+arNum(words.length)+' كلمة — أخطأت في '+arNum(g.wrong)+'. لا نسبة لأن النطاق لم يكتمل.');
  // auto-advance to next page (page-mode tasmee sessions)
  const autoNextPage = SET.autoNext && sessMode==='tasmee' && completedAll && selMode==='page' && curPage<604;
  if(autoNextPage){
    const old=curPage;
    curPage++; const pi=$('pageNum'); if(pi)pi.value=curPage;
    parts=[];load();
    $('report').innerHTML=repHTML(errs);
    $('repExtra').innerHTML='<p><b>'+gline+'</b></p>';
    $('rep').style.display='block';
    setMsg('أتممت صفحة '+arD(old)+' ✅ — التالية: صفحة '+arD(curPage)+' — '+gline);
    setUI();renderProgress();return;
  }
  // auto-advance to next surah (single-surah full-range tasmee sessions)
  const autoNextOk = SET.autoNext && sessMode==='tasmee' && completedAll && selMode==='sura' && parts.length===1 && p.to===suraData(p.sura).a.length && p.sura<113;
  if(autoNextOk){
    const oldName=sname(p.sura);
    suraSel.value=p.sura+1;fromInp.value=1;toInp.value=suraData(p.sura+1).a.length;
    parts=[];load();
    $('report').innerHTML=repHTML(errs);
    $('repExtra').innerHTML='<p><b>'+gline+'</b></p>';
    $('rep').style.display='block';
    setMsg('أتممت '+oldName+' ✅ — التالية: '+sname(p.sura+1)+' — '+gline);
    setUI();renderProgress();return;
  }
  // test mode: repeat missed ayahs once
  if(sessMode==='test'&&completedAll&&errs.length){
    const missAys=[...new Set(errs.map(e=>e.sura+':'+e.ay))];
    parts=missAys.map(k=>{const[s,a]=k.split(':').map(Number);return{sura:s-1,from:a,to:a}});
    sessMode='review-round';
    load();setUI();
    $('report').innerHTML=repHTML(errs);
    $('repExtra').innerHTML='<p><b>'+gline+'</b></p><p>نعيد الآن الآيات التي أخطأت فيها ('+missAys.length+' آية).</p>';
    $('rep').style.display='block';
    setMsg('جولة إعادة على الآيات التي أخطأت فيها — اضغط «ابدأ»');
    renderProgress();return;
  }
  const khatma = completedAll&&((selMode==='page'&&curPage===604)||(parts.length===1&&p.to===suraData(p.sura).a.length&&p.sura===113));
  setUI();
  $('report').innerHTML=repHTML(errs);
  $('repExtra').innerHTML='<p><b>'+gline+'</b>'+(durSec?' — المدة: '+Math.floor(durSec/60)+' د':'')+'</p>';
  $('rep').style.display='block';
  setMsg(completedAll?(khatma?'ختمت المصحف كله، ما شاء الله، تقبّل الله 🤲':'أتممت '+(selMode==='page'?'صفحة '+arD(curPage):'النطاق')+' ✅ — '+gline):('انتهت الجلسة — '+gline));
  render();          /* the revealed words and the mistakes stay on screen after the stop */
  endPos=st.pos;endErrs=errs.slice();endReport=$('report').innerHTML;endExtra=$('repExtra').innerHTML;endMsg=$('msg').textContent;
  /* and land on what he actually did, not on the top of the range */
  try{
    const at=errs.length&&errs[0].idx!==undefined?errs[0].idx:Math.max(0,doneN-1);
    const anchor=document.querySelectorAll('#text .w')[Math.min(at,words.length-1)];
    if(anchor&&anchor.scrollIntoView)anchor.scrollIntoView({block:'center'});
  }catch(_){}
  renderProgress();
}

/* ---------- UI state ---------- */
function setUI(){
  const bM=$('btnMain'),t=$('btnMainTxt'),bP=$('btnPause'),bS=$('btnStop'),m=$('msg');
  if(running){
    bM.classList.add('rec');t.textContent=waiting?'● أستمع… لم يصل شيء بعد':'● يسمعك الآن…';
    bP.classList.remove('hidden');bP.textContent='⏸ إيقاف مؤقت';
    bS.classList.remove('hidden');m.classList.remove('pz');
  }else if(paused){
    bM.classList.remove('rec');t.textContent='▶ متابعة التسميع';
    bP.classList.remove('hidden');bP.textContent='▶ متابعة';
    bS.classList.remove('hidden');m.classList.add('pz');
  }else{
    bM.classList.remove('rec');t.textContent = sessMode==='final'?'ابدأ الاختبار النهائي':sessMode==='test'?'ابدأ الاختبار':sessMode==='review'?'ابدأ المراجعة':'ابدأ التسميع';
    bP.classList.add('hidden');bS.classList.add('hidden');m.classList.remove('pz');
  }
  $('btnReveal').classList.toggle('hidden', !(testHidden&&(running||paused)));
  $('btnListen').classList.toggle('hidden', !(assistAllowed&&(running||paused||true)));
  updLW();
}

/* ---------- main button ---------- */
function startSession(){
  if(paused){resumeSession();return}
  if(!SR){alert('المتصفح لا يدعم التعرف على الكلام. استخدم Chrome.');return}
  stopAudio();errCardHide();sessMap=Object.create(null);ended=false;endPos=0;endErrs=[];endReport='';endExtra='';endMsg='';if(!parts.length)load();else load();
  resetSpeech();dgReset();running=true;busy=false;paused=false;restoreOffer=false;recStallN=0;syncWake();
  ensureScrollWatch();   /* his first touch must count, even before the first paint */
  startRec();
  stallKick();lastTent=st.pos;
  sessStart=Date.now();
  setMsg(sessMode==='test'||sessMode==='final'?'ابدأ القراءة من حفظك…':'ابدأ التلاوة…');
  setUI();
}

/* ---------- wake lock (from v15) ---------- */
let wakeSent=null,wakeVid=null,wakeState='none';
function wakeInd(){const e=$('wakeInd');if(!e)return;
  e.textContent=wakeState==='lock'?'· ☀️':wakeState==='video'?'· ☀️~':'';}
function needWake(){try{return running||$('stopaud').style.display!=='none'}catch(_){return false}}
async function acquireWake(){
  if(wakeSent||wakeVid)return;
  if(navigator.wakeLock&&navigator.wakeLock.request){
   try{
    const s=await navigator.wakeLock.request('screen');wakeSent=s;wakeState='lock';
    s.addEventListener('release',()=>{
     if(wakeSent!==s)return;wakeSent=null;if(wakeState==='lock')wakeState='none';wakeInd();
     if(needWake()&&document.visibilityState==='visible')setTimeout(()=>{if(needWake()&&!wakeSent&&!wakeVid)acquireWake()},1500);
    });
    wakeInd();return
   }catch(_){}
  }
  try{
   if(!wakeVid){
    wakeVid=document.createElement('video');
    wakeVid.muted=true;wakeVid.loop=true;wakeVid.autoplay=true;wakeVid.setAttribute('muted','');
    wakeVid.setAttribute('playsinline','');wakeVid.setAttribute('aria-hidden','true');
    wakeVid.style.cssText='position:fixed;left:-4px;bottom:-4px;width:2px;height:2px;opacity:0.01;pointer-events:none';
    wakeVid.src=WAKEVID;document.body.appendChild(wakeVid);
   }
   wakeVid.currentTime=0;const p=wakeVid.play();if(p&&p.catch)p.catch(()=>{});
   wakeState='video';
  }catch(_){wakeState='none'}
  wakeInd();
}
function releaseWake(){if(wakeSent){const s=wakeSent;wakeSent=null;try{s.release()}catch(_){}}if(wakeVid){try{wakeVid.pause()}catch(_){}}if(wakeState!=='none'){wakeState='none';wakeInd()}}
function syncWake(){if(needWake())acquireWake();else releaseWake()}

/* interruptions pause at the current word (from v15) */
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'){
   if(running)pauseSession();else if(paused)saveState();
   return;
  }
  if(needWake())syncWake();
});
/* the updater may reload the page only when nothing is running: a correction must never be cut off */
window.__tasmeeBusy=function(){return !!(running||busy)};
window.addEventListener('pagehide',()=>{if(running)pauseSession();else if(paused)saveState()});
window.addEventListener('pageshow',e=>{if(!e.persisted)return;if(running)pauseSession()});
document.addEventListener('freeze',()=>{if(running)pauseSession();else if(paused)saveState()});
let busyAt=0,audStuck=0,audCt=-1;
setInterval(()=>{
  if(!running)return;
  if(needWake()&&wakeState==='none'&&document.visibilityState==='visible')acquireWake();
  /* the session says it is listening: make sure a recognizer really is armed, and that it
     is actually answering. A recognizer that sits armed and never returns a word is rebuilt,
     instead of leaving the app claiming «يسمعك الآن» while nothing arrives. */
  if(!busy&&!paused){
    const quiet=lastResultAt?Date.now()-lastResultAt:0;
    if(!rec){lastAct=Date.now();try{startRec()}catch(_){}}
    else if(quiet>12000&&!rec._started){
      recStallN++;
      micNote='لا نتيجة منذ '+Math.round(quiet/1000)+' ث — إعادة تشغيل الميكروفون';
      micRebuildNote='×'+recStallN+' — آخرها بعد '+Math.round(quiet/1000)+' ث بلا نتيجة';
      try{if(SET.diag)diagUpd()}catch(_){}
      /* A recognizer that has been reopened three times and has never answered once is not
         coming back by itself. Each reopen is a native listen, and on his phone that is a
         microphone-open tone in his ear, over and over, with nothing behind it. Stop
         reopening the microphone and hand him two ways out instead. */
      if(recStallN>=3){
        try{killRec()}catch(_){}
        rec=null;
        micNote='الميكروفون لا يستجيب — توقفت المحاولات';
        try{if(SET.diag)diagUpd()}catch(_){}
        pauseSession();
        setMsg('الميكروفون لا يستجيب — اضغط «متابعة» للمحاولة مرة أخرى، أو «افتح في Chrome»');
        showOpenChrome(true);
        return;
      }
      try{killRec()}catch(_){}
      try{startRec()}catch(_){}
    } else if(quiet>5000){
      /* a recognizer that reported listening and has nothing to say is quiet, not dead: no
         microphone reopen, no blame, just a plain «waiting» state that clears on the first word */
      if(rec._started)setWaiting(true);
      micNote='يستمع — محاولة '+recStarts+' — بلا نتائج '+Math.round(quiet/1000)+' ث';
      try{if(SET.diag)diagUpd()}catch(_){}
    }
  }
  if(SET.diag)diagUpd();
  /* the header must be able to show a freeze even when nothing is being painted */
  try{updStats()}catch(_){}
  /* and make sure a stuck busy state (audio that never ended, a cancelled mic resume) cannot silence the session */
  if(busy&&!aud){if(!busyAt)busyAt=Date.now();else if(Date.now()-busyAt>12000){busyAt=0;busy=false;lastAct=Date.now();lastProg=Date.now();try{startRec()}catch(_){}}}
  else busyAt=0;
  /* «الشيخ يتكلم» must never become a state the app cannot leave: an audio element that is
     not playing and not advancing is dead, however long it claims to be playing. While it sits
     there, busy stays true and every recognised word is dropped — the app says it is listening
     and hears nothing. */
  if(busy&&aud){
    const ct=(typeof aud.currentTime==='number')?aud.currentTime:-1;
    if(aud.paused||aud.ended){audStuck=0}
    else if(ct<0||ct===audCt){audStuck++;if(audStuck>=2){audStuck=0;try{stopAudio()}catch(_){};busy=false;busyAt=0;lastAct=Date.now();lastProg=Date.now();if(running){resetSpeech();resumeMic(120)}setMsg('صوت الشيخ لم يبدأ — عدت للاستماع')}}
    else audStuck=0;
    audCt=ct;
  } else {audStuck=0;audCt=-1}
},2500);
