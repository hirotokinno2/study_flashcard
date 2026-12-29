/* 勉強アプリのトップ：毎日の目標の達成状況（人ごと）
   記録は Google スプレッドシート（各アプリの自動保存）から読み取る。
   アプリの追加・目標の初期値の変更は、下の APPS を書きかえる。 */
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
var USERS = ['Ocha','Kuma','Kota'];
/* app：保存名、kind：記録の形、goal：1日に正解させる数（初期値）、unit：数え方 */
var APPS = [
  {app:'eiken',         name:'英検準1級',     kind:'eiken',  key:'eikenp1_rev_kid_daily', goal:100, unit:'問'},
  {app:'eiken_chobun',  name:'準1級 長文',    kind:'yaku',   key:'eiken-chobun-log-v1',   goal:1,   unit:'題'},
  {app:'eiken_tango_chobun', name:'準1級 単熟語長文', kind:'yaku', key:'eiken-tango-chobun-log-v1', goal:1, unit:'題'},
  {app:'eiken_listening', name:'準1級 リスニング', kind:'yaku', key:'eiken-listening-log-v1', goal:5, unit:'題'},
  {app:'eiken_speaking', name:'スピーキング', kind:'yaku', key:'eiken-speaking-log-v1', goal:5, unit:'個', users:['Ocha']},
  {app:'self_coach',    name:'準1級 過去問',  kind:'yaku',   key:'self-coach-log-v1',     goal:8,   unit:'問', users:['Ocha','Kuma']},
  {app:'math_cards',    name:'数学カード',     kind:'math',   key:'mathcards-kids-v1',     goal:6,   unit:'問'},
  {app:'gendai_daimon', name:'現代文 大問',    kind:'gendai', key:'gendai2-kid-v1',        goal:1,   unit:'大問'},
  {app:'kobun',         name:'古文単語',       kind:'std',    key:'kobun550-kid-v1',       goal:20,  unit:'問'},
  {app:'kanbun',        name:'漢文',           kind:'std',    key:'kanbun100-kid-v1',      goal:5,   unit:'問'},
  {app:'butsuri_sogo',  name:'物理 総合',      kind:'std',    key:'phys-sogo-kid-v1',      goal:5,   unit:'問'},
  {app:'kagaku_sogo',   name:'化学 総合',      kind:'std',    key:'chem-sogo-kid-v1',      goal:5,   unit:'問'},
  {app:'kagaku_fuyu',   name:'化学 冬課題',    kind:'std',    key:'chem-fuyu-kid-v1',      goal:60,  unit:'問', users:['Ocha','Kuma']},
  {app:'joho_sogo',     name:'情報Ⅰ 総合',    kind:'std',    key:'joho-sogo-kid-v1',      goal:10,  unit:'問'},
  /* users：この人だけに表示する。ノーヒントで訳せた例文の数を、1日に同じ例文は1回として数える */
  {app:'eiken_ichi_check',  name:'1級 例文',       kind:'yaku',   key:'eiken1-log-v1',         goal:20,  unit:'題', users:['Kota']},
  {app:'eiken_yosho',   name:'1級 洋書風',     kind:'eiken',  key:'eiken_yosho_kid_daily', goal:100, unit:'問', users:['Kota']},
  {app:'eiken_chobun_ichi', name:'1級 長文',   kind:'yaku',   key:'eiken-chobun-ichi-log-v1', goal:1, unit:'題', users:['Kota']},
  {app:'eiken_tango_ichi', name:'1級 単熟語長文', kind:'yaku', key:'eiken-tango-ichi-log-v1', goal:1, unit:'題', users:['Kota']},
  {app:'eiga_eigo',     name:'くだけた英会話', kind:'yaku', key:'eiga-eigo-log-v1', goal:1, unit:'題', users:['Kota']},
  {app:'eiken_writing', name:'準1級 ライティング', kind:'yaku', key:'eiken-pre1w-log-v1',  goal:20,  unit:'題', users:['Kota'], mode:'r'}
];
function apps(){ return APPS.filter(function(a){ return !a.users || a.users.indexOf(user) >= 0; }); }
var GOAL_APP = 'mokuhyo';            /* 目標の変更を人ごとに保存する場所 */
var LS = window.localStorage;
function g(k){ try{ return LS.getItem(k); }catch(e){ return null; } }
function s(k,v){ try{ LS.setItem(k,v); }catch(e){} }
var root = document.getElementById('kiroku'); if(!root) return;
var user = USERS.indexOf(g('study-user')) >= 0 ? g('study-user') : (g('kiroku-view') || USERS[0]);
if(USERS.indexOf(user) < 0) user = USERS[0];
var data = {}, goals = {}, loading = false, err = '', fetchedAt = 0, view = {days:14, app:APPS[0].app, edit:false};

