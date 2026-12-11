/* ================= views: tabs, settings, progress, tests, offline, boot ================= */

/* ---------- tabs ---------- */
document.querySelectorAll('#tabs button').forEach(b=>{
  b.onclick=(e)=>{
    document.querySelectorAll('#tabs button').forEach(x=>x.classList.toggle('on',x===b));
    document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on', v.id===b.dataset.v));
    $('actions').style.display=(b.dataset.v==='view-tasmee')?'':'none';
    if(b.dataset.v!=='view-tasmee')errCardHide();
    if(e.isTrusted&&b.dataset.v==='view-tasmee'&&!running&&!paused&&sessMode!=='normal'){
      sessMode='normal';testHidden=false;assistAllowed=true;
      /* a finished session keeps its screen: the words he recited stay revealed and his
         mistakes stay marked when he comes back to the tab */
      if(!ended){parts=[];load();setUI();setMsg('')}
    }
    if(b.dataset.v==='view-progress')renderProgress();
    if(b.dataset.v==='view-settings')renderSettings();
  };
});

/* ---------- themes ---------- */
function applyTheme(){
  document.body.classList.remove('theme-a','theme-b','theme-c');
  document.body.classList.add(SET.theme);
  document.querySelectorAll('#setTheme button').forEach(b=>b.classList.toggle('on', b.dataset.t===SET.theme));
  const meta=document.querySelector('meta[name=theme-color]');
  if(meta) meta.content = SET.theme==='theme-b' ? '#07231b' : '#0a3026';
}
document.querySelectorAll('#setTheme button').forEach(b=>b.onclick=()=>{SET.theme=b.dataset.t;saveSet();applyTheme()});

/* ---------- font size ---------- */
function applyFont(){
  document.body.classList.remove('fs-s','fs-m','fs-l');
  document.body.classList.add('fs-'+(SET.font||'m'));
  document.querySelectorAll('#setFont button').forEach(b=>b.classList.toggle('on', b.dataset.f===(SET.font||'m')));
}
document.querySelectorAll('#setFont button').forEach(b=>b.onclick=()=>{SET.font=b.dataset.f;saveSet();applyFont()});

/* ---------- surah selectors ---------- */
function fillSuraSel(){
  suraSel.innerHTML='';
  /* «القائمة بتتقص في الخط الكبير»: the option label carried the word «سورة» before every name, which
     at the Large font pushed «آل عمران» past the width of the field. The number and the name are
     enough, and the label is short enough to fit at every font size. */
  const label=i=>((i+1)+' - '+sname(i).replace(/^سورة\s+/,'')).trim();
  Q.forEach((s,i)=>{
    const o=document.createElement('option');o.value=i;
    o.textContent=label(i);
    suraSel.appendChild(o);
  });
  const dl=$('dlSura');dl.innerHTML='';
  Q.forEach((s,i)=>{const o=document.createElement('option');o.value=i;o.textContent=label(i);dl.appendChild(o)});
}
suraSel.onchange=()=>{const s=suraData(+suraSel.value);fromInp.value=1;toInp.value=s.a.length;parts=[];load()};
fromInp.onchange=toInp.onchange=()=>{parts=[];load()};

/* ---------- scope selector (surah / mushaf page / juz / hizb / rub) ---------- */
function renderModeCtl(){
  const mc=$('modeCtl');
  $('selbar').style.display=(selMode==='sura')?'':'none';
  if(selMode==='sura'){mc.innerHTML='';return}
  if(selMode==='page'){
    mc.innerHTML='<button class="pgnav" id="pgPrev" aria-label="الصفحة السابقة">‹</button><input id="pageNum" type="number" min="1" max="604" inputmode="numeric" value="'+curPage+'"><button class="pgnav" id="pgNext" aria-label="الصفحة التالية">›</button>';
    $('pageNum').onchange=e=>{curPage=Math.max(1,Math.min(604,+e.target.value||1));e.target.value=curPage;parts=[];load()};
    $('pgPrev').onclick=()=>{if(curPage>1){curPage--;$('pageNum').value=curPage;parts=[];load()}};
    $('pgNext').onclick=()=>{if(curPage<604){curPage++;$('pageNum').value=curPage;parts=[];load()}};
    return;
  }
  const max=selMode==='juz'?30:selMode==='hizb'?60:240;
  let opts='';
  for(let i=1;i<=max;i++){
    const st0=partStart(selMode,i);
    const lab=(selMode==='juz'?('الجزء '+JUZ_ORD[i-1]):(selMode==='hizb'?('الحزب '+arD(i)):('ربع '+arD(i))))+' — '+sname(st0[0]-1)+' '+arD(st0[1]);
    opts+='<option value="'+i+'">'+lab+'</option>';
  }
  mc.innerHTML='<select id="partSel" class="sel">'+opts+'</select>';
  $('partSel').onchange=()=>{parts=[];load()};
}
$('selMode').onchange=e=>{
  selMode=e.target.value;
  renderModeCtl();parts=[];load();
};

