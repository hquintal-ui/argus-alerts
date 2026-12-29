(function () {
'use strict';
var API = 'https://hughes-quintal.app.n8n.cloud/webhook/sophia-chat/api';
var $ = function (id) { return document.getElementById(id); };
var store = { get: function (k) { try { return localStorage.getItem('sophia_' + k) || ''; } catch (e) { return ''; } }, set: function (k, v) { try { if (v) localStorage.setItem('sophia_' + k, v); else localStorage.removeItem('sophia_' + k); } catch (e) {} } };
var qs = new URLSearchParams(location.search);
var S = { t: store.get('t'), name: store.get('name'), msgs: [], chat: '', files: [], busy: false, speak: store.get('speak') === '1', prompt: null, rec: null };
var TABS = qs.get('tabs') || ''; // shown beside the alarms: '1' in the one app, 'test' in its test copy
var tab = { get: function (k) { try { return sessionStorage.getItem('sophia_' + k) || ''; } catch (e) { return ''; } }, set: function (k, v) { try { sessionStorage.setItem('sophia_' + k, v); } catch (e) {} } };
if (TABS) { $('toAlarms').href = TABS === 'test' ? '../both/' : '../'; $('tabs').hidden = false; $('tabs').lastChild.onclick = function (e) { e.preventDefault(); }; }
var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
var id = function () { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12)); };
var show = function (el, on) { $(el).hidden = !on; };
var hint = function (t, bad) { $('hint').textContent = t; $('hint').className = bad ? 'bad' : ''; };
var HINT = $('hint').textContent;

function api(body) {
  body.t = S.t;
  return fetch(API, { method: 'POST', body: new URLSearchParams({ payload: JSON.stringify(body) }) }).then(function (r) {
    if (!r.ok) throw new Error('The server answered with error ' + r.status);
    return r.json();
  }).then(function (j) { if (j && j.signin) { signedOut(j.message); throw new Error(j.message); } return j; });
}

// ---------- sign in ----------
function signedOut(msg) { S.t = ''; S.msgs = []; store.set('t', ''); store.set('name', ''); view(); $('smsg').textContent = msg && msg !== 'Please sign in.' ? msg : ''; }
function view() {
  var inn = !!S.t;
  show('signin', !inn); show('log', inn); show('composer', inn); show('side', inn); show('menu', inn); show('fresh', inn); show('speak', inn);
  $('who').textContent = inn ? 'Signed in as ' + S.name : 'Finance and Argus';
  show('getApp', inn && !standalone && !TABS);
}
$('send').onclick = function () {
  var e = $('email').value.trim(); if (!/^\S+@\S+\.\S+$/.test(e)) { $('smsg').textContent = 'Type your full email address.'; return; }
  var b = $('send'); b.disabled = true; $('smsg').textContent = 'Sending...';
  api({ action: 'send_code', email: e }).then(function (j) { $('smsg').textContent = j.message; if (j.ok) { show('s1', false); show('s2', true); $('code').value = ''; $('code').focus(); } }).catch(function (x) { $('smsg').textContent = x.message + '. Try again.'; }).finally(function () { b.disabled = false; });
};
$('verify').onclick = function () {
  var b = $('verify'); b.disabled = true; $('smsg').textContent = 'Checking...';
  api({ action: 'verify', email: $('email').value.trim(), code: $('code').value, device: (standalone ? 'App, ' : 'Browser, ') + (navigator.platform || '') }).then(function (j) {
    if (!j.ok) { $('smsg').textContent = j.message; return; }
    S.t = j.t; S.name = j.name; store.set('t', j.t); store.set('name', j.name); $('smsg').textContent = ''; show('s1', true); show('s2', false); view(); newChat(); load();
  }).catch(function (x) { $('smsg').textContent = x.message + '. Try again.'; }).finally(function () { b.disabled = false; });
};
$('back').onclick = function () { show('s1', true); show('s2', false); $('smsg').textContent = ''; };
$('email').onkeydown = function (e) { if (e.key === 'Enter') $('send').click(); };
$('code').onkeydown = function (e) { if (e.key === 'Enter') $('verify').click(); };
$('out').onclick = function () { api({ action: 'signout' }).catch(function () {}); signedOut(); };

// ---------- the little formatter ----------
var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
function inline(s) {
  return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:]|$)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}