/* ---------- 通信・展開 ---------- */
function unpack(t){
  if(!t) return Promise.resolve(null);
  if(t[0] === 'z'){ var bin = atob(t.slice(1)), u = new Uint8Array(bin.length); for(var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text().then(JSON.parse); }
  return Promise.resolve(JSON.parse(decodeURIComponent(escape(atob(t.slice(1))))));
}
function b64(u8){ var bin = ''; for(var i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i+8192)); return btoa(bin); }
function pack(obj){
  var j = JSON.stringify(obj);
  try{ if(window.CompressionStream){ var st = new Blob([j]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Response(st).arrayBuffer().then(function(b){ return 'z' + b64(new Uint8Array(b)); }); } }catch(e){}
  return Promise.resolve('p' + btoa(unescape(encodeURIComponent(j))));
}
function getApp(u, a){
  var q = '?k='+encodeURIComponent(KEY_)+'&u='+encodeURIComponent(u)+'&a='+encodeURIComponent(a)+'&_='+Date.now();
  return fetch(URL_ + q, {cache:'no-store'}).then(function(r){ return r.json(); }).then(function(r){
    if(!r || !r.ok) throw new Error((r && r.error) || 'ng');
    return unpack(r.d);
  });
}

/* ---------- 日付 ---------- */
function dk(t){ var d = new Date(t); return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2); }
function addDays(k, n){ var p = k.split('-'); var d = new Date(+p[0], +p[1]-1, +p[2] + n); return dk(d.getTime()); }
function dow(k){ var p = k.split('-'); return new Date(+p[0], +p[1]-1, +p[2]).getDay(); }
function md(k){ var p = k.split('-'); return (+p[1])+'/'+(+p[2]); }
var WD = ['日','月','火','水','木','金','土'];
function weekStart(k){ var w = dow(k); return addDays(k, -((w + 6) % 7)); }   /* 月曜はじまり */