/* ---------- riwaya / reciter ---------- */
function applyRiwaya(){
  $('riwayaTag').textContent = SET.riwaya==='warsh'?'ورش':'حفص';
  // mushaf page view is Hafs-only (Warsh pagination differs from the Madinah print)
  if(SET.riwaya==='warsh'&&selMode!=='sura'){selMode='sura';$('selMode').value='sura'}
  $('selMode').disabled=(SET.riwaya==='warsh');
  $('pageNote').style.display=(SET.riwaya==='warsh')?'':'none';
  renderModeCtl();
  const rl=$('setReciter');rl.innerHTML='';
  const list=RECITERS[SET.riwaya];
  const cur=SET.riwaya==='warsh'?SET.reciterWarsh:SET.reciterHafs;
  list.forEach(r=>{const o=document.createElement('option');o.value=r.id;o.textContent=r.name;rl.appendChild(o)});
  rl.value=cur;
  // keep same surah, rebuild text in the new riwaya
  parts=[];load();
}
$('setRiwaya').onchange=e=>{SET.riwaya=e.target.value;saveSet();applyRiwaya();renderSettings()};
$('setReciter').onchange=e=>{
  if(SET.riwaya==='warsh')SET.reciterWarsh=e.target.value;else SET.reciterHafs=e.target.value;
  saveSet();renderSettings();
};

/* ---------- settings view ---------- */
function renderSettings(){
  $('setRiwaya').value=SET.riwaya;
  document.querySelectorAll('#setMode button').forEach(b=>{
    b.classList.toggle('on', b.dataset.m===SET.mode);
    b.onclick=()=>{SET.mode=b.dataset.m;saveSet();syncAutoPlay();renderSettings();setUI()};
  });
  $('setHide').checked=!!SET.hide;
  $('setAutoNext').checked=!!SET.autoNext;
  $('setRepeatErr').checked=!!SET.repeatErr;
  $('setTaj').checked=!!SET.taj;
  const dg=$('setDiag');if(dg)dg.checked=!!SET.diag;
  $('setBsm').checked=!!SET.bsmRec;
  applyTheme();applyFont();
  renderDlList();
  /* the version he is told to check must be readable at the top of this sheet, not hunted for at the bottom */
  const vp=$('verPage'),vs=$('verShell'),vh=$('verHint');
  if(vp)vp.textContent=APP_VER+' · '+APP_CACHE.replace('tasmee-','');
  if(vs)vs.textContent=window.__tasmeeShellVer||'—';
  if(vh)vh.textContent=window.__tasmeeApp
    ? 'لو نسخة الغلاف قديمة، ثبّت أحدث APK. الصفحة تتحدث وحدها.'
    : 'تعمل الآن في المتصفح، لا داخل التطبيق — لذلك لا توجد نسخة غلاف.';
  $('verLine').textContent='تسميع — نسخة '+APP_VER+' · '+APP_CACHE+(window.__tasmeeShellVer?(' · غلاف '+window.__tasmeeShellVer):'')+' — يقارن الكلمات فقط ولا يتحقق من التجويد؛ راجع شيخًا لإتقان الأداء.';
}
$('setHide').onchange=e=>{SET.hide=e.target.checked;saveSet();render()};
$('setAutoNext').onchange=e=>{SET.autoNext=e.target.checked;saveSet()};
$('setRepeatErr').onchange=e=>{SET.repeatErr=e.target.checked;saveSet()};
$('setTaj').onchange=e=>{SET.taj=e.target.checked;saveSet()};
const setDiagEl=$('setDiag');if(setDiagEl)setDiagEl.onchange=e=>{SET.diag=e.target.checked;saveSet();diagShow()};
$('setBsm').onchange=e=>{
  SET.bsmRec=e.target.checked;saveSet();
  // the word list changes with the option, so the running/paused session is rebuilt from the top
  if(running||paused){running=false;paused=false;busy=false;restoreOffer=false;resumeSeq++;killRec();stopAudio();stallStop();releaseWake();clearSaved()}
  parts=[];load();setUI();
  setMsg(SET.bsmRec?'ستسمّع البسملة في أول كل سورة — ابدأ الجلسة':'البسملة للعرض فقط — ابدأ الجلسة');
};
$('btnReset').onclick=()=>{
  if(!confirm('سيمحو هذا سجل الجلسات والدرجات وسجل الأخطاء نهائيًا. متابعة؟'))return;
  HISTORY=[];saveHistory();MISTAKES={};saveMistakes();STORE.del('session');
  renderProgress();alert('تم المسح.');
};