function md(t) {
  var L = String(t || '').split('\n'), out = [], i = 0;
  var cells = function (l) { return l.trim().replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); }); };
  while (i < L.length) {
    var l = L[i];
    if (!l.trim()) { i++; continue; }
    if (/\|/.test(l) && /^\s*\|?\s*:?-{2,}/.test(L[i + 1] || '')) {
      var h = cells(l), body = []; i += 2; while (i < L.length && /\|/.test(L[i])) body.push(cells(L[i++]));
      var num = h.map(function (x, k) { return body.length && body.every(function (r) { return /^[-+$(]?(?:US|C)?[\s$]*[\d.,]+\s*[%)xX]?$|^n\/a$|^$/.test((r[k] || '').replace(/\*/g, '')); }); });
      out.push('<div class="tw"><table><thead><tr>' + h.map(function (c, k) { return '<th' + (num[k] ? ' class="n"' : '') + '>' + inline(c) + '</th>'; }).join('') + '</tr></thead><tbody>' + body.map(function (r) { return '<tr>' + h.map(function (x, k) { return '<td' + (num[k] ? ' class="n"' : '') + '>' + inline(r[k]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>'); continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      var ol = /^\s*\d/.test(l), it = []; while (i < L.length && /^\s*([-*•]|\d+[.)])\s+/.test(L[i])) it.push('<li>' + inline(L[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, '')) + '</li>');
      out.push((ol ? '<ol>' : '<ul>') + it.join('') + (ol ? '</ol>' : '</ul>')); continue;
    }
    var p = []; while (i < L.length && L[i].trim() && !/^\s*([-*•]|\d+[.)])\s+/.test(L[i]) && !(/\|/.test(L[i]) && /^\s*\|?\s*:?-{2,}/.test(L[i + 1] || ''))) p.push(inline(L[i++].replace(/^#+\s*/, '')));
    out.push('<p>' + p.join('<br>') + '</p>');
  }
  return out.join('');
}

// ---------- chat ----------
var TRY = ['How are the portfolios doing today?', 'Which open positions are closest to their stop?', 'How did yGANG do this month?', 'What is the news on our biggest loser?'];
function when(iso) { return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
function render() {
  tab.set('chat', S.chat);
  var log = $('log'), l = S.msgs.filter(function (m) { return m.chat === S.chat; });
  if (!l.length) {
    log.innerHTML = '<div class="empty"><h2>What do you want to know' + (S.name ? ', ' + esc(S.name) : '') + '?</h2><p>I look at the Argus ledger, live quotes, scores and news when you ask. You can type, talk, or add a file.</p>' + TRY.map(function (t) { return '<button class="try">' + esc(t) + '</button>'; }).join('') + '</div>';
    Array.prototype.forEach.call(log.querySelectorAll('.try'), function (b) { b.onclick = function () { ask(b.textContent, false); }; });
  } else {
    log.innerHTML = l.map(function (m) {
      return '<div class="me">' + esc(m.q) + (m.files ? '<small>With ' + esc(m.files) + '</small>' : '') + '</div><div class="her" data-id="' + esc(m.id) + '">' + (m.st === 'pending' ? '<p class="wait">Looking at the data...</p>' : md(m.a)
        + '<div class="foot"><span>' + esc(when(m.at)) + '</span><button data-say="' + esc(m.id) + '">Read aloud</button><button data-copy="' + esc(m.id) + '">Copy</button>' + (m.sources || []).map(function (s) { return /^https:\/\//.test(s.url) ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '</a>' : ''; }).join('') + '</div>') + '</div>';
    }).join('');
    Array.prototype.forEach.call(log.querySelectorAll('[data-say]'), function (b) { b.onclick = function () { if (speechSynthesis.speaking) { hush(); return; } say(find(b.dataset.say).a, true); }; });
    Array.prototype.forEach.call(log.querySelectorAll('[data-copy]'), function (b) { b.onclick = function () { navigator.clipboard.writeText(find(b.dataset.copy).a).then(function () { b.textContent = 'Copied'; }); }; });
  }
  side();
}
function find(i) { return S.msgs.find(function (m) { return m.id === i; }) || {}; }
function bottom() { var last = $('log').querySelectorAll('.me'); if (last.length) last[last.length - 1].scrollIntoView({ block: 'start' }); }
function side() {
  var seen = {}, l = [];
  S.msgs.slice().reverse().forEach(function (m) { if (!seen[m.chat]) { seen[m.chat] = { chat: m.chat, at: m.at }; l.push(seen[m.chat]); } seen[m.chat].q = m.q; });
  $('chats').innerHTML = l.map(function (c) { return '<button class="chat' + (c.chat === S.chat ? ' on' : '') + '" data-c="' + esc(c.chat) + '">' + esc(c.q) + '<small>' + esc(when(c.at)) + '</small></button>'; }).join('');
  Array.prototype.forEach.call($('chats').querySelectorAll('button'), function (b) { b.onclick = function () { S.chat = b.dataset.c; $('side').classList.remove('open'); render(); bottom(); }; });
}
function newChat() { S.chat = id(); S.files = []; chips(); $('side').classList.remove('open'); render(); if (S.t) $('q').focus(); }
$('fresh').onclick = newChat;
$('menu').onclick = function () { $('side').classList.toggle('open'); };
function load() {
  return api({ action: 'load' }).then(function (j) {
    if (!j.ok) throw new Error(j.message);
    S.name = j.name; var local = S.msgs.filter(function (m) { return m.st === 'pending' && !j.messages.some(function (x) { return x.id === m.id; }); });
    S.msgs = j.messages.concat(local); view(); render(); return j;
  });
}
function put(m) { var k = S.msgs.findIndex(function (x) { return x.id === m.id; }); if (k >= 0) S.msgs[k] = m; else S.msgs.push(m); }

function ask(text, voice) {
  text = (text || '').trim();
  if (S.busy) return; if (!text && !S.files.length) { $('q').focus(); return; }
  hush(); unlock();
  var m = { id: id(), chat: S.chat, at: new Date().toISOString(), q: text || 'What is in this file, and what does it mean for us?', a: '', st: 'pending', files: S.files.map(function (f) { return f.name; }).join(', '), sources: [] };
  put(m); S.busy = true; $('ask').disabled = true; $('q').value = ''; tab.set('draft', ''); grow(); render(); bottom();
  var t0 = Date.now(), tick = setInterval(function () { var w = document.querySelector('[data-id="' + m.id + '"] .wait'); if (w) w.textContent = 'Looking at the data... ' + Math.round((Date.now() - t0) / 1000) + ' s'; }, 1000);
  var sent = S.files;
  var finish = function (r) {
    put(r); sent.forEach(function (f) { f.saved = true; }); if (S.chat === m.chat) { render(); bottom(); }
    if (voice || S.speak) say(r.a, false);
  };
  api({ action: 'ask', msg_id: m.id, chat_id: m.chat, question: text, voice: !!voice, files: sent }).then(function (j) {
    if (!j.ok) throw Object.assign(new Error(j.message), { told: true });
    finish(j.message);
  }).catch(function (x) {
    if (!S.t) return;
    if (x.told) { m.st = 'failed'; m.a = x.message; put(m); render(); return; }
    return again(m, finish, 0);   // the answer took long or the line dropped: it is saved, so fetch it
  }).finally(function () { clearInterval(tick); S.busy = false; $('ask').disabled = false; });
}
function again(m, finish, n) {
  return new Promise(function (ok) { setTimeout(ok, 8000); }).then(function () { return api({ action: 'load' }); }).then(function (j) {
    var r = j.ok && j.messages.find(function (x) { return x.id === m.id && x.st !== 'pending'; });
    if (r) return finish(r); throw new Error('wait');
  }).catch(function () { if (!S.t) return; if (n < 25) return again(m, finish, n + 1); m.st = 'failed'; m.a = 'No answer came back. Check the internet connection, then ask again.'; put(m); render(); });
}
$('ask').onclick = function () { ask($('q').value, false); };
function grow() { var q = $('q'); q.style.height = 'auto'; q.style.height = Math.min(180, q.scrollHeight) + 'px'; }
$('q').oninput = function () { grow(); tab.set('draft', $('q').value); };
$('q').onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('ask').click(); } };

// ---------- files ----------
function chips() {
  $('chips').innerHTML = S.files.map(function (f, k) { return '<span class="chip">' + esc(f.name) + (f.error ? ' (not read: ' + esc(f.error) + ')' : '') + '<button data-k="' + k + '" aria-label="Remove ' + esc(f.name) + '">×</button></span>'; }).join('');
  Array.prototype.forEach.call($('chips').querySelectorAll('button'), function (b) { b.onclick = function () { S.files.splice(+b.dataset.k, 1); chips(); }; });
}
function add(list) {
  Array.prototype.slice.call(list, 0, 5 - S.files.length).reduce(function (p, f) { return p.then(function () { hint('Opening ' + f.name + '...'); return window.readFile(f); }).then(function (o) {
    var size = S.files.concat(o).reduce(function (s, x) { return s + x.b64.length; }, 0);
    if (size > 11e6) { hint('Together the files are over 8 MB. Remove one first.', true); return; }
    S.files.push(o); chips(); hint('The file stays with your questions until you remove it. A copy goes to the group\'s Drive folder.');
  }); }, Promise.resolve());
}
$('attach').onclick = function () { $('file').click(); };
$('file').onchange = function () { add($('file').files); $('file').value = ''; };
document.addEventListener('dragover', function (e) { if (S.t) e.preventDefault(); });
document.addEventListener('drop', function (e) { if (S.t && e.dataTransfer.files.length) { e.preventDefault(); add(e.dataTransfer.files); } });
$('q').addEventListener('paste', function (e) { var f = e.clipboardData && e.clipboardData.files; if (f && f.length) { e.preventDefault(); add(f); } });

// ---------- talking ----------
var canSay = 'speechSynthesis' in window;
function unlock() { if (canSay && !unlock.done) { unlock.done = true; try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {} } }
function hush() { if (canSay) speechSynthesis.cancel(); }
function plain(t) { return t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*\|?[\s:|-]{5,}$/gm, '').replace(/^\s*\|(.*)\|\s*$/gm, function (x, r) { return r.split('|').map(function (c) { return c.trim(); }).join(', ') + '.'; }).replace(/[*_`#]/g, '').replace(/^\s*[-•]\s+/gm, '').replace(/\byGANG\b/g, 'why gang').replace(/\bxOratsTM\b/g, 'x orats T M').replace(/\bxOratsCUR\b/g, 'x orats cur').replace(/\bxOrats\b/g, 'x orats').replace(/\bxRockettt\b/g, 'x rocket').replace(/ET\b/g, 'Eastern'); }
function voiceFor(lang) {
  var all = speechSynthesis.getVoices(), fr = lang === 'fr';
  var want = fr ? [/denise/i, /sylvie/i, /vivienne/i, /google fran/i, /hortense/i, /julie/i, /am[ée]lie/i] : [/aria/i, /jenny/i, /\bava\b/i, /emma/i, /michelle/i, /google us english/i, /samantha/i, /zira/i];
  var l = all.filter(function (v) { return v.lang.toLowerCase().indexOf(fr ? 'fr' : 'en') === 0; });
  for (var i = 0; i < want.length; i++) { var h = l.find(function (v) { return want[i].test(v.name); }); if (h) return h; }
  return l[0] || null;
}
function say(text, whole) {
  if (!canSay || !text) return; hush();
  var t = whole ? text : text.split(/\n\s*\n/)[0]; t = plain(t).trim(); if (!t) return;
  var lang = (t.match(/\b(le|la|les|des|est|une|du|sur|dans|pour|avec)\b/gi) || []).length > t.split(/\s+/).length * 0.12 ? 'fr' : 'en';
  var v = voiceFor(lang);
  (t.match(/[^.!?\n]+[.!?]*(\s|$)|[^.!?]+/g) || [t]).reduce(function (a, s) { if (a.length && (a[a.length - 1] + s).length < 200) a[a.length - 1] += s; else a.push(s); return a; }, []).forEach(function (s) { var u = new SpeechSynthesisUtterance(s); u.lang = v ? v.lang : lang === 'fr' ? 'fr-CA' : 'en-US'; if (v) u.voice = v; speechSynthesis.speak(u); });
}
function speakLabel() { $('speak').textContent = 'Read answers aloud: ' + (S.speak ? 'on' : 'off'); $('speak').setAttribute('aria-pressed', S.speak); }
$('speak').onclick = function () { S.speak = !S.speak; store.set('speak', S.speak ? '1' : ''); speakLabel(); unlock(); if (!S.speak) hush(); };

function wav(blob) { // whatever the browser recorded, as 16 kHz mono WAV
  return blob.arrayBuffer().then(function (ab) { var c = new (window.AudioContext || window.webkitAudioContext)(); return c.decodeAudioData(ab).finally(function () { c.close(); }); }).then(function (a) {
    var o = new OfflineAudioContext(1, Math.max(1, Math.ceil(a.duration * 16000)), 16000), s = o.createBufferSource(); s.buffer = a; s.connect(o.destination); s.start(); return o.startRendering();
  }).then(function (a) {
    var d = a.getChannelData(0), b = new ArrayBuffer(44 + d.length * 2), v = new DataView(b), w = function (p, t) { for (var i = 0; i < t.length; i++) v.setUint8(p + i, t.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + d.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, d.length * 2, true);
    for (var i = 0; i < d.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
    return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.readAsDataURL(new Blob([b])); });
  });
}
function micErr(e) { var n = e && e.name; hint(n === 'NotAllowedError' ? 'The microphone is blocked for this app. Click the lock or microphone sign next to the address, allow it, and try again.' : n === 'NotFoundError' ? 'No microphone was found on this device. Plug one in, or type your question.' : 'The microphone did not start (' + (n || e) + '). You can type instead.', true); }
$('mic').onclick = function () {
  if (S.rec) { S.rec.stop(); return; }
  if (S.busy) return; hush(); unlock();
  if (!navigator.mediaDevices || !window.MediaRecorder) { micErr({ name: 'not supported here' }); return; }
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
    var parts = [], r = new MediaRecorder(stream), t0 = Date.now(), tick;
    S.rec = r; $('mic').classList.add('rec'); $('mic').setAttribute('aria-label', 'Stop and send');
    var tell = function () { hint('Listening, ' + Math.round((Date.now() - t0) / 1000) + ' s. Take your time, then press the microphone again to send. Esc cancels.'); if (Date.now() - t0 > 175000) r.stop(); };
    tell(); tick = setInterval(tell, 1000);
    r.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
    r.onstop = function () {
      clearInterval(tick); stream.getTracks().forEach(function (x) { x.stop(); }); S.rec = null; $('mic').classList.remove('rec'); $('mic').setAttribute('aria-label', 'Talk to Sophia');
      if (r.cancelled) { hint(HINT); return; }
      hint('Writing down what you said...'); $('mic').disabled = true;
      wav(new Blob(parts, { type: r.mimeType })).then(function (a) { return api({ action: 'voice', audio: a }); }).then(function (j) {
        if (!j.ok) { hint(j.message, true); return; } hint(HINT); var typed = $('q').value.trim(); ask((typed ? typed + ' ' : '') + j.text, true);
      }).catch(function (e) { hint('The recording did not get through (' + (e.message || e) + '). Try again, or type it.', true); }).finally(function () { $('mic').disabled = false; });
    };
    r.start();
  }).catch(micErr);
};
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (S.rec) { S.rec.cancelled = true; S.rec.stop(); } hush(); } });

// ---------- install ----------
var wantApp = qs.has('get') && !standalone;
window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); S.prompt = e; show('manual', false); });
window.addEventListener('appinstalled', function () { $('getText').textContent = 'Installed. Look for Sophia in the Start menu.'; show('install', false); show('manual', false); });
$('install').onclick = function () { if (S.prompt) { S.prompt.prompt(); S.prompt.userChoice.then(function () { S.prompt = null; }); } else show('manual', true); };
$('skip').onclick = function () { show('get', false); start(); };
$('getApp').onclick = function () { $('side').classList.remove('open'); show('log', false); show('composer', false); show('get', true); };
function start() { if (S.t) {
  var was = TABS && tab.get('chat'); view(); if (was) { S.chat = was; render(); $('q').value = tab.get('draft'); grow(); } else newChat();
  load().then(function () { if (was) bottom(); S.msgs.forEach(function (m) { if (m.st === 'pending' && Date.now() - new Date(m.at) < 300000) again(m, function (r) { put(r); if (S.chat === r.chat) { render(); bottom(); } }, 0); }); }).catch(function (x) { if (S.t) hint(x.message + '. Your earlier chats could not be shown.', true); });
} else view(); }

if (window.origin === 'null' || self !== top) { // opened inside another page's locked box: sign-in and microphone would not work
  show('get', true); $('getText').textContent = 'Open this address in a new browser tab: ' + location.href.split('?')[0]; show('install', false); show('skip', false);
} else { speakLabel(); if (wantApp) show('get', true); else start(); }
if (canSay) speechSynthesis.getVoices();
})();