/* ---------- 記録 → 日ごとの {解いた数, 正解数} ---------- */
function daily(a, obj){
  var out = {};   /* day -> {n, c, sub:{n,c}} */
  if(!obj || !obj.keys) return out;
  var raw = obj.keys[a.key]; if(raw == null) return out;
  var o; try{ o = JSON.parse(raw); }catch(e){ return out; }
  function add(day, ok){ var r = out[day] || (out[day] = {n:0, c:0}); r.n++; if(ok) r.c++; }
  if(a.kind === 'std'){
    var DY = (o && o.DY) || {};
    for(var day in DY){ (DY[day].ev || []).forEach(function(e){ add(day, e[3] === 1); }); }
  } else if(a.kind === 'eiken'){
    for(var d2 in o){ var v = o[d2] || {}; out[d2] = {n: v.n || 0, c: v.ok || 0}; }
  } else if(a.kind === 'math'){
    (o.hist || []).forEach(function(h){ add(dk(h.t), h.r === 'ok'); });
  } else if(a.kind === 'yaku'){
    var seen = {}, okd = {};
    for(var lk in o){ var e = o[lk] || {}; if(!e.t || !e.id) continue; if(a.mode && e.m !== a.mode) continue;
      var day4 = dk(e.t), r4 = out[day4] || (out[day4] = {n:0, c:0}), sk = day4 + '|' + e.id;
      if(!seen[sk]){ seen[sk] = 1; r4.n++; }
      if(e.s === '0' && !okd[sk]){ okd[sk] = 1; r4.c++; } }
  } else if(a.kind === 'gendai'){
    /* 小問の解答・正解を数え、その日のうちに全小問を正解した大問を「達成した大問」とする */
    var qn = o.qn || {}, okset = {};
    (o.hist || []).forEach(function(h){ var day = dk(h.t); add(day, !!h.ok); if(h.ok){ (okset[day] = okset[day] || {})[h.q] = 1; } });
    for(var day3 in out){
      var per = {}; for(var q in (okset[day3] || {})){ var dm = q.replace(/-\d+$/,''); per[dm] = (per[dm] || 0) + 1; }
      var full = 0; for(var dm2 in per){ if(qn[dm2] && per[dm2] >= qn[dm2]) full++; }
      out[day3] = {n: out[day3].n, c: full, sub: {n: out[day3].n, c: out[day3].c}};
    }
  }
  return out;
}

/* ---------- 読み込み ---------- */
var reqId = 0;
function load(force){
  var my = ++reqId; loading = true; err = '';
  var u = user;
  var cache = g('kiroku-cache:'+u);
  if(cache && !force){ try{ var c = JSON.parse(cache); data = c.data || {}; goals = c.goals || {}; fetchedAt = c.at || 0; }catch(e){} }
  render();
  var jobs = apps().map(function(a){
    return getApp(u, a.app).then(function(obj){ return [a.app, daily(a, obj), null]; }).catch(function(e){ return [a.app, null, e.message]; });
  });
  jobs.push(getApp(u, GOAL_APP).then(function(o){ return ['__goals', (o && o.goals) || {}, null]; }).catch(function(e){ return ['__goals', null, e.message]; }));
  Promise.all(jobs).then(function(rs){
    if(my !== reqId) return;
    var nd = {}, bad = [];
    rs.forEach(function(r){ if(r[0] === '__goals'){ if(r[1]) goals = r[1]; return; } if(r[1]) nd[r[0]] = r[1]; else { bad.push(r[0]); if(data[r[0]]) nd[r[0]] = data[r[0]]; } });
    data = nd; fetchedAt = Date.now();
    if(bad.length) err = '一部の記録を読み込めませんでした（' + bad.length + '件）。通信状態を確かめて「更新」を押してください。';
    s('kiroku-cache:'+u, JSON.stringify({data:data, goals:goals, at:fetchedAt}));
    loading = false; render();
  });
}
function goalOf(a){ var v = goals[a.app]; return (typeof v === 'number' && v >= 0) ? v : a.goal; }