/* ---------- progress view ---------- */
function renderProgress(){
  const total=HISTORY.length;
  const ayat=HISTORY.reduce((a,h)=>a+(h.parts?h.parts.reduce((x,p)=>x+p[2]-p[1]+1,0):(h.to-h.from+1)),0);
  const wsum=HISTORY.reduce((a,h)=>a+h.words,0), csum=HISTORY.reduce((a,h)=>a+h.correct,0);
  $('stSessions').textContent=total;
  $('stAyat').textContent=arNum(ayat);
  $('stAcc').textContent=wsum?Math.round(100*csum/wsum)+'٪':'—';
  const due=dueMistakes();
  $('stDue').textContent=arNum(due.length);
  $('dueCard').style.display=due.length?'block':'none';
  // due list grouped by sura
  const byS={};
  due.forEach(([k,m])=>{(byS[m.sura]=byS[m.sura]||[]).push(m)});
  $('dueList').innerHTML=Object.entries(byS).map(([s,ms])=>'<div class="listrow"><span>'+sname(s-1)+'</span><span class="pill y">'+arNum(ms.length)+' كلمة</span></div>').join('');
  // trend: last 15 sessions accuracy
  const last=HISTORY.slice(-15);
  if(last.length){
    const W=100,H=36,pad=5;
    const vals=last.map(h=>h.pct);
    let lo=Math.min.apply(null,vals), hi=Math.max.apply(null,vals);
    /* scale the axis to the data: scores between 95 and 100 must still read as a trend, not a flat line on a 0-100 axis */
    if(hi-lo<10){const mid=(hi+lo)/2;lo=Math.max(0,Math.round(mid-5));hi=Math.min(100,Math.round(mid+5))}
    if(hi-lo<1)hi=lo+1;
    const yOf=v=>H-pad-((v-lo)/(hi-lo))*(H-2*pad);
    const xy=last.map((h,i)=>{const x=last.length>1?(i/(last.length-1))*W:W/2;return [x,yOf(h.pct)]});
    const pts=xy.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
    const dots=xy.map(p=>'<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="1.3" fill="var(--green-500)"/>').join('');
    $('trend').innerHTML='<svg viewBox="0 0 100 36" style="width:100%;height:96px" preserveAspectRatio="none">'+
      '<line x1="0" y1="'+(H-pad)+'" x2="100" y2="'+(H-pad)+'" stroke="var(--line)" stroke-width=".4"/>'+
      '<polyline points="'+pts+'" fill="none" stroke="var(--green-500)" stroke-width="1.4" stroke-linejoin="round"/>'+dots+'</svg>'+
      '<div class="small">دقة آخر '+last.length+' جلسة (اليمين الأقدم) — من '+arNum(lo)+'٪ إلى '+arNum(hi)+'٪</div>';
  } else $('trend').innerHTML='<p class="small">لا توجد جلسات بعد — ابدأ أول تسميع.</p>';
  // suggestions
  $('suggest').innerHTML=buildSuggestions().map(s=>'<li>'+s+'</li>').join('');
  // per-sura grades
  const agg=suraGrades();
  const rows=Object.entries(agg).sort((a,b)=>a[1].correct/a[1].words - b[1].correct/b[1].words);
  $('suraGrades').innerHTML=rows.length?rows.map(([k,a])=>{
    const pct=Math.round(100*a.correct/a.words);
    const sura=+k.split(':')[1];
    return '<div class="listrow"><span>'+sname(sura-1)+'</span><span class="pill '+(pct>=90?'g':pct>=70?'y':'r')+'">'+pct+'٪ · '+gradeOf(pct)+'</span></div>';
  }).join(''):'<p class="small">لا درجات بعد.</p>';
  // history
  const MODE_NAME={tasmee:'تسميع',test:'اختبار',final:'اختبار نهائي',mut:'متشابهات',review:'مراجعة أخطاء','review-round':'إعادة أخطاء'};
  $('history').innerHTML=HISTORY.length?HISTORY.slice().reverse().slice(0,30).map(h=>{
    const d=new Date(h.ts);
    /* Latin digits, like the rest of the UI: Arabic-Indic ٥ renders as a circle and reads as a zero */
    const dd=d.toLocaleDateString('ar-EG-u-nu-latn',{day:'numeric',month:'short'})+' '+d.toLocaleTimeString('ar-EG-u-nu-latn',{hour:'2-digit',minute:'2-digit'});
    const where=h.parts?('عدة مواضع'):(sname(h.sura-1)+' '+h.from+'–'+h.to);
    return '<div class="listrow"><span>'+dd+' — '+(MODE_NAME[h.mode]||h.mode)+'<br><span class="small">'+where+' ('+(h.riwaya==='warsh'?'ورش':'حفص')+')</span></span><span class="pill '+(h.pct>=90?'g':h.pct>=70?'y':'r')+'">'+h.pct+'٪</span></div>';
  }).join(''):'<p class="small">لا توجد جلسات محفوظة بعد.</p>';
}
function arNum(n){return String(n)}
function buildSuggestions(){
  const out=[];
  const ms=Object.values(MISTAKES).filter(m=>m.riwaya===SET.riwaya&&m.count>0);
  if(!HISTORY.length){out.push('ابدأ بجلسة تسميع قصيرة (صفحة أو أقل) يوميًا بدل جلسة طويلة متقطعة.');return out}
  // most-mistaken surahs
  const byS={};
  ms.forEach(m=>{byS[m.sura]=(byS[m.sura]||0)+m.count});
  const worst=Object.entries(byS).sort((a,b)=>b[1]-a[1])[0];
  if(worst&&worst[1]>0)out.push('أكثر سورة أخطأت فيها هي '+sname(worst[0]-1)+' ('+arNum(worst[1])+' خطأ) — خصص لها جلسة مراجعة هذا الأسبوع.');
  const due=dueMistakes();
  if(due.length)out.push('عندك '+arNum(due.length)+' كلمة مستحقة للمراجعة — ابدأ بها من تبويب «تقدّمي» قبل أي تسميع جديد.');
  const recent=HISTORY.slice(-5);
  const avg=recent.reduce((a,h)=>a+h.pct,0)/Math.max(1,recent.length);
  if(avg<80)out.push('متوسط دقتك في آخر جلسات '+Math.round(avg)+'٪ — قصّر النطاق (٥–١٠ آيات) وكرر نفس النطاق حتى تتجاوز ٩٠٪.');
  else if(avg>=95)out.push('دقتك ممتازة ('+Math.round(avg)+'٪) — وسّع النطاق أو جرّب «الاختبار النهائي» على سورة كاملة.');
  // repeated same-word mistakes
  const rep=ms.filter(m=>m.count>=3);
  if(rep.length)out.push('كلمات تكرر الخطأ فيها '+arNum(rep.length)+' مرات أو أكثر (مثل «'+rep[0].word+'») — اكتبها وردّدها وردًا يوميًا حتى تثبت.');
  if(ms.some(m=>{const o=Object.values(MISTAKES).find(x=>x!==m&&x.sura!==m.sura&&x.word===m.word);return o}))
    out.push('بعض أخطائك في آيات متشابهة — جرّب «اختبار المتشابهات» من تبويب «اختبار».');
  return out;
}
$('btnReview').onclick=()=>{
  const due=dueMistakes();
  if(!due.length)return;
  const byAy={};
  due.forEach(([k,m])=>{if(m.ayah<1)return;const kk=m.sura+':'+m.ayah;byAy[kk]=m});
  parts=Object.keys(byAy).map(k=>{const[s,a]=k.split(':').map(Number);return{sura:s-1,from:a,to:a}});
  if(!parts.length){setMsg('المستحق للمراجعة كله في البسملة — سمّع سورة من أولها لمراجعتها');return}
  parts.sort((a,b)=>a.sura-b.sura||a.from-b.from);
  sessMode='review';testHidden=false;assistAllowed=true;
  document.querySelector('#tabs button[data-v="view-tasmee"]').click();
  load();setUI();
  setMsg('مراجعة '+parts.length+' موضع خطأ — اضغط «ابدأ المراجعة»');
};

