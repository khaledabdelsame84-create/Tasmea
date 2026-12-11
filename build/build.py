#!/usr/bin/env python3
"""Assemble the single-file Tasmea index.html from build/src + data assets."""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'build' / 'src'
VER = '17.46'
CACHE = (ROOT / 'sw.js').read_text(encoding='utf-8').split("const CACHE = '")[1].split("'")[0]

def read(p): return (SRC / p).read_text(encoding='utf-8')

hafs = (ROOT / 'build/hafs.json').read_text(encoding='utf-8').strip()
tm = (ROOT / 'build/timings.json').read_text(encoding='utf-8').strip()
warsh = (ROOT / 'build/warsh.json').read_text(encoding='utf-8').strip()
ab = (ROOT / 'build/ab_map.json').read_text(encoding='utf-8').strip()
mut = (ROOT / 'build/mutashabihat.json').read_text(encoding='utf-8').strip()
pages = (ROOT / 'build/pages.json').read_text(encoding='utf-8').strip()

# warsh.json is {sura: [ayahs]} -> convert to array-of-arrays
warsh_obj = json.loads(warsh)
warsh_arr = [warsh_obj[str(i)] for i in range(1, 115)]
warsh = json.dumps(warsh_arr, ensure_ascii=False, separators=(',', ':'))

head = f'''<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><!-- tasmee v{VER} --><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#0a3026">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="تسميع">
<link rel="apple-touch-icon" href="icons/apple-touch-icon-180.png">
<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">
<title>تسميع — مراجعة الحفظ</title>
<style>
{read('style.css')}
</style></head><body class="theme-c">
'''

data_js = f'''<script>
const APP_VER='{VER}';
const APP_CACHE='{CACHE}';
const Q={hafs};
const TM={tm};
const WARSH={warsh};
const ABMAP={ab};
const MUT={mut};
const PG={pages};
</script>
'''

app_js = '<script>\n' + '\n'.join([
    read('wakevid.js'), read('engine.js'), read('store.js'),
    read('session.js'), read('views.js')
]) + '\n</script>\n'


watchdog = '''<script>
function __tasWd(){
  if (window.__TASMEE_OK) return;
  var d=document.createElement('div');
  d.style.cssText='position:fixed;inset:0;z-index:9999;background:#0a3026;color:#f4f1e6;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:Tahoma,Arial,sans-serif;text-align:center;padding:24px;font-size:20px;line-height:2';
  d.textContent='حدث خطأ في تحميل التطبيق — اضغط هنا لإعادة التحميل';
  d.onclick=function(){
    try{navigator.serviceWorker.getRegistrations().then(function(rs){rs.forEach(function(r){r.unregister()});});}catch(e){}
    try{caches.keys().then(function(ks){ks.forEach(function(k){caches.delete(k)});});}catch(e){}
    setTimeout(function(){location.reload(true)},400);
  };
  document.body.appendChild(d);
}
window.addEventListener('load',function(){setTimeout(__tasWd,2500)});
setTimeout(__tasWd,12000);
</script>
'''

sw_reg = '''<script>
/* A new build must reach him without him knowing what a service worker is. The page registers
   sw.js, asks for an update on every load and every minute, and when a new worker takes control
   it reloads itself — but only when no session is running, so a correction is never cut off.
   A paused session is safe: it is saved and restored on the way back in. */
if ('serviceWorker' in navigator) {
  var __updTaken=false;
  function __idleForUpdate(){
    try{return !(window.__tasmeeBusy&&window.__tasmeeBusy())}catch(e){return true}
  }
  function __takeUpdate(){
    if(__updTaken)return;
    if(!__idleForUpdate()){setTimeout(__takeUpdate,10000);return}
    __updTaken=true;
    try{location.reload()}catch(e){}
  }
  navigator.serviceWorker.addEventListener('controllerchange',function(){setTimeout(__takeUpdate,300)});
  window.addEventListener('load',function(){
    navigator.serviceWorker.register('sw.js',{scope:'./',updateViaCache:'none'}).then(function(reg){
      function ping(){try{reg.update()}catch(e){}}
      ping();setInterval(ping,60000);
    }).catch(function(){});
    navigator.serviceWorker.getRegistrations().then(function(rs){rs.forEach(function(r){try{r.update()}catch(e){}})});
  });
}
</script>
</body></html>
'''

out = head + watchdog + read('body.html') + '\n' + data_js + app_js + sw_reg
(ROOT / 'index.html').write_text(out, encoding='utf-8')
print('wrote index.html:', len(out.encode('utf-8')), 'bytes')