/* ---------- 表示 ---------- */
function esc(t){ return String(t).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
function cell(a, day){ var r = (data[a.app] || {})[day]; return r || {n:0, c:0}; }
function render(){
  var today = dk(Date.now());
  var h = '<div class="kr-head"><b>毎日の目標</b><span class="kr-users">' + USERS.map(function(u){ return '<button data-ku="'+u+'" class="'+(u===user?'on':'')+'">'+u+'</button>'; }).join('') + '</span></div>';
  h += '<div class="kr-sub">' + (loading ? '読み込み中…' : (fetchedAt ? '更新：' + new Date(fetchedAt).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '')) +
       ' <button data-kact="reload" class="kr-link">更新</button> <button data-kact="edit" class="kr-link">目標を変える</button></div>';
  if(err) h += '<div class="kr-err">' + esc(err) + '</div>';
  if(view.edit) h += editHTML();

  /* 今日 */
  var met = 0;
  h += '<div class="kr-card"><div class="kr-t">今日（' + md(today) + ' ' + WD[dow(today)] + '）</div>';
  apps().forEach(function(a){
    var r = cell(a, today), G = goalOf(a), ok = G > 0 && r.c >= G; if(ok) met++;
    var pct = G > 0 ? Math.min(100, r.c / G * 100) : 0;
    var sub = a.kind === 'gendai' ? '小問 正解' + ((r.sub||{}).c||0) + '・解答' + ((r.sub||{}).n||0) : '解答' + r.n;
    h += '<div class="kr-row"><span class="kr-nm">' + esc(a.name) + '</span><span class="kr-bar"><i style="width:'+pct+'%;background:'+(ok?'#2e8b57':'#d9a441')+'"></i></span>' +
         '<span class="kr-v">' + (ok ? '✓ ' : '') + '<b>' + r.c + '</b>/' + G + '<small>' + a.unit + '</small><br><small>' + sub + '</small></span></div>';
  });
  h += '<div class="kr-sum">達成 ' + met + ' / ' + apps().length + ' アプリ</div></div>';

  /* 週ごと */
  h += '<div class="kr-card"><div class="kr-t">週ごとの達成（月〜日、目標は1日の7倍）</div><div class="kr-scroll"><table class="kr-tb"><tr><th>週</th>' + apps().map(function(a){ return '<th>' + esc(a.name) + '</th>'; }).join('') + '</tr>';
  var ws = weekStart(today);
  for(var w = 0; w < 6; w++){
    var s0 = addDays(ws, -7*w), label = md(s0) + '〜' + md(addDays(s0, 6)) + (w === 0 ? '<br><small>今週</small>' : '');
    h += '<tr><th>' + label + '</th>';
    apps().forEach(function(a){
      var c = 0, n = 0, days = 0, G = goalOf(a);
      for(var i = 0; i < 7; i++){ var dd = addDays(s0, i); if(dd > today) continue; var r = cell(a, dd); c += r.c; n += r.n; if(G > 0 && r.c >= G) days++; }
      var WG = G * 7, ok = WG > 0 && c >= WG;
      h += '<td class="' + (ok ? 'ok' : (w === 0 ? 'now' : (c ? 'ng' : ''))) + '"><b>' + c + '</b>/' + WG + (ok ? ' ✓' : '') + '<br><small>達成' + days + '日・解答' + n + '</small></td>';
    });
    h += '</tr>';
  }
  h += '</table></div><div class="kr-note">緑＝週の目標を達成。今週は途中経過です。</div></div>';

  /* 日ごとの表 */
  h += '<div class="kr-card"><div class="kr-t">日ごとの記録 <span class="kr-tg">' + [14,28,56].map(function(n){ return '<button data-kdays="'+n+'" class="'+(view.days===n?'on':'')+'">'+n+'日</button>'; }).join('') + '</span></div>';
  h += '<div class="kr-scroll"><table class="kr-tb"><tr><th>日付</th>' + apps().map(function(a){ return '<th>' + esc(a.name) + '<br><small>目標' + goalOf(a) + a.unit + '</small></th>'; }).join('') + '<th>達成</th></tr>';
  for(var d = 0; d < view.days; d++){
    var day = addDays(today, -d), cnt = 0, wd = dow(day);
    var row = '';
    apps().forEach(function(a){ var r = cell(a, day), G = goalOf(a), ok = G > 0 && r.c >= G; if(ok) cnt++;
      row += '<td class="' + (ok ? 'ok' : (r.n ? 'ng' : '')) + '"><b>' + r.c + '</b><br><small>' + (a.kind === 'gendai' ? '小問' + ((r.sub||{}).c||0) + '/' + r.n : '解答' + r.n) + '</small></td>'; });
    h += '<tr><th class="' + (wd === 0 ? 'sun' : wd === 6 ? 'sat' : '') + '">' + md(day) + ' ' + WD[wd] + '</th>' + row + '<td><b>' + cnt + '</b>/' + apps().length + '</td></tr>';
  }
  h += '</table></div><div class="kr-note">上の数字＝正解数（現代文は全小問を正解した大問の数）、下＝解答数（解き直しも数える）。緑＝その日の目標を達成。</div></div>';

  /* グラフ */
  h += '<div class="kr-card"><div class="kr-t">グラフ（直近' + view.days + '日）</div><div class="kr-apps">' + apps().map(function(a){ return '<button data-kapp="'+a.app+'" class="'+(view.app===a.app?'on':'')+'">'+esc(a.name)+'</button>'; }).join('') + '</div>' + chart() + '</div>';
  root.innerHTML = h;
}
function chart(){
  var a = apps().filter(function(x){ return x.app === view.app; })[0] || apps()[0], G = goalOf(a), today = dk(Date.now());
  var days = []; for(var i = view.days - 1; i >= 0; i--) days.push(addDays(today, -i));
  var vals = days.map(function(d){ return cell(a, d); });
  var mx = Math.max(G, 1); vals.forEach(function(v){ mx = Math.max(mx, v.n, v.c); }); mx = Math.ceil(mx * 1.1);
  var W = 340, H = 180, L = 30, R = 6, T = 10, B = 26, bw = (W - L - R) / days.length, y = function(v){ return T + (H - T - B) * (1 - v / mx); };
  var svg = '<svg viewBox="0 0 '+W+' '+H+'" width="100%" style="max-width:560px">';
  [0, .5, 1].forEach(function(f){ var v = Math.round(mx * f); svg += '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#e3ded2"/><text x="'+(L-4)+'" y="'+(y(v)+4)+'" font-size="10" text-anchor="end" fill="#888">'+v+'</text>'; });
  vals.forEach(function(v, i){ var x = L + i * bw + bw * .15, w = bw * .7;
    svg += '<rect x="'+x+'" y="'+y(v.n)+'" width="'+w+'" height="'+(y(0)-y(v.n))+'" fill="#d8e2ec"/>';
    svg += '<rect x="'+x+'" y="'+y(v.c)+'" width="'+w+'" height="'+(y(0)-y(v.c))+'" fill="'+(G>0&&v.c>=G?'#2e8b57':'#d9a441')+'"/>';
    if(days.length <= 14 || i % Math.ceil(days.length/14) === 0) svg += '<text x="'+(x+w/2)+'" y="'+(H-10)+'" font-size="9" text-anchor="middle" fill="#888">'+md(days[i])+'</text>'; });
  if(G > 0) svg += '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(G)+'" y2="'+y(G)+'" stroke="#c0392b" stroke-dasharray="4 3"/><text x="'+(W-R)+'" y="'+(y(G)-3)+'" font-size="10" text-anchor="end" fill="#c0392b">目標 '+G+'</text>';
  svg += '</svg>';
  return svg + '<div class="kr-note"><span style="color:#2e8b57">■</span>正解（目標達成）　<span style="color:#d9a441">■</span>正解（未達成）　<span style="color:#9fb3c8">■</span>解答数' + (a.kind === 'gendai' ? '（現代文の解答数は小問、正解は大問）' : '') + '</div>';
}
function editHTML(){
  return '<div class="kr-card kr-edit"><div class="kr-t">' + esc(user) + ' さんの1日の目標（正解させる数）</div>' +
    apps().map(function(a){ return '<label><span>' + esc(a.name) + '</span><input type="number" min="0" max="999" inputmode="numeric" data-kg="' + a.app + '" value="' + goalOf(a) + '"> ' + a.unit + '</label>'; }).join('') +
    '<button data-kact="savegoal" class="kr-btn">保存する</button><button data-kact="cancel" class="kr-link">やめる</button><div class="kr-note">目標は人ごとに保存され、どのiPhoneから見ても同じになります。</div></div>';
}
function saveGoals(){
  var ng = {}; root.querySelectorAll('[data-kg]').forEach(function(i){ var v = Math.max(0, Math.round(+i.value || 0)); ng[i.getAttribute('data-kg')] = v; });
  var u = user; goals = ng; view.edit = false; render();
  pack({v:1, goals:ng}).then(function(d){
    return fetch(URL_, {method:'POST', cache:'no-store', body: JSON.stringify({k:KEY_, u:u, a:GOAL_APP, d:d, t:Date.now(), n:0})}).then(function(r){ return r.json(); });
  }).then(function(r){ if(!r || !r.ok) throw new Error('ng'); s('kiroku-cache:'+u, JSON.stringify({data:data, goals:goals, at:fetchedAt})); })
  .catch(function(){ err = '目標を保存できませんでした。通信状態を確かめて、もう一度保存してください。'; view.edit = true; render(); });
}
root.addEventListener('click', function(e){
  var b = e.target.closest('button'); if(!b) return;
  if(b.dataset.ku){ user = b.dataset.ku; s('kiroku-view', user); data = {}; goals = {}; fetchedAt = 0; view.edit = false; load(false); return; }
  if(b.dataset.kdays){ view.days = +b.dataset.kdays; render(); return; }
  if(b.dataset.kapp){ view.app = b.dataset.kapp; render(); return; }
  var k = b.dataset.kact;
  if(k === 'reload') load(true);
  else if(k === 'edit'){ view.edit = !view.edit; render(); }
  else if(k === 'cancel'){ view.edit = false; render(); }
  else if(k === 'savegoal') saveGoals();
});
/* ---------- 合言葉（この端末で最初の1回だけ） ---------- */
var SALT_ = 'xsIF0KL7snSv++HIirHJWA==', waiting = false;
function tryStored(){
  var v = g(PK_); if(!v) return Promise.reject(new Error('none'));
  return Promise.resolve().then(function(){ return openKey(un64(v)); });
}
function gate(){
  waiting = true;
  root.innerHTML = '<div class="kr-head"><b>毎日の目標</b></div><form class="kr-card kr-edit" id="krGate"><div class="kr-t">合言葉を入れてください</div>' +
    '<div style="font-size:13px;line-height:1.6">この端末で最初の1回だけ必要です。わからないときは、おうちの人に聞いてください。</div>' +
    '<input id="krPw" type="text" aria-label="合言葉" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" style="display:block;width:100%;box-sizing:border-box;margin:8px 0 0;padding:10px;font-size:16px;text-align:left">' +
    '<button class="kr-btn" id="krGo">開く</button><div class="kr-note" id="krMsg" role="status" style="font-size:13px"></div></form>';
  document.getElementById('krGate').onsubmit = function(e){
    e.preventDefault();
    var p = document.getElementById('krPw').value.toLowerCase().trim().split(/[\s\-・、,]+/).join(' '), msg = document.getElementById('krMsg'), go = document.getElementById('krGo');
    if(!p) return;
    go.disabled = true; msg.textContent = '確かめています';
    var raw;
    crypto.subtle.importKey('raw', new TextEncoder().encode(p), 'PBKDF2', false, ['deriveBits'])
      .then(function(m){ return crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:un64(SALT_), iterations:600000}, m, 256); })
      .then(function(b){ raw = new Uint8Array(b); return openKey(raw); })
      .then(function(){ s(PK_, b64(raw)); waiting = false; load(false); })
      .catch(function(){ msg.textContent = '合言葉が違います。つづりを確かめてください。'; go.disabled = false; });
  };
}
function begin(){ return tryStored().then(function(){ waiting = false; load(false); }); }
/* アプリのほうで合言葉を入れて戻ってきたとき */
window.addEventListener('pageshow', function(){ if(waiting) begin().catch(function(){}); });
begin().catch(gate);
})();