/* ---------- tests ---------- */
function applyModeUI(){
  testHidden=(sessMode==='test'||sessMode==='final');
  assistAllowed=(sessMode!=='final');
}
$('btnTestMode').onclick=()=>{
  sessMode='test';applyModeUI();parts=[];
  document.querySelector('#tabs button[data-v="view-tasmee"]').click();
  load();setUI();
  setMsg('وضع الاختبار: النص مخفي — اقرأ من حفظك. «اكشف الآية» متاح عند الحاجة.');
};
$('btnFinalTest').onclick=()=>{
  sessMode='final';applyModeUI();parts=[];
  document.querySelector('#tabs button[data-v="view-tasmee"]').click();
  load();setUI();
  setMsg('الاختبار النهائي: بلا كشف ولا استماع — النتيجة بالدرجات في النهاية.');
};
$('btnReveal').onclick=()=>{
  // reveal current ayah temporarily
  const w=curWord();if(!w)return;
  // temporarily disable hiding and re-render, then re-hide after 4s
  const was=testHidden;testHidden=false;render();
  setTimeout(()=>{testHidden=was;render()},4000);
};
/* mutashabihat test */
let mutQueue=[], mutIdx=0, mutScore=0, mutResults=[];
$('btnMutTest').onclick=()=>{
  const n=+$('mutCount').value||10;
  const shuffled=MUT.slice().sort(()=>Math.random()-0.5);
  mutQueue=shuffled.slice(0,n);mutIdx=0;mutScore=0;mutResults=[];
  sessMode='mut';
  nextMut();
};
function nextMut(){
  if(mutIdx>=mutQueue.length){
    // done
    const pct=Math.round(100*mutScore/Math.max(1,mutQueue.length));
    $('testResult').style.display='block';
    $('testResultBody').innerHTML='<p class="bignum">'+mutScore+' / '+mutQueue.length+' ('+pct+'٪)</p>'+
      '<p>'+gradeOf(pct)+'</p>'+
      mutResults.map(r=>'<div class="listrow"><span>'+r.q+'</span><span class="pill '+(r.ok?'g':'r')+'">'+(r.ok?'صحيح':'خطأ')+'</span></div>').join('');
    HISTORY.push({ts:Date.now(),sura:0,from:0,to:0,mode:'mut',words:mutQueue.length,correct:mutScore,mistakes:[],score:mutScore,pct,durSec:0,riwaya:SET.riwaya});
    saveHistory();
    sessMode='normal';applyModeUI();
    document.querySelector('#tabs button[data-v="view-test"]').click();
    return;
  }
  const q=mutQueue[mutIdx++];
  // he recites the twin ayah (s2:a2) after seeing s1:a1
  parts=[{sura:q.s2-1,from:q.a2,to:q.a2}];
  document.querySelector('#tabs button[data-v="view-tasmee"]').click();
  load();
  // show the source ayah as a prompt
  testHidden=false;assistAllowed=false;
  const src=suraData(q.s1-1).a[q.a1-1];
  $('heard').innerHTML='السؤال '+mutIdx+'/'+mutQueue.length+': هذه الآية من '+sname(q.s1-1)+' ('+q.a1+'):<br><b style="font-size:19px">'+src+'</b><br>اقرأ الآية المشابهة لها من '+sname(q.s2-1)+' ('+q.a2+') من حفظك:';
  setUI();setMsg('اقرأ الآية من '+sname(q.s2-1)+' ثم سننتقل للسؤال التالي تلقائيًا');
}
/* hook: in mut mode, finishing the single ayah scores and advances */
const _finish=finish;
finish=function(){
  if(sessMode==='mut'){
    const errs=errCount.slice();
    const ok=errs.length===0;
    const q=mutQueue[mutIdx-1];
    mutResults.push({q:sname(q.s2-1)+' '+q.a2, ok});
    if(ok)mutScore++;
    running=false;busy=false;paused=false;resumeSeq++;killRec();stopAudio();syncWake();clearSaved();
    setTimeout(nextMut,900);
    return;
  }
  _finish();
};

