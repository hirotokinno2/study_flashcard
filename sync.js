/* 勉強アプリ 共通：Googleスプレッドシートへの自動保存（人ごと・アプリごと）
   各アプリは読み込む前に window.SYNC_APP = {app, keys, kind} を決めておく */
(function(){
'use strict';
var URL_ = 'https://script.google.com/macros/s/AKfycbxP4kZABodOp_-6wnBv45hjzcBaQFkOVkdovTlFy8N_WAMWCJJ4C-gmF796ainBbHcR/exec';
/* 接続キーは合言葉で暗号化してある（アプリの問題データと同じ合言葉）。
   合言葉を入れた端末では、合言葉から作った鍵が localStorage の PK_ に入っている */
var KEY_ = '', PK_ = 'eiken-chobun-key', KBOX_ = 'CtieFchHyCyTb2nh+ReuSW8m8LmgBMrY9/RIm3Yt3o4eus5SK5mUHC9lpg/K+9y5C4cGsmNaEl2CSXoS';
function un64(t){ var b = atob(t), u = new Uint8Array(b.length); for(var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function openKey(raw){
  var box = un64(KBOX_);
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
    .then(function(k){ return crypto.subtle.decrypt({name:'AES-GCM', iv:box.slice(0,12)}, k, box.slice(12)); })
    .then(function(b){ KEY_ = new TextDecoder().decode(b); return KEY_; });
}
var USERS = ['Kota','Ocha','Kuma'];
var A = window.SYNC_APP;
if(!A) return;
var LS = window.localStorage;
var rawSet = Storage.prototype.setItem;
var rawGet = Storage.prototype.getItem;
function g(k){ try{ return rawGet.call(LS,k); }catch(e){ return null; } }
function s(k,v){ try{ rawSet.call(LS,k,v); return true; }catch(e){ return false; } }
var UK = 'study-user';
var user = g(UK);
if(USERS.indexOf(user) < 0) user = null;
function kInit(){ return 'sync:init:'+A.app+':'+user; }
function kPushed(){ return 'sync:pushed:'+A.app+':'+user; }
function kChanged(){ return 'sync:changed:'+A.app; }
var enabled = /^https?:\/\//.test(URL_);
var state = 'idle', lastOk = 0, timer = null, busy = false, again = false;

/* ---- この端末の記録の読み取り ---- */
function snapKeys(){ var o = {}; A.keys.forEach(function(k){ var v = g(k); if(v !== null) o[k] = v; }); return o; }
function count(keys){
  try{
    if(A.kind === 'keys'){ var c = 0; A.keys.forEach(function(k){ try{ c += Object.keys(JSON.parse(keys[k] || '{}') || {}).length; }catch(e){} }); return c; }
    if(A.kind === 'std'){ var o = JSON.parse(keys[A.keys[0]] || 'null'); if(!o) return 0; var n = 0, S = o.S || {}; for(var id in S) n += (S[id] && S[id].n) || 0; return n; }
    if(A.kind === 'aochart'){ var o2 = JSON.parse(keys[A.keys[0]] || 'null'); if(!o2) return 0; return (o2.hist || []).length || Object.keys(o2.stats || {}).length; }
    if(A.kind === 'eiken'){ var hs = JSON.parse(keys[A.keys[0].replace(/_[a-z]+$/,'')+'_hist'] || '{}'), m = 0; for(var k in hs){ var v = hs[k]; if(v && v.length) m += (v[0]||0) + (v[1]||0); }
      var kn = Object.keys(JSON.parse(keys[A.keys[0].replace(/_[a-z]+$/,'')+'_known'] || '{}')).length; return m || kn; }
  }catch(e){}
  return 0;
}
/* 合言葉が入るまで待つ（合言葉の画面はアプリ本体が出す） */
var keyWait = null;
function needKey(){
  if(KEY_) return Promise.resolve(KEY_);
  if(!keyWait) keyWait = new Promise(function(res){
    var tried = null;
    (function look(){
      var v = g(PK_);
      if(!v || v === tried){ setTimeout(look, 400); return; }
      tried = v;
      Promise.resolve().then(function(){ return openKey(un64(v)); }).then(res, function(){ setTimeout(look, 400); });
    })();
  });
  return keyWait;
}
function changedAt(){ return +(g(kChanged()) || 0); }

/* ---- 圧縮して文字にする（記録の大きさを小さくする） ---- */
function b64(u8){ var bin = ''; for(var i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i+8192)); return btoa(bin); }
function pack(obj){
  var j = JSON.stringify(obj);
  try{ if(window.CompressionStream){ var st = new Blob([j]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Response(st).arrayBuffer().then(function(b){ return 'z' + b64(new Uint8Array(b)); }); } }catch(e){}
  return Promise.resolve('p' + btoa(unescape(encodeURIComponent(j))));
}
function unpack(t){
  if(t[0] === 'z'){ var bin = atob(t.slice(1)), u = new Uint8Array(bin.length); for(var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text().then(JSON.parse); }
  return Promise.resolve(JSON.parse(decodeURIComponent(escape(atob(t.slice(1))))));
}

/* ---- 通信 ---- */
function api(method, body){ return needKey().then(function(){ return call(method, body); }); }
function call(method, body){
  if(body) body.k = KEY_;
  if(method === 'GET'){
    var q = '?k='+encodeURIComponent(KEY_)+'&u='+encodeURIComponent(user)+'&a='+encodeURIComponent(A.app)+'&_='+Date.now();
    return fetch(URL_ + q, {method:'GET', cache:'no-store'}).then(function(r){ return r.json(); });
  }
  return fetch(URL_, {method:'POST', body: JSON.stringify(body), cache:'no-store'}).then(function(r){ return r.json(); });
}

/* ---- 表示（画面右下の小さな表示） ---- */
var pill, panel;
function fmt(t){ if(!t) return '不明'; var d = new Date(t); return (d.getMonth()+1)+'/'+d.getDate()+' '+d.getHours()+':'+('0'+d.getMinutes()).slice(-2); }
function ui(){
  if(!pill){
    pill = document.createElement('button'); pill.type = 'button'; pill.id = 'syncPill';
    pill.style.cssText = 'position:fixed;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));z-index:9998;font:600 12px/1.2 system-ui,sans-serif;padding:7px 11px;border-radius:999px;border:1px solid rgba(0,0,0,.15);background:#fff;color:#234;box-shadow:0 2px 8px rgba(0,0,0,.15);max-width:60vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    pill.onclick = openPanel; document.body.appendChild(pill);
    try{ document.body.style.paddingBottom = 'calc(52px + env(safe-area-inset-bottom))'; }catch(e){}
  }
  var t;
  if(!enabled) t = '☁ 未設定';
  else if(!user) t = '☁ 名前を選ぶ';
  else if(state === 'ok') t = '☁ '+user+' ✓';
  else if(state === 'saving' || state === 'checking') t = '☁ '+user+' …';
  else if(state === 'wait') t = '⚠ '+user+' 未送信';
  else if(state === 'conflict') t = '⚠ 記録を選ぶ';
  else t = '☁ '+user;
  pill.textContent = t;
  pill.style.background = (state === 'wait' || state === 'conflict') ? '#fff4e0' : '#fff';
}
function modal(html){
  var m = document.createElement('div');
  m.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px';
  m.innerHTML = '<div style="background:#fff;color:#123;border-radius:16px;padding:20px;max-width:360px;width:100%;font:15px/1.6 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.3)">'+html+'</div>';
  document.body.appendChild(m); return m;
}
var BTN = 'display:block;width:100%;margin:8px 0 0;padding:12px;border-radius:12px;border:1px solid #bbb;background:#f5f6f8;font:700 16px system-ui,sans-serif;color:#123';
var BTN1 = BTN + ';background:#1f5f4a;color:#fff;border-color:#1f5f4a';

/* ---- 名前を選ぶ（その端末で1回だけ） ---- */
function chooseUser(){
  return new Promise(function(res){
    var m = modal('<b style="font-size:18px">だれが使いますか？</b><div style="margin:6px 0 4px;color:#555;font-size:14px">記録はその人の名前で保存されます。自分の名前を選んでください。</div>'
      + USERS.map(function(u){ return '<button data-u="'+u+'" style="'+BTN+'">'+u+'</button>'; }).join('') + '<div id="syc" style="display:none"></div>');
    m.querySelectorAll('[data-u]').forEach(function(b){ b.onclick = function(){
      var u = b.getAttribute('data-u');
      m.firstChild.innerHTML = '<b style="font-size:18px">'+u+' さんで始めます</b><div style="margin:6px 0;color:#555;font-size:14px">まちがえると、ほかの人の記録とまざります。'+u+' さんで合っていますか？</div><button id="syYes" style="'+BTN1+'">はい、'+u+' です</button><button id="syNo" style="'+BTN+'">選びなおす</button>';
      m.querySelector('#syYes').onclick = function(){ s(UK, u); m.remove(); res(u); };
      m.querySelector('#syNo').onclick = function(){ m.remove(); chooseUser().then(res); };
    }; });
  });
}

/* ---- クラウドの記録をこの端末に入れる ---- */
function applyRemote(obj){
  var keys = obj.keys || {};
  A.keys.forEach(function(k){ if(!(k in keys)) { try{ LS.removeItem(k); }catch(e){} } });
  for(var k in keys){
    var v = keys[k];
    if(A.kind === 'std' && k === A.keys[0]){ try{ var o = JSON.parse(v); o.SV = Date.now(); v = JSON.stringify(o); }catch(e){} }
    s(k, v);
  }
  if(A.kind === 'std'){ /* 予備の保存先（IndexedDB）にも同じものを入れておく */
    return new Promise(function(res){
      try{ var r = indexedDB.open(A.keys[0], 1); r.onupgradeneeded = function(){ r.result.createObjectStore('kv'); };
        r.onsuccess = function(){ try{ var t = r.result.transaction('kv','readwrite'); t.objectStore('kv').put(g(A.keys[0]), 'rec'); t.oncomplete = function(){ r.result.close(); res(); }; t.onerror = function(){ res(); }; }catch(e){ res(); } };
        r.onerror = function(){ res(); }; }catch(e){ res(); }
      setTimeout(res, 1500);
    });
  }
  return Promise.resolve();
}
function finishRestore(remote){
  return applyRemote(remote).then(function(){
    s(kChanged(), String(remote.t || Date.now())); s(kPushed(), String(remote.t || Date.now())); s(kInit(), '1');
    location.reload();
  });
}

/* ---- 送る ---- */
function push(){
  if(!enabled || !user || g(kInit()) !== '1') return;
  if(busy){ again = true; return; }
  busy = true; state = 'saving'; ui();
  var keys = snapKeys(), t = changedAt() || Date.now(), n = count(keys);
  pack({v:1, keys:keys}).then(function(d){
    return api('POST', {u:user, a:A.app, d:d, t:t, n:n});
  }).then(function(r){
    if(!r || !r.ok) throw new Error((r && r.error) || 'ng');
    s(kPushed(), String(t)); lastOk = Date.now(); state = 'ok';
  }).catch(function(){ state = 'wait'; clearTimeout(timer); timer = setTimeout(push, 20000); })
  .then(function(){ busy = false; ui(); if(again){ again = false; push(); } });
}
function schedule(){ clearTimeout(timer); timer = setTimeout(push, 1500); }

/* 記録が書き換わったら自動で送る */
Storage.prototype.setItem = function(k, v){
  rawSet.call(this, k, v);
  if(this === LS && A.keys.indexOf(k) >= 0){
    rawSet.call(LS, kChanged(), String(Date.now()));
    if(user && g(kInit()) === '1') schedule();
  }
};
window.addEventListener('online', function(){ if(state === 'wait') push(); });
document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'hidden' && user && g(kInit()) === '1' && changedAt() > +(g(kPushed()) || 0)) push(); });

/* ---- はじめての接続：この端末とクラウドのどちらを使うか決める ---- */
function conflict(remote, rn){
  state = 'conflict'; ui();
  var keys = snapKeys(), ln = count(keys);
  var m = modal('<b style="font-size:17px">'+user+' さんの記録が2つあります</b><div style="margin:6px 0;color:#555;font-size:14px">どちらか一方を残します。わからないときは「あとで決める」を押して、おうちの人に聞いてください。</div>'
    + '<div style="background:#f5f6f8;border-radius:10px;padding:8px 10px;font-size:14px">この端末：'+ln+'問ぶん（最終 '+fmt(changedAt())+'）<br>クラウド：'+rn+'問ぶん（最終 '+fmt(remote.t)+'）</div>'
    + '<button id="syL" style="'+BTN+'">この端末の記録を残す</button><button id="syR" style="'+BTN+'">クラウドの記録を残す</button><button id="syLater" style="'+BTN+';font-weight:400">あとで決める</button>');
  function sure(label, fn){ m.firstChild.innerHTML = '<b>'+label+'</b><div style="margin:6px 0;color:#555;font-size:14px">もう一方の記録は上書きされます（毎日の控えには残ります）。よろしいですか？</div><button id="syOk" style="'+BTN1+'">はい</button><button id="syBack" style="'+BTN+'">やめる</button>';
    m.querySelector('#syOk').onclick = function(){ m.remove(); fn(); }; m.querySelector('#syBack').onclick = function(){ m.remove(); conflict(remote, rn); }; }
  m.querySelector('#syL').onclick = function(){ sure('この端末の記録を残します', function(){ s(kInit(), '1'); push(); }); };
  m.querySelector('#syR').onclick = function(){ sure('クラウドの記録を残します', function(){ remote.obj.t = remote.t; finishRestore(remote.obj); }); };
  m.querySelector('#syLater').onclick = function(){ m.remove(); };
}
function firstSync(){
  state = 'checking'; ui();
  api('GET').then(function(r){
    if(!r || !r.ok) throw new Error('ng');
    var keys = snapKeys(), ln = count(keys);
    if(!r.d){ s(kInit(), '1'); if(ln > 0 || Object.keys(keys).length){ push(); } else { state = 'ok'; lastOk = Date.now(); ui(); } return; }
    return unpack(r.d).then(function(obj){
      if(ln === 0){ obj.t = r.t; return finishRestore(obj); }
      return pack({v:1, keys:keys}).then(function(dl){
        if(dl === r.d){ s(kInit(), '1'); s(kPushed(), String(changedAt())); state = 'ok'; lastOk = Date.now(); ui(); return; }
        conflict({obj:obj, t:r.t}, r.n || count(obj.keys || {}));
      });
    });
  }).catch(function(){ state = 'wait'; ui(); clearTimeout(timer); timer = setTimeout(firstSync, 20000); });
}

/* ---- 手動のメニュー（右下の表示を押す） ---- */
function openPanel(){
  if(!enabled){ var m0 = modal('<b>クラウド保存はまだ設定されていません</b><div style="margin:6px 0;color:#555;font-size:14px">記録はこの端末にだけ保存されています。</div><button style="'+BTN+'">閉じる</button>'); m0.querySelector('button').onclick = function(){ m0.remove(); }; return; }
  if(!user){ start(); return; }
  if(state === 'conflict'){ firstSync(); return; }
  var m = modal('<b style="font-size:17px">'+user+' さんの記録</b><div style="margin:6px 0;color:#555;font-size:14px">1問答えるごとに、自動でクラウドに保存されます。<br>最後に保存：'+fmt(lastOk)+'<br>接続：'+(KEY_ ? '新しいキー' : '合言葉を待っています')+(state === 'wait' ? '<br><b style="color:#b35c00">いまは送れていません。インターネットにつながると自動で送ります。</b>' : '')+'</div>'
    + '<button id="syNow" style="'+BTN1+'">今すぐ保存する</button><button id="syClose" style="'+BTN+'">閉じる</button>'
    + '<button id="syUser" style="'+BTN+';font-weight:400;font-size:13px;color:#a33">使う人を変える（おうちの人だけ）</button>');
  m.querySelector('#syNow').onclick = function(){ m.remove(); push(); };
  m.querySelector('#syClose').onclick = function(){ m.remove(); };
  m.querySelector('#syUser').onclick = function(){
    m.firstChild.innerHTML = '<b>使う人を変えますか？</b><div style="margin:6px 0;color:#555;font-size:14px">この端末を別の人が使うときだけ押してください。今の記録は '+user+' さんのクラウドに保存済みです。</div><button id="syOk" style="'+BTN+';color:#a33">変える</button><button id="syBack" style="'+BTN1+'">やめる</button>';
    m.querySelector('#syBack').onclick = function(){ m.remove(); };
    m.querySelector('#syOk').onclick = function(){ m.remove(); try{ LS.removeItem(UK); }catch(e){} user = null; state = 'idle'; start(); };
  };
}

function start(){
  ui();
  if(!enabled) return;
  (user ? Promise.resolve(user) : chooseUser()).then(function(u){
    user = u; ui();
    if(g(kInit()) === '1'){
      state = 'ok'; lastOk = +(g(kPushed()) || 0); ui();
      if(changedAt() > +(g(kPushed()) || 0)) push();
    } else {
      firstSync();
    }
  });
}
/* アプリの予備の保存先の読み込みが終わってから始める */
function boot(){ setTimeout(start, 800); }
if(document.readyState === 'complete') boot(); else window.addEventListener('load', boot);
window.__studySync = {push:push, state:function(){ return state; }, user:function(){ return user; }};
})();