/* ---------- offline downloads ---------- */
const AUDIO_CACHE='tas16-audio';
async function dlList(){
  try{
    const c=await caches.open(AUDIO_CACHE);
    const keys=await c.keys();
    const per={};
    keys.forEach(r=>{const m=r.url.match(/(\d{3})\d{3}\.mp3/);if(m)per[m[1]]=(per[m[1]]||0)+1});
    return per;
  }catch(_){return{}}
}
async function renderDlList(){
  const per=await dlList();
  const entries=Object.entries(per);
  $('dlList').innerHTML=entries.length?entries.map(([s,n])=>{
    return '<div class="listrow"><span>'+sname(+s-1)+'</span><span class="small">'+n+' ملف</span><button class="btn smallb warn" data-delsura="'+s+'">حذف</button></div>';
  }).join(''):'<p class="small">لا توجد تنزيلات بعد.</p>';
  document.querySelectorAll('[data-delsura]').forEach(b=>b.onclick=async()=>{
    const c=await caches.open(AUDIO_CACHE);
    const keys=await c.keys();
    for(const r of keys){if(r.url.includes('/'+b.dataset.delsura))await c.delete(r)}
    renderDlList();
  });
}
$('btnDl').onclick=async()=>{
  const si=+$('dlSura').value;
  const s=suraData(si);
  const total=s.a.length;
  const c=await caches.open(AUDIO_CACHE);
  $('btnDl').disabled=true;
  let done=0, fail=0;
  $('btnDl').textContent='جارٍ التنزيل… 0/'+total;
  for(let a=1;a<=total;a++){
    const url=audioURL(si,a);
    if(!url){done++;continue}
    try{
      const hit=await c.match(url);
      if(!hit){const res=await fetch(url);if(res.ok)await c.put(url,res);else fail++}
    }catch(_){fail++}
    done++;
    if(done%5===0||done===total)$('btnDl').textContent='جارٍ التنزيل… '+done+'/'+total;
  }
  $('btnDl').disabled=false;
  $('btnDl').textContent='تنزيل صوتيات السورة';
  setMsg('');
  renderDlList();
  alert(fail?('اكتمل مع '+fail+' ملفات تعذرت (تحقق من الإنترنت)'):'تم تنزيل '+sname(si)+' كاملة — تعمل الآن بلا إنترنت.');
};
$('btnClearDl').onclick=async()=>{await caches.delete(AUDIO_CACHE);renderDlList()};

/* ---------- tajweed prototype (timing only, honest) ---------- */
function tajCheck(){
  // compare user's per-word pace vs Husary's for the current ayah; madd words flagged if much shorter
  if(!SET.taj||!hasTimings())return null;
  const w=curWord();if(!w)return null;
  const tm=timingsFor(w.sura,w.ay);if(!tm||tm.length<2)return null;
  const k=ayStart(Math.min(st.pos,words.length-1));
  const j0=st.pos-k;
  if(j0<1||j0>=tm.length)return null;
  const husPrev=tm[j0-1],husCur=tm[j0];
  const husDur=husCur-husPrev;
  const tPrev=wordTimes[st.pos-1],tCur=wordTimes[st.pos];
  if(!tPrev||!tCur)return null;
  const usrDur=tCur-tPrev;
  const word=words[st.pos];
  const hasMadd=/[اوي]/.test(word.n.slice(1));
  if(hasMadd&&husDur>900&&usrDur<husDur*0.45){
    return 'تنبيه تجريبي: قرأت «'+word.t+'» أسرع كثيرًا من الشيخ الحصري — ربما قصرت المد. هذا قياس توقيت فقط وليس حكم تجويد.';
  }
  return null;
}

/* ---------- wiring main buttons ---------- */
$('btnMain').onclick=startSession;
$('btnPause').onclick=()=>{if(paused)resumeSession();else pauseSession()};
$('btnStop').onclick=()=>finish();
$('btnReset2').onclick=()=>{running=false;paused=false;restoreOffer=false;busy=false;resumeSeq++;killRec();stopAudio();releaseWake();load();setUI()};
$('btnListen').onclick=()=>{
  const p0=parts[0]||{sura:+suraSel.value,from:Math.max(1,+fromInp.value||1),to:Math.min(suraData(+suraSel.value).a.length,Math.max(1,+toInp.value||1))};
  /* «بيجيب لي من أول ما بدأت»: start where he is standing, not at the start of the range */
  const i=(st&&words.length)?Math.min(st.pos,words.length-1):-1;
  const w=(i>=0)?words[i]:null;
  const p=(w&&parts.find(x=>x.sura===w.sura&&w.ay>=x.from&&w.ay<=x.to))||p0;
  if(w&&p&&w.sura===p.sura){
    let j0=0;for(let k=i-1;k>=0&&words[k].ay===w.ay&&words[k].sura===w.sura;k--)j0++;
    let cnt=0;for(let k=i-j0;k<words.length&&words[k].ay===w.ay&&words[k].sura===w.sura;k++)cnt++;
    const sm=wordStartMs(w.sura,w.ay,j0,cnt);
    setMsg('استمع من كلمة «'+w.t+'»…');
    listenThenResume(done=>playAyahs(w.sura,w.ay,p.to,done,sm));
  }else{
    setMsg('استمع للنطاق…');
    listenThenResume(done=>playAyahs(p.sura,p.from,p.to,done));
  }
};
$('stallListen').onclick=()=>{
  if(!st||!words.length)return;
  const i=Math.min(st.pos,words.length-1),w=words[i];if(!w)return;
  let j0=0;for(let k=i-1;k>=0&&words[k].ay===w.ay&&words[k].sura===w.sura;k--)j0++;
  busy=true;killRec();stopAudio();hideStall();
  let cnt=0;for(let k=i-j0;k<words.length&&words[k].ay===w.ay&&words[k].sura===w.sura;k++)cnt++;
  const sm=wordStartMs(w.sura,w.ay,j0,cnt);
  setMsg('استمع…');
  playOneAyah(w.sura,w.ay,()=>{render();setMsg('تابع من كلمة «'+w.t+'»');resetSpeech();resumeMic(700)},sm);
};
$('stallSkip').onclick=()=>{
  if(!st||!words.length)return;
  const i=Math.min(st.pos,words.length-1),w=words[i];
  hideStall();
  if(w){rev[i]=true;st.pos++;errCount.push({ay:w.ay,sura:w.sura,exp:w.t,said:'(تخطّي)'});logMistake(SET.riwaya,w.sura+1,w.ay,w.t,'(تخطّي)')}
  softResetSpeech();
  if(st.pos>=words.length){finish();return}
  render();renderStrip();lastAct=Date.now();lastProg=Date.now();stallRestarts=0;
  try{killRec()}catch(_){}startRec();
  setMsg('تخطّينا الكلمة — تابع من «'+(words[st.pos]?words[st.pos].t:'')+'»');
};
$('stallRetry').onclick=()=>{
  hideStall();softResetSpeech();lastAct=Date.now();lastProg=Date.now();stallRestarts=0;
  try{killRec()}catch(_){}startRec();
  const w=words[Math.min(st.pos,words.length-1)];
  setMsg('أعد من كلمة «'+(w?w.t:'')+'»');
};
$('btnListenWord').onclick=()=>{
  const ps=pendPlay||lastStall;
  /* no pending correction: act on the word he is standing on, exactly like a tap on it */
  if(!ps){if(running||paused)seekToWord(st.pos);return}
  if(!(running||paused))return;
  const ay=ps.ay,j0=ps.j0,okT=ps.okT,sw=ps.sura;
  busy=true;killRec();stopAudio();
  let cnt=0;for(let k=0;k<words.length;k++){if(words[k].sura===sw&&words[k].ay===ay)cnt++}
  const sm=wordStartMs(sw,ay,j0,cnt);
  setMsg('استمع…');
  playOneAyah(sw,ay,(ok)=>{
    if(ok){showErr=-1;setPend(null);render();setMsg(paused?pauseMsg():(okT?'تابع من كلمة «'+(words[st.pos]?words[st.pos].t:'')+'»':'أعد الآية من أولها'))}
    else{setMsg('تعذر تشغيل الصوت — تحقق من الإنترنت أو نزّل السورة من الإعدادات، ثم اضغط على الكلمة نفسها')}
    if(!paused){resetSpeech();resumeMic(700)}
  },sm);
};
$('stopaud').onclick=()=>{
  const wasErr=showErr>=0;stopAudio();setPend(null);
  if(running&&busy){showErr=-1;render();setMsg(wasErr?(errWord?'تابع من الكلمة المعلّمة':'أعد الآية من أولها'):'');resetSpeech();resumeMic(700)}
};

/* ---------- boot ---------- */
function boot(){
  fillSuraSel();
  try{diagShow()}catch(_){}
  applyTheme();
  syncAutoPlay();
  suraSel.value=0;fromInp.value=1;toInp.value=suraData(0).a.length;
  renderModeCtl();
  /* the saved session has to be read BEFORE applyRiwaya() rebuilds a range: its load() calls
     clearSaved(), so on every page load the stored session was deleted before tryRestore could
     ever see it. A reload in the middle of a hizb therefore came back as the boot default range
     at word 0 with everything he recited gone, and his next words were scored against the first
     word of the hizb — the reset he reported in hizb 13, the card naming the opening word. */
  const saved=(()=>{try{return localStorage.getItem(SKEY)}catch(_){return null}})();
  applyRiwaya();
  if(!tryRestore(saved)){parts=[];load()}
  setUI();renderSettings();renderProgress();
  if(window.__tasmeeApp){const hl=$('hintLine');if(hl)hl.style.display='none'}
  else $('hintLine').textContent='افتح الصفحة في Chrome واسمح للميكروفون. التعرف على الكلام يحتاج إنترنت. البرنامج يقارن الكلمات فقط ولا يتحقق من التجويد.';
}
boot();
window.__TASMEE_OK=true;

/* ---------- the Android shell's native recognizer: its own state, and a way out ---------- */
window.__tasmeeNativeNote=function(note){const el=$('dgShell');if(el)el.textContent=note||'—'};
/* the shell's raw error code and locale, each on its own row so a restart's 'listening'
   cannot hide them the way it hid the error code */
window.__tasmeeErrN=0;
window.__tasmeeErrNote=function(code){window.__tasmeeErrN++;const el=$('dgNErr');if(el)el.textContent=(code||'—')+' ×'+window.__tasmeeErrN};
window.__tasmeeLocaleNote=function(info){const el=$('dgLoc');if(!el)return;
  const ar=(info&&info.arabic)||[];
  el.textContent=(info&&info.chosen?info.chosen:'—')+' · '+(ar.length?ar.length+' عربية: '+ar.slice(0,4).join(', '):'لا لغات عربية في الجهاز')};
window.__tasmeeLvlNote=function(db){const el=$('dgLvl');if(el)el.textContent=(db===null||db===undefined?'—':String(db))};
function shellCall(name,arg){try{return window.flutter_inappwebview&&window.flutter_inappwebview.callHandler(name,arg)}catch(_){return null}}
function showOpenChrome(on){const b=$('openChrome');if(b)b.style.display=on?'block':'none'}
let stallRearms=0;
window.__tasmeeStalled=function(){
  window.__tasmeeNativeNote('توقف الغلاف بعد ٦ محاولات بلا صوت');
  setMsg('لم يصل صوت — أعيد تشغيل الميكروفون');
  showOpenChrome(true);
  /* the shell gives up after six silent segments; the page re-arms it instead of leaving him
     with a dead session, a few times, and then points at Chrome */
  if(stallRearms<6){
    stallRearms++;
    setTimeout(()=>{
      if(!running)return;
      try{killRec()}catch(_){}
      setTimeout(()=>{if(running&&!busy){try{startRec()}catch(_){}}},400);
    },2000);
  } else setMsg('الميكروفون لا يصل منه صوت داخل التطبيق — افتحه في Chrome وتابع');
};
(function(){
  const b=$('openChrome');
  if(b)b.onclick=()=>{shellCall('openChrome',{url:location.href})};
  const p=shellCall('shellVer');
  if(p&&p.then)p.then(v=>{window.__tasmeeShellVer=v;try{renderSettings()}catch(_){}}).catch(()=>{});
})();
