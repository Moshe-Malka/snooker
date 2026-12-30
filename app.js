/* Snookd: app shell. Views by hash: home, #setup / #setup-solo (who's playing, before a match), #scorer (phone keypad), #tv / #tv-CODE (TV board),
   #solo (board driven by this device's keys), #history (stats), #rules (rules guide). Scoring rules live in engine.js. */
{
'use strict';
const E = window.SnookerEngine;
const BALLS = E.BALLS;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The hosted copy on claude.ai; used for pairing links when the app runs there.
const PAGE_URL = 'https://claude.ai/artifact/7Kzr4dVG64DNfQCC2LmG8v';
const SHADE = [null, '#5c0714', '#9a6f00', '#04401b', '#3b2010', '#08326a', '#b0527c', '#000000'];
const ball = (v, cls) => '<i class="b ' + (cls || '') + '" style="--c:' + BALLS[v].c + ';--d:' + SHADE[v] + '"></i>';
const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const newCode = () => Array.from({ length: 4 }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join('');
const cleanCode = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- preferences ----------
const prefs = Object.assign({ sound: true, buzz: true, awake: true }, LS.get('snk.prefs') || {});
const savePrefs = () => LS.set('snk.prefs', prefs);

// ---------- sound: synthesised, so it works offline ----------
const Sound = (() => {
  let ctx = null;
  function ac() {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { ctx = new C(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function tone(f, at, dur, type, vol) {
    const c = ac(); if (!c) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  function clack(at, pitch) { // two balls meeting: a short filtered click
    const c = ac(); if (!c) return;
    const t = c.currentTime + (at || 0), n = Math.floor(c.sampleRate * 0.05), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
    const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = pitch || 2600; bp.Q.value = 2.2; g.gain.value = 0.9;
    s.connect(bp).connect(g).connect(c.destination); s.start(t);
    tone((pitch || 2600) * 0.7, at || 0, 0.06, 'triangle', 0.05);
  }
  return {
    unlock: ac,
    tap: () => clack(0, 3200),
    pot: v => { clack(0, 2300 + v * 90); tone(220 + v * 40, 0.05, 0.18, 'sine', 0.05); },
    foul: () => { tone(196, 0, 0.22, 'square', 0.04); tone(147, 0.16, 0.32, 'square', 0.04); },
    end: () => tone(330, 0, 0.12, 'sine', 0.05),
    big: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.5, 'triangle', 0.06)),
    frame: () => [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.14, 0.9, 'sine', 0.08)),
    applause,
    maximum,
  };
  // a brass-like note: a bright saw wave through a filter that opens as it's blown
  function brass(f, at, dur, vol) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + at, o = c.createOscillator(), o2 = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o2.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o2.frequency.setValueAtTime(f * 1.004, t);
    lp.type = 'lowpass'; lp.Q.value = 1.2; lp.frequency.setValueAtTime(f * 1.2, t); lp.frequency.exponentialRampToValueAtTime(f * 6, t + 0.08); lp.frequency.exponentialRampToValueAtTime(f * 3, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.035, t + 0.04); g.gain.setValueAtTime(vol || 0.035, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); o2.connect(lp); lp.connect(g).connect(c.destination); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  // a deep drum hit, as the 147 lands
  function boom(at) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 1.5);
  }
  // someone in the crowd whistling
  function whistle(at) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(), f = 1700 + Math.random() * 500;
    o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.45, t + 0.32); o.frequency.exponentialRampToValueAtTime(f * 1.2, t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.6);
  }
  // The maximum: the break replayed as 36 quick pots, a drum hit as 147 lands, a fanfare, then a long ovation.
  function maximum() {
    if (!ac()) return;
    for (let i = 0; i < 36; i++) clack(0.1 + i * 0.045, 2100 + i * 45);
    const T = 1.85;
    boom(T);
    [[262, 330, 392], [294, 370, 440], [330, 415, 494], [392, 494, 587, 784]].forEach((ch, i) =>
      ch.forEach(f => brass(f, T + i * 0.3, i === 3 ? 2.6 : 0.34, i === 3 ? 0.03 : 0.026)));
    applause(10, T + 0.2);
    [0.8, 1.6, 2.1, 3.3, 4.4].forEach(d => whistle(T + d));
  }
  // A crowd clapping, built from hundreds of short noise bursts (no recording, so no licence to track).
  function applause(secs, at) {
    const c = ac(); if (!c) return;
    const dur = secs || 4.5, sr = c.sampleRate, len = Math.floor(sr * dur), buf = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      const claps = Math.floor(dur * 90);
      for (let k = 0; k < claps; k++) {
        // more claps early, tailing off: a swell then a fade
        const u = Math.random(), t = Math.min(dur - 0.08, (u ** 1.6) * dur);
        const start = Math.floor(t * sr), n = Math.floor(sr * (0.012 + Math.random() * 0.02));
        const amp = (0.15 + Math.random() * 0.3) * Math.min(1, t * 3) * (1 - t / dur * 0.85);
        let lp = 0; const tone = 0.3 + Math.random() * 0.5; // how bright each pair of hands is
        for (let i = 0; i < n && start + i < len; i++) {
          const x = Math.random() * 2 - 1; lp += (x - lp) * tone;
          d[start + i] += lp * amp * Math.exp(-i / (n * 0.28));
        }
      }
    }
    const src = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + (at || 0);
    src.buffer = buf; hp.type = 'highpass'; hp.frequency.value = 400; lp.type = 'lowpass'; lp.frequency.value = 3500; lp.Q.value = 0.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.4); g.gain.setValueAtTime(0.25, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp).connect(lp).connect(g).connect(c.destination); src.start(t);
  }
})();
const buzz = p => { if (prefs.buzz && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };

// keep the phone or TV awake while scoring
let wake = null;
async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
    if (!on && wake) { await wake.release(); wake = null; }
  } catch (e) { wake = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (view === 'tv' || ((view === 'scorer' || view === 'solo' || view === 'drill') && prefs.awake))) keepAwake(true); });

// ---------- toast ----------
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }

// ---------- century celebration: balls burst out, the break counts up, the crowd claps ----------
function celebrate(host, o) { // o: { title, num, name }
  if (!host) return;
  host.querySelector(':scope > .cele')?.remove();
  const el = document.createElement('div');
  el.className = 'cele'; el.setAttribute('role', 'status');
  const colours = [1, 1, 1, 2, 3, 4, 5, 6, 7];
  const parts = reduced() ? '' : Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2 + Math.random() * 0.3, r = 28 + Math.random() * 26;
    return ball(colours[i % colours.length], 'p').replace('style="', 'style="--dx:' + (Math.cos(a) * r).toFixed(1) + 'vmin;--dy:' + (Math.sin(a) * r - 8).toFixed(1) + 'vmin;--t:' + (0.9 + Math.random() * 0.7).toFixed(2) + 's;--s:' + (0.6 + Math.random() * 0.8).toFixed(2) + ';');
  }).join('');
  el.innerHTML = '<div class="burst" aria-hidden="true">' + parts + '</div><div class="cc"><div class="ct"></div><div class="cn num"></div><div class="cw"></div></div>';
  el.querySelector('.ct').textContent = o.title;
  el.querySelector('.cw').textContent = o.name;
  host.appendChild(el);
  const n = el.querySelector('.cn'); n._v = Math.max(0, o.num - 40); n.textContent = n._v; setNum(n, o.num);
  setTimeout(() => el.classList.add('out'), o.ms || 5200);
  setTimeout(() => el.remove(), (o.ms || 5200) + 700);
}

// ---------- the maximum: bigger than a century. The break replays ball by ball, 147 lands, the crowd stands ----------
// Stays until tapped or a key is pressed, or o.ms has passed. With reduced motion it's the same card, still.
const MAX_FX = ['#f4d58d', '#ffe9b0', '#c8102e', '#f5c400', '#0f8a3c', '#1560bd', '#f08cb4', '#f5f0e4'];
function maximum(host, o) { // o: { name, sub, ms }
  if (!host) return;
  document.querySelectorAll('.cele.max').forEach(x => x.remove()); // one at a time, wherever it was shown
  host.querySelector(':scope > .cele')?.remove();
  const el = document.createElement('div');
  el.className = 'cele max'; el.setAttribute('role', 'status');
  const r = (a, b) => (a + Math.random() * (b - a)).toFixed(2);
  let fx = '';
  if (!reduced()) {
    const confetti = Array.from({ length: 70 }, (_, i) => '<i class="cf" style="--x:' + r(0, 100) + '%;--dl:' + r(1.9, 4.6) + 's;--du:' + r(2.8, 5) + 's;--rt:' + r(-720, 720) + 'deg;--sw:' + r(-12, 12) + 'vw;--c:' + MAX_FX[i % MAX_FX.length] + '"></i>').join('');
    const bursts = [[22, 28, 2.0], [78, 24, 2.35], [50, 14, 2.7], [16, 64, 3.4], [84, 62, 3.8], [36, 20, 5.2], [66, 70, 6.1]].map(([x, y, d], k) =>
      '<span class="fw" style="left:' + x + '%;top:' + y + '%;--dl:' + d + 's;--c:' + MAX_FX[k % MAX_FX.length] + '">' + Array.from({ length: 16 }, (_, i) => '<i style="--a:' + (i * 22.5) + 'deg"></i>').join('') + '</span>').join('');
    const colours = [1, 7, 1, 7, 2, 3, 4, 5, 6, 7];
    const balls = Array.from({ length: 36 }, (_, i) => {
      const a = (i / 36) * Math.PI * 2 + Math.random() * 0.25, d = 30 + Math.random() * 30;
      return ball(colours[i % colours.length], 'p').replace('style="', 'style="--dx:' + (Math.cos(a) * d).toFixed(1) + 'vmin;--dy:' + (Math.sin(a) * d - 8).toFixed(1) + 'vmin;--t:' + r(1.1, 1.9) + 's;animation-delay:1.85s;--s:' + r(0.6, 1.4) + ';');
    }).join('');
    fx = '<div class="mxfx" aria-hidden="true">' + confetti + bursts + '</div><div class="burst" aria-hidden="true">' + balls + '</div>';
  }
  el.innerHTML = '<div class="mxrays" aria-hidden="true"></div><div class="mxflash" aria-hidden="true"></div>' + fx +
    '<div class="mxc"><div class="mxt">Maximum break</div><div class="mxn num" aria-label="147"><span>1</span><span>4</span><span>7</span></div>' +
    '<div class="mxw"></div><div class="mxtrail" aria-hidden="true"></div><div class="mxs"></div>' +
    '<button type="button" class="btn mxgo">Continue</button></div>';
  el.querySelector('.mxw').textContent = o.name || '';
  el.querySelector('.mxs').textContent = o.sub || '15 reds, 15 blacks, all six colours';
  el.querySelector('.mxtrail').innerHTML = trailHTML();
  const close = () => { if (el._gone) return; el._gone = true; el.classList.add('out'); setTimeout(() => el.remove(), 800); };
  el._close = close;
  el.addEventListener('click', close);
  host.appendChild(el);
  setTimeout(close, o.ms || 15000);
  return el;
}
// 15 red-and-black pairs, then the six colours, each lighting up in the order it was potted
function trailHTML() {
  const at = i => 'animation-delay:' + (0.1 + i * 0.045).toFixed(3) + 's;';
  const b = (v, i) => ball(v).replace('style="', 'style="' + at(i));
  let h = '', i = 0;
  for (let k = 0; k < 15; k++) { h += '<span class="pr">' + b(1, i++) + b(7, i++) + '</span>'; }
  return h + '<span class="cols">' + [2, 3, 4, 5, 6, 7].map(v => b(v, i++)).join('') + '</span>';
}
const closeMaximum = () => { const x = document.querySelector('.cele.max:not(.out)'); if (x && x._close) { x._close(); return true; } return false; };
// the first key press only closes it, so a key meant for the next shot doesn't score while it's up
addEventListener('keydown', e => {
  if (['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key) || e.ctrlKey || e.metaKey || !document.querySelector('.cele.max:not(.out)')) return;
  e.preventDefault(); e.stopImmediatePropagation(); closeMaximum();
}, true);

// ---------- what just happened (for sound, haptics and the TV's big moments) ----------
// Compares two match states. Ignores undo, so a step back never replays a moment.
function effects(a, b) {
  const out = [];
  if (!a || !b || !a.frame || !b.frame) return out;
  const fa = a.frame, fb = b.frame;
  if (a.frameNo !== b.frameNo) { if (b.frameNo > a.frameNo) out.push({ t: 'newFrame' }); return out; }
  const sa = fa.scores[0] + fa.scores[1], sb = fb.scores[0] + fb.scores[1];
  if (sb < sa) return out;
  if ((fb.fouls | 0) > (fa.fouls | 0)) out.push({ t: 'foul', pen: sb - sa, to: fb.turn, miss: /^Foul and a miss/.test(b.last || '') });
  else if (fa.afterFoul && !fb.afterFoul && sb > sa && /free ball/.test(b.last || '')) out.push({ t: 'free', p: fb.turn });
  else if (sb > sa && fb.brk > fa.brk) { // points added to a running break (several may arrive at once)
    if (fb.brkBalls.length > fa.brkBalls.length) out.push({ t: 'pot', v: fb.brkBalls[fb.brkBalls.length - 1], brk: fb.brk, p: fb.turn });
    if (E.isMaximum(fb)) out.push({ t: 'max', p: fb.turn }); // only the real thing: 15 reds and blacks, then the colours
    else for (const m of [100, 50]) if (fa.brk < m && fb.brk >= m) { out.push({ t: 'mile', m, brk: fb.brk, p: fb.turn }); break; }
  }
  if (!fa.over && fb.over) out.push({ t: 'frame', w: fb.winner });
  if (!a.matchOver && b.matchOver) out.push({ t: 'match', w: b.matchWinner });
  return out;
}

// ---------- scoring store (scorer and solo views) ----------
const store = E.Store();
let foulArmed = false, missArmed = false, newArmed = 0, msg = { t: '', k: '' };
function boot(data) {
  const saved = (data && data.s) || LS.get('snk.v1');
  if (saved && saved.state && saved.state.frame) store.load(saved.state, saved.hist || []);
  if (!store.get().started) store.get().started = Date.now();
  route();
}
// undo steps share the frame logs with the match, so they are saved packed (store.load unpacks them)
function save() { const d = store.dump(); LS.set('snk.v1', { state: d.state, hist: E.packHist(d.state, d.hist.slice(-400)) }); }
window.claude?.hot?.snapshot?.(() => { const d = store.dump(); return { s: { state: d.state, hist: E.packHist(d.state, d.hist.slice(-150)) } }; });

function say(t, k) { msg = { t, k: k || '' }; }
function act(a) {
  if (prefs.awake) keepAwake(true);
  if (prefs.sound) Sound.unlock();
  if (a === 'share') { shareMatch(store.get(), endedAt(store.get()), $('ctx').querySelector('[data-x=share]')); return; }
  if (a === 'undo') {
    foulArmed = false; newArmed = 0;
    const ok = store.undo(); say(ok ? 'Undone' : 'Nothing to undo', ok ? '' : 'err');
    if (ok) { buzz(8); if (prefs.sound) Sound.tap(); }
    return commit();
  }
  if (a === 'foul') {
    if (store.get().frame.over || store.get().matchOver) { say('Frame over. Press New frame', 'err'); return commit(); }
    foulArmed = !foulArmed; missArmed = false; newArmed = 0; buzz(foulArmed ? [12, 40, 12] : 8);
    say(foulArmed ? 'Foul: tap the ball that was involved' : 'Foul cancelled', foulArmed ? 'err' : '');
    return commit();
  }
  if (a === 'esc') { if (foulArmed) { foulArmed = false; missArmed = false; say('Foul cancelled'); } return commit(); }
  if (a === 'new') {
    const m = store.get();
    if (!m.frame.over && !m.matchOver && Date.now() - newArmed > 4000) {
      newArmed = Date.now();
      const s = m.frame.scores, w = s[0] === s[1] ? null : (s[0] > s[1] ? 0 : 1);
      say('Press New frame again to end this frame' + (w === null ? ' with no winner' : '. It goes to ' + m.names[w]), 'good');
      buzz(20); return commit();
    }
    newArmed = 0; foulArmed = false;
    return run({ t: 'newFrame' });
  }
  newArmed = 0;
  if (typeof a === 'number') {
    if (foulArmed) { const miss = missArmed; foulArmed = false; missArmed = false; return run({ t: 'foul', v: a, miss }); }
    return run({ t: 'pot', v: a });
  }
  if (a === 'end') { foulArmed = false; missArmed = false; return run({ t: 'miss' }); }
  if (a === 'safety') { foulArmed = false; missArmed = false; return run({ t: 'miss', kind: 'safety' }); }
  if (a === 'freeBall') { foulArmed = false; return run({ t: 'freeBall' }); }
  if (a === 'replace') return run({ t: 'replace' });
  if (a === 'again') { const f = store.get().frame; return run({ t: 'turn', p: f.snap ? f.snap.turn : f.turn ^ 1 }); }
  if (a === 'newMatch') { location.hash = view === 'solo' ? '#setup-solo' : '#setup'; return; }
  if (a === 'missToggle') { missArmed = !missArmed; buzz(8); return commit(); }
  if (a === 'redOff') return run({ t: 'redOff' });
}
let lastFx = [];
function run(action) {
  const before = store.get();
  const r = store.dispatch(action);
  if (r.error) { say(r.error, 'err'); buzz([30, 30, 30]); lastFx = []; return commit(); }
  const m = store.get();
  lastFx = effects(before, m);
  if (m.matchOver && !before.matchOver) saveHistory(m);
  say(m.matchOver ? m.names[m.matchWinner] + ' wins the match' : m.frame.over ? (m.frame.winner === null ? 'Frame ended level' : m.names[m.frame.winner] + ' wins the frame') + '. Press New frame' : m.last, m.frame.over ? 'good' : '');
  feel(lastFx, action, m);
  commit();
}
const maxSub = m => 'Frame ' + m.frameNo + ' · 15 reds, 15 blacks, all six colours';
// sound and haptics on the device keeping score
function feel(fx, action, m) {
  const has = t => fx.find(x => x.t === t);
  if (has('max')) { // it always ends the frame too, but the frame can wait
    buzz([60, 40, 60, 40, 60, 40, 220, 90, 400]);
    if (prefs.sound) Sound.maximum();
    if (view !== 'solo') maximum(document.body, { name: m.names[has('max').p], sub: maxSub(m) }); // on this screen the board shows it
    return;
  }
  if (has('match') || has('frame')) { buzz([40, 60, 120]); if (prefs.sound) Sound.frame(); toast(m.matchOver ? m.names[m.matchWinner] + ' wins the match' : m.frame.winner === null ? 'Frame ended level' : m.names[m.frame.winner] + ' wins the frame'); return; }
  if (has('mile')) {
    const x = has('mile'), cent = x.m === 100;
    buzz(cent ? [30, 50, 30, 50, 30, 50, 120] : [15, 40, 15, 40, 40]);
    if (prefs.sound) { if (cent) Sound.applause(4); else Sound.big(); }
    if (cent) celebrate(document.body, { title: 'Century break', num: x.brk, name: m.names[x.p], ms: 2600 });
    else toast(x.brk + ' break');
  }
  else if (has('foul')) { buzz([50, 40, 50]); if (prefs.sound) Sound.foul(); }
  else if (has('pot')) { buzz(10); if (prefs.sound) Sound.pot(has('pot').v); }
  else if (action.t === 'miss') { buzz(14); if (prefs.sound) Sound.end(); }
}
function commit() { save(); render(); publish(); }

// ---------- keyboard / number pad ----------
const KEYMAP = { '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7,
  End: 1, ArrowDown: 2, PageDown: 3, ArrowLeft: 4, Clear: 5, ArrowRight: 6, Home: 7,
  '.': 'foul', ',': 'foul', f: 'foul', F: 'foul', '/': 'foul', Delete: 'foul', Decimal: 'foul',
  '0': 'end', Insert: 'end', Enter: 'end', ' ': 'end', e: 'end', E: 'end',
  Backspace: 'undo', u: 'undo', U: 'undo', z: 'undo', Z: 'undo', '-': 'undo',
  '+': 'new', n: 'new', N: 'new', '*': 'redOff', r: 'redOff', R: 'redOff', Escape: 'esc',
  '8': 'safety', ArrowUp: 'safety', s: 'safety', S: 'safety', '9': 'freeBall', PageUp: 'freeBall' };
addEventListener('keydown', e => {
  if ($('shareSheet').classList.contains('on')) { if (e.key === 'Escape') closeShare(); return; }
  if (view === 'drill') return drillKey(e);
  if (view !== 'scorer' && view !== 'solo') return;
  if ($('sheet').classList.contains('on')) { if (e.key === 'Escape') closeSheet(); return; }
  if (e.target.closest && e.target.closest('input,select,textarea')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const a = KEYMAP[e.key];
  if (a === undefined) return;
  if (e.key === 'Enter' && e.target.tagName === 'BUTTON' && e.code !== 'NumpadEnter') return; // Enter presses a focused button
  e.preventDefault();
  if (e.repeat) return;
  if (typeof a === 'number' && view === 'scorer') flash(a);
  act(a);
});

// ---------- shared helpers ----------
const ballOnText = f => { const b = E.ballOn(f); return b === null ? 'Frame over' : b === 'red' ? 'Red' : b === 'colour' ? 'Colour' : BALLS[b].n; };
const ballOnBall = f => { const b = E.ballOn(f); return b === 'red' ? ball(1, 'mini') : typeof b === 'number' ? ball(b, 'mini') : ''; };
const dotsHTML = balls => balls.map(v => ball(v)).join('');
const short = n => { n = String(n); return n.length > 12 ? n.split(' ')[0] : n; };
function status(m) {
  const f = m.frame;
  if (m.matchOver || f.over) return null;
  if (f.phase === 'black') return 'Re-spotted black';
  const lead = Math.abs(f.scores[0] - f.scores[1]), rem = E.remaining(f);
  if (lead > rem) return short(m.names[f.scores[0] < f.scores[1] ? 0 : 1]) + ' needs snookers';
  const sr = E.shotReds(f);
  if (sr > 1) return sr + ' reds on one shot';
  return null;
}
// counts a number up to its new value, the way a broadcast board does
function setNum(el, to) {
  const from = el._v ?? +el.textContent ?? 0;
  el._v = to;
  if (from === to) { el.textContent = to; return; }
  cancelAnimationFrame(el._raf);
  if (reduced() || to < from || to - from > 60) { el.textContent = to; return; }
  const t0 = performance.now(), dur = 320;
  const step = t => { const k = Math.max(0, Math.min(1, (t - t0) / dur)); /* a frame can start just before t0 */ el.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) el._raf = requestAnimationFrame(step); };
  el._raf = requestAnimationFrame(step);
  el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
}

// ---------- phone scorer ----------
function buildPad() {
  $('pad').innerHTML = BALLS.slice(1).map(b => '<button type="button" class="ball' + (b.v === 1 ? ' red' : '') + '" data-v="' + b.v + '" aria-label="' + b.n + ', ' + b.v + '">' +
    ball(b.v) + '<span class="lbl"><b>' + (b.v === 1 ? 'Red' : b.v) + '</b><small>' + (b.v === 1 ? '' : b.n) + '</small></span></button>').join('');
}
function flash(v) { const b = $('pad').querySelector('[data-v="' + v + '"]'); if (!b) return; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
function renderScorer() {
  const m = store.get(), f = m.frame, on = E.ballOn(f);
  $('sMeta').textContent = 'Frame ' + m.frameNo + ' · Best of ' + m.bestOf;
  for (const p of [0, 1]) {
    const c = $('sCards').querySelector('[data-p="' + p + '"]');
    c.classList.toggle('at', f.turn === p && !f.over && !m.matchOver);
    c.querySelector('.nm span').textContent = m.names[p];
    setNum(c.querySelector('.sc'), f.scores[p]);
    c.querySelector('.fr b').textContent = m.highBreak[p];
  }
  $('sFr').textContent = m.frames[0] + '–' + m.frames[1];
  $('sOn').innerHTML = ballOnBall(f) + '<span>' + esc(f.over || m.matchOver ? '–' : ballOnText(f)) + '</span>';
  $('sRem').textContent = E.remaining(f);
  $('sRL').textContent = f.phase === 'reds' ? 'Reds left' : 'Lead';
  $('sRV').textContent = f.phase === 'reds' ? f.reds : Math.abs(f.scores[0] - f.scores[1]);
  const st = status(m);
  $('sBrk').innerHTML = (f.brk ? 'Break <span class="n num">' + f.brk + '</span><span class="dots">' + dotsHTML(f.brkBalls.slice(-12)) + '</span>' : '<span>No break running</span>') +
    '<span class="chip">' + (st ? esc(st) : '') + '</span>';
  $('sMsg').textContent = msg.t; $('sMsg').className = 'msg ' + msg.k;
  let ctx = '';
  const first = p => short(m.names[p]);
  if (m.matchOver) ctx = '<button type="button" data-x="newMatch" class="pri">Start a new match</button><button type="button" data-x="share">Share report</button>';
  else if (f.over) ctx = '<button type="button" data-x="new" class="pri">Next frame</button>';
  else if (foulArmed) ctx = '<button type="button" data-x="missToggle" class="miss' + (missArmed ? ' on' : '') + '" aria-pressed="' + missArmed + '">Foul and a miss</button>';
  else if (f.afterFoul && !f.over && !m.matchOver) {
    const fbv = f.phase === 'reds' ? 1 : f.colour;
    ctx = '<button type="button" data-x="freeBall">Free ball +' + fbv + '</button>' +
      (f.snap ? '<button type="button" data-x="again">' + esc(first(f.snap.turn)) + ' plays again</button>' : '') +
      (f.snap && f.snap.miss ? '<button type="button" data-x="replace">Put balls back</button>' : '') +
      (f.phase === 'reds' && f.reds ? '<button type="button" data-x="redOff">Red off</button>' : '');
  }
  if ($('ctx').innerHTML !== ctx) $('ctx').innerHTML = ctx;
  $('pad').classList.toggle('foulmode', foulArmed);
  const onNum = typeof on === 'number' ? on : 0;
  // after a red the red key stays live for more reds on the same shot (never more than are left), marked as such
  const sameShot = E.shotReds(f) > 0 && f.reds > 0;
  for (const b of $('pad').children) {
    const v = +b.dataset.v;
    b.classList.toggle('off', !foulArmed && !E.canPot(f, v));
    b.classList.toggle('extra', !foulArmed && v === 1 && sameShot);
    b.classList.toggle('next', !foulArmed && (on === v || (on === 'red' && v === 1)));
    const sm = b.querySelector('small');
    sm.textContent = foulArmed ? 'Foul ' + Math.max(4, v, onNum) : v === 1 ? (f.phase !== 'reds' ? 'All potted' : !f.reds ? 'None left' : sameShot ? 'Same shot +1 · ' + f.reds + ' left' : f.reds + ' on the table · 1 point') : BALLS[v].n;
  }
  $('kFoul').classList.toggle('armed', foulArmed);
  $('kFoul').textContent = foulArmed ? 'Cancel' : 'Foul';
  $('kNew').classList.toggle('warn', !!newArmed);
  $('kNew').textContent = newArmed ? 'Tap again to end the frame' : f.over ? 'Start the next frame' : 'End this frame';
}
$('pad').addEventListener('click', e => { const b = e.target.closest('.ball'); if (b) { flash(+b.dataset.v); act(+b.dataset.v); } });
$('kFoul').onclick = () => act('foul');
$('kEnd').onclick = () => act('end');
$('kSafe').onclick = () => act('safety');
$('ctx').addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) act(b.dataset.x); });
$('kUndo').onclick = () => act('undo');
$('kRedOff').onclick = () => { act('redOff'); closeSheet(); };
$('kNew').onclick = () => { act('new'); if (!newArmed) closeSheet(); };
$('sTv').onclick = () => openSheet(true);

// settings sheet
const BO = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 25, 35];
$('bo').innerHTML = BO.map(n => '<option value="' + n + '">Best of ' + n + (n === 1 ? ' (one frame)' : '') + '</option>').join('');
function openSheet(toTv) {
  const m = store.get();
  $('n0').value = m.names[0]; $('n1').value = m.names[1]; $('bo').value = String(m.bestOf); $('reds').value = String(m.reds || 15);
  $('plist').innerHTML = players().map(n => '<option value="' + esc(n) + '">').join('');
  redsNote();
  $('myCode').textContent = code; $('tvLink').textContent = linkFor('tv', code);
  $('liveNote').textContent = liveText();
  $('optSound').checked = prefs.sound; $('optBuzz').checked = prefs.buzz; $('optAwake').checked = prefs.awake;
  $('buzzNote').textContent = navigator.vibrate ? '' : 'This phone\u2019s browser doesn\u2019t allow vibration';
  $('sheet').classList.add('on');
  if (toTv) { $('tvHead').scrollIntoView({ block: 'start' }); $('tvCode').focus(); } else $('closeSet').focus();
}
function closeSheet() { $('sheet').classList.remove('on'); $('openSet').focus(); }
$('openSet').onclick = () => openSheet(false); $('closeSet').onclick = closeSheet;
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) closeSheet(); });
function redsNote() {
  const m = store.get(), f = m.frame, chosen = +$('reds').value;
  const fresh = !f.scores[0] && !f.scores[1] && !f.fouls && !f.brkBalls.length && f.reds === (m.reds || 15);
  $('redsNote').textContent = chosen !== f.reds && !fresh && !f.over ? 'The new number of reds starts with the next frame.' : '';
}
$('reds').onchange = redsNote;
$('saveSet').onclick = () => {
  const names = [$('n0').value.trim() || 'Player 1', $('n1').value.trim() || 'Player 2'];
  addPlayers(names);
  run({ t: 'setup', names, bestOf: +$('bo').value, reds: +$('reds').value });
  say('Saved'); commit(); closeSheet();
};
$('pairBtn').onclick = () => {
  const c = cleanCode($('tvCode').value);
  if (c.length < 4) { $('liveNote').textContent = 'Type the 4-character code from the TV.'; return; }
  LS.set('snk.code', c); setCode(c); $('myCode').textContent = c; $('tvLink').textContent = linkFor('tv', c);
  $('liveNote').textContent = 'Connecting to ' + c.toUpperCase() + '…'; $('tvCode').value = '';
};
$('tvCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('pairBtn').click(); } });
$('copyLink').onclick = async () => { try { await navigator.clipboard.writeText($('tvLink').textContent); $('copyLink').textContent = 'Copied'; } catch (e) { $('copyLink').textContent = 'Copy failed'; } setTimeout(() => $('copyLink').textContent = 'Copy link', 1800); };
$('optSound').onchange = e => { prefs.sound = e.target.checked; savePrefs(); if (prefs.sound) { Sound.unlock(); Sound.tap(); } };
$('optBuzz').onchange = e => { prefs.buzz = e.target.checked; savePrefs(); buzz(20); };
$('optAwake').onchange = e => { prefs.awake = e.target.checked; savePrefs(); keepAwake(prefs.awake); };
$('swapTurn').onclick = () => { run({ t: 'turn', p: store.get().frame.turn ^ 1 }); closeSheet(); };
$('resetMatch').onclick = () => { closeSheet(); location.hash = '#setup'; }; // this match is kept until the new one starts
// end the match early: two taps, like "End this frame", so it can't happen by accident
let endArmed = 0, endTimer = 0;
function disarmEndMatch() { endArmed = 0; clearTimeout(endTimer); const b = $('kEndMatch'); b.classList.remove('warn'); b.textContent = 'End match early'; }
$('kEndMatch').onclick = () => {
  if (store.get().matchOver) { disarmEndMatch(); return; }
  if (Date.now() - endArmed > 4000) {
    endArmed = Date.now(); const b = $('kEndMatch');
    b.classList.add('warn'); b.textContent = 'Tap again to end the match';
    clearTimeout(endTimer); endTimer = setTimeout(disarmEndMatch, 4000);
    buzz(20); return;
  }
  disarmEndMatch(); closeSheet(); run({ t: 'endMatch' });
};


// ---------- saved players, past matches, stats ----------
const players = () => (LS.get('snk.players') || []).filter(n => typeof n === 'string').slice(0, 40);
function addPlayers(names) {
  const list = players().filter(n => !names.includes(n));
  LS.set('snk.players', names.filter(n => !/^Player [12]$/.test(n)).concat(list).slice(0, 40));
}
const hasProgress = m => m.frameNo > 1 || m.frame.scores[0] || m.frame.scores[1] || m.frame.fouls || m.frames[0] || m.frames[1];
// the frame in play's visits, with the one running, so an unfinished match keeps its shots
const liveLog = f => !f.over && Array.isArray(f.log) ? (E.running(f) ? f.log.concat([E.running(f)]) : f.log.slice()) : undefined;
function saveHistory(m) {
  if (!hasProgress(m)) return;
  const list = (LS.get('snk.history') || []).filter(x => x && x.id !== m.started);
  list.unshift({ id: m.started || Date.now(), ended: Date.now(), names: m.names, bestOf: m.bestOf, reds: m.reds || 15, frames: m.frames,
    matchOver: m.matchOver, winner: m.matchOver ? m.matchWinner : null, highBreak: m.highBreak, results: m.results || [], stats: m.stats, big: m.big || [],
    live: m.matchOver ? null : { s: m.frame.scores, n: m.frameNo, log: liveLog(m.frame) } });
  LS.set('snk.history', list.slice(0, 60));
}
function startNewMatch(o) {
  const m = store.get();
  saveHistory(m);
  store.reset(E.newMatch({ names: o.names, bestOf: o.bestOf, reds: o.reds, started: Math.max(Date.now(), (m.started || 0) + 1) }));
  addPlayers(o.names);
  foulArmed = false; missArmed = false; newArmed = 0; say('New match'); commit();
}
// A match with no score yet whose players were never named goes to the names screen first.
const DEFAULT_NAME = /^Player [12]$/;
const needsNames = m => !hasProgress(m) && !m.matchOver && m.names.some(n => DEFAULT_NAME.test(n));

// ---------- new match: who's playing ----------
$('suBo').innerHTML = $('bo').innerHTML;
let suFor = 'scorer', suLast = 1;
const suIn = () => [$('su0'), $('su1')];
const suName = el => el.value.trim().replace(/\s+/g, ' ');
function openSetup(target) {
  suFor = target;
  const m = store.get(), keep = m.names.filter(n => !DEFAULT_NAME.test(n)).length === 2;
  suIn().forEach((el, i) => { el.value = keep ? m.names[i] : ''; el.removeAttribute('aria-invalid'); });
  $('suBo').value = String(m.bestOf); $('suReds').value = String(m.reds || 15);
  $('suGo').textContent = target === 'solo' ? 'Start match on this screen' : 'Start match';
  suNote(''); suLast = keep ? 1 : 0; renderPicks();
}
function suNote(t) { $('suNote').textContent = t; }
function renderPicks() {
  const now = suIn().map(suName).map(n => n.toLowerCase()), list = players().slice(0, 12);
  $('suPicks').innerHTML = list.length ? '<h3>Saved players</h3><div class="picks" role="group" aria-label="Saved players">' + list.map(n =>
    '<button type="button" class="pick" data-n="' + esc(n) + '" aria-pressed="' + now.includes(n.toLowerCase()) + '">' + esc(n) + '</button>').join('') + '</div>' : '';
}
$('suPicks').addEventListener('click', e => {
  const b = e.target.closest('.pick'); if (!b) return;
  const n = b.dataset.n, [a, c] = suIn(), at = suIn().findIndex(el => suName(el).toLowerCase() === n.toLowerCase());
  if (at >= 0) suIn()[at].value = ''; // a second tap takes the name off
  else { const to = !suName(a) ? a : !suName(c) ? c : suIn()[suLast]; to.value = n; suLast = to === a ? 1 : 0; to.removeAttribute('aria-invalid'); }
  suNote(''); renderPicks();
});
suIn().forEach((el, i) => {
  el.addEventListener('focus', () => { suLast = i; });
  el.addEventListener('input', () => { el.removeAttribute('aria-invalid'); suNote(''); renderPicks(); });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && i === 0) { e.preventDefault(); $('su1').focus(); } });
});
$('suSwap').onclick = () => { const [a, c] = suIn(); [a.value, c.value] = [c.value, a.value]; };
$('suForm').addEventListener('submit', e => {
  e.preventDefault();
  const els = suIn(), names = els.map(suName), empty = els.filter((el, i) => !names[i]);
  if (empty.length) { empty.forEach(el => el.setAttribute('aria-invalid', 'true')); suNote(empty.length === 2 ? 'Type a name for each player.' : 'Type the other player\u2019s name.'); empty[0].focus(); return; }
  if (names[0].toLowerCase() === names[1].toLowerCase()) { els[1].setAttribute('aria-invalid', 'true'); suNote('The two players need different names.'); els[1].focus(); return; }
  startNewMatch({ names, bestOf: +$('suBo').value, reds: +$('suReds').value });
  location.hash = '#' + suFor;
});
const avg = st => st && st.breaks ? (st.brkPts / st.breaks).toFixed(1) : '–';
// each player's maximums in a match, and the gold badge a match with one keeps for good
const maxCount = x => { const c = [0, 0]; for (const k of E.maximums(x)) c[k.p]++; return c; };
const mxBadge = n => n ? '<span class="mxb" title="Maximum break">147' + (n > 1 ? ' \u00d7' + n : '') + '</span>' : '';
function statsTable(x) { // x: a match state or a saved match
  const st = x.stats || [{}, {}], pts = p => (x.results || []).reduce((a, r) => a + (r.s[p] || 0), 0) + (x.live ? x.live.s[p] : 0);
  const mx = maxCount(x);
  const rows = [['Frames won', p => x.frames[p]], ['Points', pts], ['Highest break', p => x.highBreak[p]], ['50+ breaks', p => st[p].b50 | 0], ['Centuries', p => st[p].b100 | 0],
    ...(mx[0] || mx[1] ? [['Maximums', p => mx[p]]] : []), ['Average break', p => avg(st[p])], ['Balls potted', p => st[p].pots | 0], ['Free balls', p => st[p].freeBalls | 0], ['Safeties', p => st[p].safeties | 0],
    ['Fouls', p => (st[p].fouls | 0) + ((st[p].pen | 0) ? ' <small>(' + st[p].pen + '\u00a0pts)</small>' : ''), 1], ['Misses called', p => st[p].misses | 0]];
  return '<div><table class="stbl"><colgroup><col class="k"><col><col></colgroup><thead><tr><th></th><th title="' + esc(x.names[0]) + '">' + esc(x.names[0]) + '</th><th title="' + esc(x.names[1]) + '">' + esc(x.names[1]) + '</th></tr></thead><tbody>' +
    rows.map(([l, f, html]) => { const c = p => html ? f(p) : esc(f(p)); return '<tr><td>' + l + '</td><td>' + c(0) + '</td><td>' + c(1) + '</td></tr>'; }).join('') + '</tbody></table></div>';
}
// ---------- shot by shot: rates from every shot in the visit logs (no extra taps while scoring) ----------
const pct = r => r === null ? '–' : Math.round(r * 100) + '%';
const dec1 = r => r === null ? '–' : r.toFixed(1);
const SHOT_NOTE = 'Pot success counts pots against missed pots, leaving out safeties and fouls. A safety works when the reply scores nothing.';
// two players side by side: each value with a bar growing out from the middle, the better one lit
function shotPanel(x) { // x: a match state or a saved match
  const sh = E.shotStats(E.matchFrames(x));
  if (!sh.frames || !sh.visits) return '';
  const [a, b] = sh.players, ra = E.shotRates(a), rb = E.shotRates(b);
  const of = (n, d) => d ? n + ' of ' + d : '';
  const rows = [
    ['Pot success', ra.pot, rb.pot, pct, 1, of(a.pots, a.pots + a.missed), of(b.pots, b.pots + b.missed)],
    ['Safety success', ra.safety, rb.safety, pct, 1, of(a.safeWon, a.safeRated), of(b.safeWon, b.safeRated)],
    ['Points per visit', ra.perVisit, rb.perVisit, dec1, 0],
    ['Scoring visits', ra.scoringVisits, rb.scoringVisits, pct, 1, of(a.scoring, a.visits), of(b.scoring, b.visits)],
    ['Black after a red', ra.blackOnRed, rb.blackOnRed, pct, 1, of(a.blackOnRed, a.onRed), of(b.blackOnRed, b.onRed)],
    ['Shots played', a.shots, b.shots, String, 0],
  ];
  const body = rows.map(([l, va, vb, fmt, unit, da, db]) => {
    const top = unit || Math.max(va || 0, vb || 0) || 1;
    const w = v => v === null ? 0 : Math.max(0, Math.min(1, v / top));
    const lead = va === null || vb === null || va === vb ? -1 : va > vb ? 0 : 1;
    return '<div class="shr"><span class="v v0' + (lead === 0 ? ' up' : '') + '">' + esc(fmt(va)) + '</span><span class="l">' + l + '</span><span class="v v1' + (lead === 1 ? ' up' : '') + '">' + esc(fmt(vb)) + '</span>' +
      '<span class="bar bar0"><i style="width:' + (w(va) * 100).toFixed(1) + '%"></i></span><span class="bar bar1"><i style="width:' + (w(vb) * 100).toFixed(1) + '%"></i></span>' +
      (da || db ? '<small class="d d0">' + esc(da || '') + '</small><small class="d d1">' + esc(db || '') + '</small>' : '') + '</div>';
  }).join('');
  const per = sh.visits / sh.frames;
  return '<section class="shots" aria-label="Shot by shot"><h4>Shot by shot</h4><div class="tlk"><span class="k0">' + esc(x.names[0]) + '</span><span class="k1">' + esc(x.names[1]) + '</span></div>' + body +
    '<p class="shn">' + (sh.frames === 1 ? 'From 1 frame' : 'From ' + sh.frames + ' frames') + ', ' + dec1(per) + ' visits a frame. ' + SHOT_NOTE + '</p></section>';
}
// each named player across this match and the past matches on this device
const plainName = n => !n || /^Player [12]$/.test(n);
function careers() {
  const m = store.get(), past = (LS.get('snk.history') || []).filter(x => x && x.names && x.id !== m.started);
  const by = new Map();
  for (const x of (hasProgress(m) ? [m] : []).concat(past)) {
    const sh = E.shotStats(E.matchFrames(x)), win = x.matchOver ? (x.winner !== undefined ? x.winner : x.matchWinner) : null;
    [0, 1].forEach(p => {
      const name = String(x.names[p] || '').trim(); if (plainName(name)) return;
      const k = name.toLocaleLowerCase();
      let c = by.get(k);
      if (!c) by.set(k, c = { name, matches: 0, won: 0, frames: 0, played: 0, hb: 0, b50: 0, b100: 0, mx: 0, breaks: 0, brkPts: 0, sh: E.mkShot() });
      const st = (x.stats || [])[p] || {};
      c.matches++; if (win === p) c.won++;
      c.frames += (x.frames || [])[p] | 0; c.played += (x.results || []).filter(r => r && (r.w === 0 || r.w === 1)).length;
      c.hb = Math.max(c.hb, (x.highBreak || [])[p] | 0); c.b50 += st.b50 | 0; c.b100 += st.b100 | 0; c.breaks += st.breaks | 0; c.brkPts += st.brkPts | 0;
      E.addShot(c.sh, sh.players[p]);
      c.mx += maxCount(x)[p];
    });
  }
  return [...by.values()].sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name)).slice(0, 24);
}
function renderPlayers() {
  const list = careers();
  if (!list.length) return '';
  return '<h3>Players</h3>' + list.map(c => {
    const r = E.shotRates(c.sh), of = (n, d) => d ? n + ' of ' + d : '';
    const tiles = [['Pot success', pct(r.pot), of(c.sh.pots, c.sh.pots + c.sh.missed)], ['Safety success', pct(r.safety), of(c.sh.safeWon, c.sh.safeRated)],
      ['Average break', c.breaks ? (c.brkPts / c.breaks).toFixed(1) : '–', ''], ['Highest break', String(c.hb), ''],
      ['Points per visit', dec1(r.perVisit), ''], ['Scoring visits', pct(r.scoringVisits), of(c.sh.scoring, c.sh.visits)],
      ['50+ breaks', String(c.b50), ''], ['Centuries', String(c.b100), ''],
      ['Black after a red', pct(r.blackOnRed), of(c.sh.blackOnRed, c.sh.onRed)], ['Fouls', String(c.sh.fouls), c.sh.pen ? c.sh.pen + ' points given away' : ''],
      ...(c.mx ? [['Maximums', String(c.mx), '147 breaks']] : [])];
    return '<details class="mcard pcard"><summary><span class="who">' + esc(c.name) + '</span><span class="res num">' + esc(pct(r.pot)) + '<small>pots</small></span>' +
      '<span class="when">' + mxBadge(c.mx) + c.matches + (c.matches === 1 ? ' match' : ' matches') + ', ' + c.won + ' won · ' + c.frames + ' of ' + c.played + ' frames</span></summary>' +
      '<div class="ptiles">' + tiles.map(([l, v, d]) => '<div><b class="num">' + esc(v) + '</b><span>' + l + '</span>' + (d ? '<small>' + esc(d) + '</small>' : '') + '</div>').join('') + '</div>' +
      '<p class="shn">Shot figures come from frames scored since shot tracking began. ' + SHOT_NOTE + '</p></details>';
  }).join('');
}

// ---------- frame timelines: each frame, visit by visit ----------
// tlData: what each open-able frame chip shows, by key "card:frame" ("now:0", "p3:live")
let tlData = {};
const inPlay = x => x.frame && !x.frame.over && !x.matchOver && Array.isArray(x.frame.log) && (x.frame.log.length || x.frame.brkBalls.length) ? x.frame : null;
function framesRow(x, card) {
  const rs = x.results || [], live = card === 'now' ? inPlay(x) : null;
  if (!rs.length && !live) return '';
  let any = false;
  const chip = (k, n, sc, extra, d, mx) => {
    any = true; tlData[card + ':' + k] = d;
    return '<button type="button"' + (mx ? ' class="mx"' : '') + ' data-tl="' + card + ':' + k + '" aria-expanded="false" aria-controls="tl-' + card + '" aria-label="Frame ' + n + ', ' + sc + (extra ? ', in play' : '') + (mx ? ', a maximum break' : '') + '. Show visit by visit">' +
      '<span class="num">' + sc + '</span>' + (extra ? '<small>now</small>' : mx ? '<small>Max</small>' : '') + '</button>';
  };
  const html = rs.map((r, i) => Array.isArray(r.log) ? chip(i, r.n, r.s[0] + '–' + r.s[1], false, { names: x.names, n: r.n, log: r.log, res: r }, E.maximums({ results: [r] }).length > 0)
    : '<span title="Frame ' + r.n + '">' + r.s[0] + '–' + r.s[1] + '</span>').join('') +
    (live ? chip('live', x.frameNo, live.scores[0] + '–' + live.scores[1], true, { names: x.names, n: x.frameNo, log: live.log, run: E.running(live), now: live.scores }) : '');
  return '<div class="frames">' + html + '</div>' + (any ? '<p class="tlhint">Tap a frame to see it visit by visit.</p><div class="tl" id="tl-' + card + '" hidden></div>' : '');
}
// one visit as a short line: what happened, and how the visit ended
function visitRow(v, d, after, last) {
  const N = d.names.map(n => esc(n)), p = v[0] ? 1 : 0, o = p ^ 1, balls = String(v[2] || ''), digits = balls.replace('*', '');
  const pts = E.visitPoints(v), e = v[1], pen = v[3] | 0, w = d.res ? d.res.w : undefined, decided = w === 0 || w === 1;
  const conceded = decided ? N[w ^ 1] + ' concedes' : 'frame ended level';
  let tx, cls = '', nt = '', ncls = '';
  if (pts) {
    tx = N[p] + ' ' + pts + ' break';
    const parts = [];
    if (balls[0] === '*') parts.push('free ball first');
    if (e === 's') parts.push('then a safety');
    else if (e === 'f' || e === 'x') { parts.push('then a foul' + (e === 'x' ? ' and a miss' : '') + ', ' + pen + ' to ' + N[o]); ncls = 'foul'; }
    else if (e === 'c') parts.push(conceded);
    else if (e === '') { parts.push('at the table'); ncls = 'now'; }
    nt = parts.join(', ');
  } else if (e === 's') tx = 'Safety by ' + N[p];
  else if (e === 'f' || e === 'x') { tx = (e === 'x' ? 'Foul and a miss by ' : 'Foul by ') + N[p] + ', ' + pen + ' to ' + N[o]; cls = 'foul'; }
  else if (e === 'a') tx = N[o] + ' plays again';
  else if (e === 'r') tx = 'Balls put back, ' + N[o] + ' plays again';
  else if (e === 'c') tx = conceded[0].toUpperCase() + conceded.slice(1);
  else if (e === 'w') tx = 'Frame over';
  else tx = N[p] + ' misses';
  // the visit that ended the frame says who took it
  const won = last && d.res && !(e === 'c' && !decided) ? (decided ? N[w] + ' wins the frame' : 'Frame ended level') : '';
  const sc = '<span class="ss num"><span' + (p === 0 ? ' class="a"' : '') + '>' + after[0] + '</span>–<span' + (p === 1 ? ' class="a"' : '') + '>' + after[1] + '</span></span>';
  return '<li class="p' + p + (cls ? ' ' + cls : '') + (won ? ' won' : '') + '">' + sc + '<span class="tx">' + tx + '</span>' +
    (nt ? '<span class="nt ' + ncls + '">' + nt[0].toUpperCase() + nt.slice(1) + '</span>' : '') +
    (digits ? '<span class="dots">' + [...digits].map(c => ball(+c)).join('') + '</span>' : '') +
    (won ? '<span class="nt win">' + won + '</span>' : '') + '</li>';
}
function timelineHTML(key) {
  const d = tlData[key], steps = E.replay(d.log, d.run), fin = steps[steps.length - 1], all = d.log.concat(d.run ? [d.run] : []);
  const w = d.res ? d.res.w : undefined, N = d.names.map(n => esc(n));
  const head = d.res ? (w === null ? 'Ended level, ' + fin[0] + '–' + fin[1] : '<span class="w">' + N[w] + '</span> wins, ' + Math.max(...fin) + '–' + Math.min(...fin)) : 'In play, ' + fin[0] + '–' + fin[1];
  return '<div class="tlh"><b class="num">Frame ' + d.n + '</b><span class="tlr">' + head + '</span></div>' +
    '<div class="tlk"><span class="k0">' + N[0] + '</span><span class="k1">' + N[1] + '</span></div>' +
    '<div class="tlc" data-chart="' + esc(key) + '"></div>' +
    (all.length ? '<ol class="tlv">' + all.map((v, i) => visitRow(v, d, steps[i + 1], i === all.length - 1)).join('') + '</ol>' : '<p class="empty">No visits yet.</p>');
}
// the score after each visit, drawn at the box's own width so lines and type stay crisp at any size
function drawChart(host) {
  const d = tlData[host.dataset.chart]; if (!d) return;
  const W = Math.floor(host.clientWidth); if (W < 40) return;
  if (host._w === W) return; host._w = W;
  const steps = E.replay(d.log, d.run), n = steps.length - 1, fin = steps[n];
  const top = Math.max(8, ...steps.map(s => Math.max(s[0], s[1])));
  const unit = [5, 10, 20, 25, 50, 100].find(u => top / u <= 4) || 100, maxY = Math.ceil(top / unit) * unit;
  const H = W < 420 ? 128 : W < 640 ? 150 : 176, L = 34, R = 12, T = 12, B = 10;
  const x = i => (L + (W - L - R) * (n ? i / n : 1)).toFixed(1), y = v => (T + (H - T - B) * (1 - v / maxY)).toFixed(1);
  let g = '';
  for (let v = 0; v <= maxY; v += unit) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="rgba(245,240,228,' + (v ? '.08' : '.18') + ')"/>' +
    '<text x="' + (L - 8) + '" y="' + y(v) + '" dy=".35em" text-anchor="end">' + v + '</text>';
  const line = (p, c) => '<polyline fill="none" stroke="' + c + '" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round" points="' + steps.map((s, i) => x(i) + ',' + y(s[p])).join(' ') + '"/>';
  const w = d.res ? d.res.w : null;
  const mark = w === 0 || w === 1 ? '<line x1="' + x(n) + '" x2="' + x(n) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="rgba(244,213,141,.35)" stroke-dasharray="3 4"/>' +
    '<circle cx="' + x(n) + '" cy="' + y(fin[w]) + '" r="9" fill="rgba(244,213,141,.22)"/><circle cx="' + x(n) + '" cy="' + y(fin[w]) + '" r="5" fill="#f4d58d"/>' : '';
  const label = 'Score after each visit, ' + d.names[0] + ' ' + fin[0] + ', ' + d.names[1] + ' ' + fin[1] + (w === 0 || w === 1 ? '. ' + d.names[w] + ' wins the frame' : '');
  host.innerHTML = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '">' + g +
    line(0, '#f5f0e4') + line(1, '#5aa9ff') + mark + '</svg>';
}
function toggleTimeline(btn) {
  const key = btn.dataset.tl, card = btn.closest('.mcard'), panel = card && card.querySelector('.tl');
  if (!panel || !tlData[key]) return;
  const open = btn.getAttribute('aria-expanded') !== 'true';
  for (const b of card.querySelectorAll('[data-tl]')) b.setAttribute('aria-expanded', String(open && b === btn));
  panel.hidden = !open;
  const hint = card.querySelector('.tlhint'); if (hint) hint.hidden = open;
  if (open) { panel.innerHTML = timelineHTML(key); drawChart(panel.querySelector('.tlc')); } else panel.innerHTML = '';
}
$('history').addEventListener('click', e => { const b = e.target.closest('[data-tl]'); if (b) toggleTimeline(b); });
addEventListener('resize', () => { if (view === 'history') for (const c of document.querySelectorAll('#history .tlc')) drawChart(c); });

const dateText = t => { try { return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } };
function renderHistory() {
  const m = store.get();
  tlData = {};
  const nowM = Object.assign({}, m, { live: m.frame.over ? null : { s: m.frame.scores, n: m.frameNo } });
  $('histNow').innerHTML = hasProgress(m) ? '<h3>' + (m.matchOver ? 'Last match' : 'This match') + '</h3><div class="mcard">' +
    '<div class="who">' + esc(m.names[0]) + ' v ' + esc(m.names[1]) + '</div><div class="when">' + mxBadge(E.maximums(m).length) + 'Frames ' + m.frames[0] + '–' + m.frames[1] + ' · Best of ' + m.bestOf + ' · ' + (m.reds || 15) + ' reds' + (m.matchOver ? '' : ' · frame ' + m.frameNo + ' in play') + '</div>' +
    framesRow(m, 'now') + statsTable(nowM) + shotPanel(m) + shareBtn('now') + '</div>' : '';
  $('histPlayers').innerHTML = renderPlayers();
  const list = histShown = (LS.get('snk.history') || []).filter(x => x && x.names && x.id !== m.started);
  $('histList').innerHTML = '<h3>Past matches</h3>' + (list.length ? list.map((x, i) => '<details class="mcard"><summary><span class="who">' +
    (x.winner === 0 ? '<span class="w">' + esc(x.names[0]) + '</span>' : esc(x.names[0])) + ' v ' + (x.winner === 1 ? '<span class="w">' + esc(x.names[1]) + '</span>' : esc(x.names[1])) +
    '</span><span class="res num">' + x.frames[0] + '–' + x.frames[1] + '</span><span class="when">' + mxBadge(E.maximums(x).length) + dateText(x.ended) + ' · Best of ' + x.bestOf + ' · ' + x.reds + ' reds' + (x.matchOver ? '' : ' · unfinished') + '</span></summary>' +
    framesRow(x, 'p' + i) + statsTable(x) + shotPanel(x) + shareBtn(i) + '</details>').join('') : '<p class="empty">Finished matches show here, with each player\u2019s stats. They stay on this device.</p>');
  $('histPrac').innerHTML = practiceSection();
}
let histShown = [];
const shareBtn = k => '<div class="mshare"><button type="button" class="btn" data-share="' + k + '">Share report</button></div>';
// when the match being scored ended: the time saved with it in past matches, else now
const endedAt = m => { const h = m.matchOver && (LS.get('snk.history') || []).find(x => x && x.id === m.started); return (h && h.ended) || Date.now(); };
$('history').addEventListener('click', e => {
  const b = e.target.closest('[data-share]'); if (!b) return;
  if (b.dataset.share === 'now') shareMatch(store.get(), endedAt(store.get()), b);
  else { const x = histShown[+b.dataset.share]; if (x) shareMatch(x, x.ended, b); }
});

// ---------- share a match report ----------
// Straight to other apps where the browser can (it needs https), else a sheet to copy or save the report.
let share = null;
async function shareMatch(x, when, from) {
  const R = window.SnookerReport, d = R.data(x, when);
  const s = { d, text: R.text(d), name: R.fileName(d), from: from || document.activeElement, blob: null };
  s.png = R.png(d).then(b => (s.blob = b), () => null);
  if (navigator.share) {
    try { await sendShare(s, await s.png); return; }
    catch (e) { if (e && e.name === 'AbortError') return; } // closed by the person; anything else falls back to the sheet
  }
  openShare(s);
}
function sendShare(s, blob) {
  const file = blob && typeof File === 'function' ? new File([blob], s.name + '.png', { type: 'image/png' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: 'Snookd match report', text: s.text });
  return navigator.share({ title: 'Snookd match report', text: s.text });
}
function shareNote(t, k) { $('shareNote').textContent = t; $('shareNote').className = 'note' + (k ? ' ' + k : ''); }
function openShare(s) {
  if (share && share.url) URL.revokeObjectURL(share.url);
  share = s;
  $('shareText').value = s.text;
  $('shareGo').hidden = !navigator.share;
  $('shareCopy').className = navigator.share ? 'btn' : 'btn pri';
  shareNote(navigator.share ? '' : 'Save the picture or copy the text, then send it from any app.');
  const img = $('shareImg'); img.removeAttribute('src');
  s.png.then(b => {
    if (share !== s) return;
    $('sharePng').disabled = !b;
    if (b) { s.url = URL.createObjectURL(b); img.src = s.url; }
  });
  $('shareSheet').firstElementChild.scrollTop = 0;
  $('shareSheet').classList.add('on');
  $('closeShare').focus();
}
function closeShare() {
  $('shareSheet').classList.remove('on');
  if (share && share.from && share.from.isConnected) share.from.focus();
}
function saveFile(blob, file) {
  const a = document.createElement('a'), u = URL.createObjectURL(blob);
  a.href = u; a.download = file; a.rel = 'noopener'; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10000);
}
$('closeShare').onclick = closeShare;
$('shareSheet').addEventListener('click', e => { if (e.target === $('shareSheet')) closeShare(); });
$('shareGo').onclick = () => { const s = share; if (s) sendShare(s, s.blob).catch(e => { if (!e || e.name !== 'AbortError') shareNote('Sharing didn\u2019t work here. Copy or save the report instead.', 'err'); }); };
$('shareTxt').onclick = () => { if (share) saveFile(new Blob([share.text + '\n'], { type: 'text/plain;charset=utf-8' }), share.name + '.txt'); };
$('sharePng').onclick = async () => { const s = share, b = s && (s.blob || await s.png); if (b) saveFile(b, s.name + '.png'); };
$('shareCopy').onclick = async () => {
  if (!share) return;
  const ta = $('shareText');
  let ok = false;
  if (navigator.clipboard && navigator.clipboard.writeText) { try { await navigator.clipboard.writeText(share.text); ok = true; } catch (e) {} }
  if (!ok) { // plain http at home: select the text and copy it the old way
    ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length);
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  }
  shareNote(ok ? 'Copied. Paste it into any message.' : 'Couldn\u2019t copy here. The text below is selected: hold it and choose Copy, or use Save text.', ok ? 'good' : 'err');
};

function renderHome() {
  const m = store.get(), live = hasProgress(m) && !m.matchOver;
  $('resume').hidden = !live;
  if (live) $('resumeText').textContent = m.names[0] + ' ' + m.frame.scores[0] + '–' + m.frame.scores[1] + ' ' + m.names[1] + ' · frame ' + m.frameNo + ', frames ' + m.frames[0] + '–' + m.frames[1];
  const nl = $('newMatchLink');
  nl.querySelector('b').textContent = live || m.matchOver ? 'Start a new match' : 'Score a match';
  nl.querySelector('b + span').textContent = live ? 'This one is saved to your past matches.' : 'The keypad, on this phone.';
}

// ---------- practice drills: one player, scored on this phone ----------
const P = window.SnookerPractice;
const pracData = () => P.fix(LS.get('snk.practice'));
const drillRun = P.Run(null);
let drillRes = null, drillMsg = { t: '', k: '' };
const BALL_ON = { red: 'Red', colour: 'Colour' };
const sessionRow = r => '<div class="prow"><span class="pn"><b>' + esc(P.drill(r.id).name) + '</b><small>' + esc(dateText(r.date)) + '</small></span><span class="ps num">' + esc(P.scoreText(r)) + '</span></div>';
function renderPractice() {
  const data = pracData();
  $('drillList').innerHTML = P.DRILLS.map(d => '<a class="choice drill" href="#practice-' + d.id + '" data-d="' + d.id + '">' + ball(d.ball) +
    '<span><b>' + esc(d.name) + '</b><span>' + esc(d.desc) + '</span></span><span class="pb"><small>Best</small><b class="num">' + esc(P.bestText(data.bests[d.id])) + '</b></span></a>').join('');
  $('pracRecent').innerHTML = data.sessions.length ? '<h3>Recent sessions</h3><div class="mcard plist">' + data.sessions.slice(0, 6).map(sessionRow).join('') + '</div>' : '';
}
// a finished run is not picked up again from the list: the drill starts fresh
$('drillList').addEventListener('click', e => { const a = e.target.closest('[data-d]'); const sv = LS.get('snk.drill'); if (a && sv && sv.state && sv.state.done) LS.set('snk.drill', null); });
function practiceSection() {
  const data = pracData(), done = P.DRILLS.filter(d => data.bests[d.id]);
  return '<h3>Practice</h3>' + (done.length ? '<div class="mcard"><div style="overflow-x:auto"><table class="stbl"><thead><tr><th></th><th>Best</th></tr></thead><tbody>' +
    done.map(d => '<tr><td>' + esc(d.name) + '</td><td>' + esc(P.bestText(data.bests[d.id])) + '</td></tr>').join('') + '</tbody></table></div>' +
    '<div class="plast"><small>Last sessions</small>' + data.sessions.slice(0, 3).map(sessionRow).join('') + '</div></div>'
    : '<p class="empty">Your practice drills and personal bests show here.</p>') +
    '<a class="btn plink" href="#practice">Practice drills</a>';
}
function openDrill(id) {
  const sv = LS.get('snk.drill'), st = sv && sv.state;
  if (st && st.id === id && Array.isArray(st.balls) && Array.isArray(st.shots) && (!st.done || sv.res)) { drillRun.load(st, sv.hist || []); drillRes = st.done ? sv.res : null; }
  else { drillRun.load(P.start(id), []); drillRes = null; }
  drillMsg = { t: drillHint(P.drill(id)), k: '' };
}
const drillHint = d => d.kind === 'attempts' ? 'Tap Pot or Miss after each shot.' : 'Tap each ball you pot. A miss ends the drill.';
function saveDrill() { const x = drillRun.dump(); LS.set('snk.drill', { state: x.state, hist: x.hist.slice(-300), res: drillRes }); }
function drillAct(a) {
  const s0 = drillRun.get();
  if (!s0 || s0.done) return;
  if (prefs.awake) keepAwake(true);
  if (prefs.sound) Sound.unlock();
  const d = P.drill(s0.id);
  if (a === 'undo') {
    const ok = drillRun.undo(); drillMsg = ok ? { t: 'Undone', k: '' } : { t: 'Nothing to undo', k: 'err' };
    if (ok) { buzz(8); if (prefs.sound) Sound.tap(); }
    return drillCommit();
  }
  if (a.t === 'end' && P.empty(s0)) { LS.set('snk.drill', null); location.hash = '#practice'; return; } // nothing done: nothing to save
  const r = drillRun.dispatch(a);
  if (r.error) { drillMsg = { t: r.error, k: 'err' }; buzz([30, 30, 30]); return drillCommit(); }
  const s = drillRun.get();
  if (d.kind === 'attempts') {
    const left = d.n - s.shots.length;
    drillMsg = { t: (a.t === 'pot' ? 'Potted' : a.t === 'miss' ? 'Missed' : 'Ended') + (left > 0 && !s.done ? '. ' + left + ' to go' : ''), k: a.t === 'pot' ? 'good' : '' };
  } else drillMsg = a.t === 'pot' ? { t: E.BALLS[a.v].n + ', ' + a.v + '. ' + P.points(s) + ' so far', k: '' } : { t: '', k: '' };
  if (a.t === 'pot') { buzz(10); if (prefs.sound) Sound.pot(d.value || a.v); } else { buzz(14); if (prefs.sound) Sound.end(); }
  if (d.kind === 'break') { // a century in practice gets the same cheer as in a match
    const b0 = P.points(s0), b1 = P.points(s);
    if (b1 === 147 && b0 < 147) {
      maximum(document.body, { name: d.name, sub: 'In practice · 15 reds, 15 blacks, all six colours', ms: 12000 });
      buzz([60, 40, 60, 40, 60, 40, 220, 90, 400]); if (prefs.sound) Sound.maximum();
    } else if (b0 < 100 && b1 >= 100) {
      celebrate(document.body, { title: 'Century break', num: b1, name: d.name, ms: 2600 });
      buzz([30, 50, 30, 50, 30, 50, 120]); if (prefs.sound) Sound.applause(4);
    }
  }
  if (s.done) {
    const res = P.result(s, Date.now()), x = P.record(LS.get('snk.practice'), res);
    LS.set('snk.practice', x.data);
    drillRes = { r: res, best: x.best, prev: x.prev };
    if (x.best) { buzz([20, 40, 20]); if (prefs.sound) Sound.big(); }
  }
  drillCommit();
}
function drillCommit() { saveDrill(); renderDrill(); }
function flashDrill(v) { const b = $('dPad').querySelector('[data-v="' + v + '"]') || $('dPad').querySelector('[data-a="pot"]'); if (!b) return; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
function drillKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const s = drillRun.get(), a = KEYMAP[e.key];
  if (!s || s.done || a === undefined) return;
  if (e.key === 'Enter' && e.target.tagName === 'BUTTON' && e.code !== 'NumpadEnter') return; // Enter presses a focused button
  const step = typeof a === 'number' ? { t: 'pot', v: a } : a === 'end' ? { t: 'miss' } : a === 'undo' ? 'undo' : null;
  if (!step) return;
  e.preventDefault();
  if (e.repeat) return;
  if (step.t === 'pot') flashDrill(a);
  drillAct(step);
}
// Pot and miss shots so far, with the tries still to come
const trackHTML = (s, d) => '<span class="dots track">' + Array.from({ length: d.n }, (_, i) => i >= s.shots.length ? '<i class="pe"></i>' : s.shots[i] ? ball(d.ball) : '<i class="ms"></i>').join('') + '</span>';
function drillPad(d) {
  const kind = d.kind === 'attempts' ? 'pm' : 'balls', pad = $('dPad');
  if (pad.dataset.kind === kind + d.id) return;
  pad.dataset.kind = kind + d.id;
  pad.classList.toggle('pm', kind === 'pm');
  pad.innerHTML = kind === 'pm'
    ? '<button type="button" class="pk pot" data-a="pot">' + ball(d.ball) + '<span>Pot</span><small>Key 1 to 7</small></button>' +
      '<button type="button" class="pk miss" data-a="miss"><i class="ring" aria-hidden="true"></i><span>Miss</span><small>Key 0</small></button>'
    : BALLS.slice(1).map(b => '<button type="button" class="ball' + (b.v === 1 ? ' red' : '') + '" data-v="' + b.v + '" aria-label="' + b.n + ', ' + b.v + '">' +
      ball(b.v) + '<span class="lbl"><b>' + (b.v === 1 ? 'Red' : b.v) + '</b><small>' + (b.v === 1 ? '' : b.n) + '</small></span></button>').join('');
}
function renderDrill() {
  const s = drillRun.get();
  if (!s) return;
  const d = P.drill(s.id), best = pracData().bests[d.id], done = !!(s.done && drillRes);
  $('dName').textContent = 'Practice · ' + d.name;
  $('drill').classList.toggle('done', done);
  for (const id of ['dScore', 'dInfo', 'dBrk', 'dPad', 'dActs']) $(id).hidden = done;
  $('dMsg').parentElement.hidden = done;
  $('dRes').hidden = !done;
  if (done) return renderDrillResult(d, s);
  const pts = P.points(s), n = P.pots(s), att = d.kind === 'attempts', on = P.ballOn(s);
  $('dL').textContent = d.kind === 'break' ? 'Break' : att ? 'Potted' : 'Points';
  setNum($('dNum'), att ? n : pts);
  $('dTL').textContent = d.target ? 'Target' : 'Best';
  $('dTV').textContent = d.target || P.bestText(best);
  $('dBar').hidden = !d.target;
  if (d.target) $('dBar').firstChild.style.width = Math.min(100, pts / d.target * 100).toFixed(1) + '%';
  $('dScore').classList.toggle('hit', !!d.target && pts >= d.target);
  const onCell = ['Ball on', (on === 'red' ? ball(1, 'mini') : typeof on === 'number' ? ball(on, 'mini') : '') + '<span>' + (on === null ? '–' : BALL_ON[on] || BALLS[on].n) + '</span>'];
  const cells = d.id === 'century' ? [onCell, ['To go', Math.max(0, d.target - pts)], ['Best', esc(P.bestText(best))]]
    : d.kind === 'break' ? [onCell, ['Reds left', s.reds], ['Can reach', pts + P.remaining(s)]]
    : d.kind === 'colours' ? [onCell, ['Cleared', P.cleared(s) + ' of 6'], ['Points left', P.remaining(s)]]
    : [['Attempt', Math.min(s.shots.length + 1, d.n) + ' of ' + d.n], d.value ? ['Points', pts] : ['Missed', s.shots.length - n], d.value ? ['Missed', s.shots.length - n] : ['Hit rate', s.shots.length ? Math.round(n / s.shots.length * 100) + '%' : '–']];
  [...$('dInfo').children].forEach((c, i) => { c.firstChild.textContent = cells[i][0]; c.lastChild.innerHTML = String(cells[i][1]); });
  $('dBrk').innerHTML = att ? '<span>Shots</span>' + trackHTML(s, d)
    : s.balls.length ? '<span>Potted</span><span class="dots">' + dotsHTML(s.balls.slice(-14)) + '</span>'
    : '<span>' + (d.kind === 'colours' ? 'Start with the yellow' : 'Start with a red') + '</span>';
  $('dMsg').textContent = drillMsg.t || drillHint(d); $('dMsg').className = 'msg ' + drillMsg.k;
  drillPad(d);
  if (!att) for (const b of $('dPad').children) {
    const v = +b.dataset.v;
    b.classList.toggle('off', !P.canPot(s, v));
    b.classList.toggle('next', on === v || (on === 'red' && v === 1));
    b.querySelector('small').textContent = v === 1 ? (d.kind === 'colours' ? 'Not in this drill' : s.reds ? s.reds + ' left · 1 point' : 'All potted') : BALLS[v].n;
  }
}
function renderDrillResult(d, s) {
  const { r, best: isBest, prev } = drillRes, att = d.kind === 'attempts';
  $('dResK').textContent = d.name;
  $('dResN').textContent = att ? r.pots : r.points;
  $('dResT').textContent = d.kind === 'break' ? (r.points === 147 ? 'Maximum break, the table cleared' : 'point break' + (d.target ? (r.points >= d.target ? ' · century made' : ' · ' + (d.target - r.points) + ' short of 100') : ''))
    : d.kind === 'colours' ? 'points · ' + r.cleared + ' of 6 colours cleared'
    : 'of ' + r.n + ' potted' + (d.value ? ' · ' + r.points + ' points' : '');
  $('dResB').innerHTML = isBest ? '<span class="pbn">New personal best</span>' : prev ? 'Your best: ' + esc(P.bestText(prev)) : '';
  $('dResD').innerHTML = att ? trackHTML(s, d) : dotsHTML(s.balls);
  $('dResD').hidden = !att && !s.balls.length;
  $('dResW').textContent = 'Saved ' + dateText(r.date);
}
$('dPad').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.v) { flashDrill(+b.dataset.v); drillAct({ t: 'pot', v: +b.dataset.v }); }
  else { flashDrill(0); drillAct({ t: b.dataset.a }); }
});
$('dUndo').onclick = () => drillAct('undo');
$('dEnd').onclick = () => drillAct({ t: 'end' });
$('dAgain').onclick = () => { drillRun.load(P.start(drillRun.get().id), []); drillRes = null; drillMsg = { t: '', k: '' }; drillCommit(); };

// ---------- TV board ----------
const BOARD = '<div class="board">' +
  '<header class="bh"><span class="bl"><img class="mk" src="icon.svg" alt="" width="40" height="40"><span class="wm">Snook<b>d</b></span><span class="sep" aria-hidden="true"></span><span data-k="meta"></span></span><span class="ctl"><button type="button" class="ghost" data-snd>Turn sound on</button><button type="button" class="ghost" data-fs>Full screen</button><span class="live" data-k="live"></span></span></header>' +
  '<section class="sb">' +
    [0, 1].map(p => (p ? '<div class="mid"><div class="fr"><span data-k="f0"></span><small data-k="bo"></small><span data-k="f1"></span></div><div class="lb">Frames</div></div>' : '') +
      '<div class="bp' + (p ? ' r' : '') + '" data-p="' + p + '"><div class="nmrow"><i class="b cue"></i><span class="nm"></span></div><div class="sc">0</div><div class="ex">High break <b class="hb">0</b></div></div>').join('') +
  '</section>' +
  '<section class="binfo"><div class="brkp" data-k="brkp"><small data-k="brkl">Break</small><div class="v"><span data-k="brk">–</span><span class="dots" data-k="dots"></span></div></div>' +
    '<div><small>Ball on</small><div class="v" data-k="on"></div></div><div><small>Remaining</small><div class="v" data-k="rem"></div></div><div><small data-k="rl">Reds left</small><div class="v" data-k="rv"></div></div></section>' +
  '<footer class="tbl"><span class="left"><span class="rack" data-k="rack" aria-label="Balls on the table"></span><span class="chip" data-k="chip"></span></span><span class="last" data-k="tick"></span></footer>' +
  '<div class="banner" data-k="banner"></div>' +
  '<div class="moment" data-k="moment"><div class="sweep"></div><div><div class="lineup">' + [1, 2, 3, 4, 5, 6, 7].map((v, i) => ball(v).replace('<i ', '<i data-i="' + i + '" ')).join('') + '</div><div class="k" data-k="mk"></div><div class="w" data-k="mw"></div><div class="s" data-k="ms"></div><div class="n" data-k="mn"></div></div></div>' +
'</div>';

function Board(root) {
  root.innerHTML = BOARD;
  const q = k => root.querySelector('[data-k="' + k + '"]');
  const el = root.firstChild;
  const momentEl = q('moment'), bannerEl = q('banner');
  let prev = null, bannerT = 0, momentT = 0, sound = false, awakeT = 0;
  for (const b of momentEl.querySelectorAll('.lineup .b')) b.style.animationDelay = (0.25 + b.dataset.i * 0.08) + 's';
  el.addEventListener('pointermove', () => { el.classList.add('awake'); clearTimeout(awakeT); awakeT = setTimeout(() => el.classList.remove('awake'), 3000); });
  el.querySelector('[data-snd]').addEventListener('click', e => { sound = !sound; if (sound) { Sound.unlock(); Sound.pot(1); } e.target.textContent = sound ? 'Sound on' : 'Turn sound on'; });
  function banner(text, kind, ms) {
    bannerEl.textContent = text; bannerEl.className = 'banner ' + kind + ' on';
    clearTimeout(bannerT); bannerT = setTimeout(() => bannerEl.classList.remove('on'), ms || 3200);
  }
  function moment(m, kind, lead) {
    const f = m.frame, w = kind === 'match' ? m.matchWinner : f.winner;
    const lo = Math.min(...f.scores), hi = Math.max(...f.scores);
    q('mk').textContent = (lead || '') + (kind === 'match' ? 'Wins the match' : w === null ? 'Frame ' + m.frameNo : 'Wins frame ' + m.frameNo);
    q('mw').textContent = w === null ? 'Frame ended level' : m.names[w];
    q('ms').innerHTML = kind === 'match' ? '<b>' + Math.max(...m.frames) + '</b>–' + Math.min(...m.frames) : '<b>' + hi + '</b>–' + lo;
    q('mn').textContent = kind === 'match' ? 'Highest break ' + Math.max(...m.highBreak) : 'Frames ' + m.frames[0] + '–' + m.frames[1] + ' · Best of ' + m.bestOf;
    momentEl.classList.remove('on'); void momentEl.offsetWidth; momentEl.classList.add('on');
    clearTimeout(momentT);
    if (kind === 'frame') momentT = setTimeout(() => momentEl.classList.remove('on'), 12000);
  }
  return {
    // m: match state. o: { live, liveText, tick, hint, quiet }
    update(m, o) {
      const f = m.frame, at = f.over || m.matchOver ? -1 : f.turn, st = status(m);
      q('meta').textContent = 'Frame ' + m.frameNo + ' · Best of ' + m.bestOf;
      q('live').textContent = o.liveText || ''; q('live').classList.toggle('ok', !!o.live);
      for (const p of [0, 1]) {
        const c = el.querySelector('.bp[data-p="' + p + '"]');
        c.classList.toggle('at', at === p);
        c.querySelector('.nm').textContent = m.names[p];
        setNum(c.querySelector('.sc'), f.scores[p]);
        c.querySelector('.hb').textContent = m.highBreak[p];
      }
      q('f0').textContent = m.frames[0]; q('f1').textContent = m.frames[1]; q('bo').textContent = '(' + m.bestOf + ')';
      q('brkl').textContent = f.brk ? 'Break · ' + m.names[f.turn] : 'Break';
      q('brk').textContent = f.brk || '–';
      q('dots').innerHTML = dotsHTML(f.brkBalls.slice(-30));
      q('brkp').classList.toggle('big', f.brk >= 50);
      q('on').innerHTML = ballOnBall(f) + '<span>' + esc(ballOnText(f)) + '</span>';
      q('rem').textContent = E.remaining(f);
      q('rl').textContent = f.phase === 'reds' ? 'Reds left' : 'Lead';
      q('rv').textContent = f.phase === 'reds' ? f.reds : Math.abs(f.scores[0] - f.scores[1]);
      // the balls still on the table
      const reds = f.over ? 0 : f.phase === 'reds' ? f.reds : 0;
      const colOn = v => !f.over && (f.phase === 'reds' || (f.phase === 'colours' && v >= f.colour) || (f.phase === 'black' && v === 7));
      q('rack').innerHTML = Array.from({ length: m.reds || 15 }, (_, i) => ball(1, i < reds ? '' : 'gone')).join('') + '<span class="gap"></span>' + [2, 3, 4, 5, 6, 7].map(v => ball(v, colOn(v) ? '' : 'gone')).join('');
      q('chip').textContent = st || '';
      q('tick').textContent = o.tick || '';
      // moments
      const fx = o.quiet ? [] : effects(prev, m);
      const has = t => fx.find(x => x.t === t);
      const max = has('max');
      if (max) { maximum(el, { name: m.names[max.p], sub: maxSub(m), ms: 24000 }); if (sound) Sound.maximum(); } // the frame or match moment waits underneath
      if (has('match')) { moment(m, 'match', max ? 'Maximum 147 · ' : ''); if (sound && !max) Sound.frame(); }
      else if (has('frame')) { moment(m, 'frame', max ? 'Maximum 147 · ' : ''); if (sound && !max) { Sound.frame(); if (has('mile') && has('mile').m === 100) Sound.applause(5); } }
      else if (max) { /* its own sound is already playing */ }
      else if (has('mile')) {
        const x = has('mile');
        if (x.m === 100) { celebrate(el, { title: 'Century break', num: x.brk, name: m.names[x.p] }); if (sound) Sound.applause(5); }
        else { banner('50 break · ' + m.names[x.p], 'gold', 4200); if (sound) Sound.big(); }
      }
      else if (has('foul')) { const x = has('foul'); banner((x.miss ? 'Foul and a miss · ' : 'Foul · ') + x.pen + ' to ' + m.names[x.to], 'foul'); if (sound) Sound.foul(); }
      else if (has('free')) { banner('Free ball · ' + m.names[has('free').p], 'gold', 3000); if (sound) Sound.pot(1); }
      else if (has('pot') && sound) Sound.pot(has('pot').v);
      if (has('newFrame') || (prev && !m.matchOver && !f.over && (prev.matchOver || prev.frame.over))) { momentEl.classList.remove('on'); bannerEl.classList.remove('on'); el.querySelector(':scope > .cele.max')?._close?.(); }
      prev = JSON.parse(JSON.stringify(m));
    },
  };
}
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-fs]')) return;
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch (err) {}
  keepAwake(true);
});

// Turn whatever another device sent into a safe, well-formed match state.
function sanitize(x) {
  if (!x || typeof x !== 'object' || !x.frame) return null;
  const n = (v, lo, hi) => { v = Math.round(+v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo; };
  const f = x.frame, s = a => Array.isArray(a) && a.length >= 2 ? a : [0, 0];
  const phase = ['reds', 'colours', 'black'].includes(f.phase) ? f.phase : 'reds';
  return { names: s(x.names).slice(0, 2).map(v => String(v ?? '').slice(0, 24)), bestOf: n(x.bestOf, 1, 99), frames: s(x.frames).slice(0, 2).map(v => n(v, 0, 99)),
    reds: [3, 6, 10, 15].includes(+x.reds) ? +x.reds : 15,
    frameNo: n(x.frameNo, 1, 999), highBreak: s(x.highBreak).slice(0, 2).map(v => n(v, 0, 999)), matchOver: !!x.matchOver, matchWinner: x.matchWinner === 1 ? 1 : 0,
    last: String(x.last ?? '').slice(0, 80),
    frame: { scores: s(f.scores).slice(0, 2).map(v => n(v, 0, 999)), reds: n(f.reds, 0, 15), turn: f.turn === 1 ? 1 : 0, onColour: !!f.onColour, colour: n(f.colour, 2, 7), phase,
      brk: n(f.brk, 0, 999), fbRun: !!f.fbRun, brkBalls: (Array.isArray(f.brkBalls) ? f.brkBalls : []).slice(-40).map(v => n(v, 1, 7)), over: !!f.over,
      winner: f.winner === 0 || f.winner === 1 ? f.winner : null, fouls: n(f.fouls, 0, 9999), afterFoul: !!f.afterFoul } };
}

let tvState = null, tvBoard = null, soloBoard = null, qrFor = '';
function renderTV() {
  const has = !!tvState;
  $('pair').classList.toggle('on', !has);
  if (!has && Net.mode === 'static') { $('pairNote').textContent = Net.offText(); return; }
  if (!has) {
    $('pairCode').innerHTML = code.split('').map(c => '<span>' + esc(c) + '</span>').join('');
    $('pairNote').textContent = Net.ok === false ? Net.offText() : Net.ok ? 'Waiting for the scorer' : 'Connecting…';
    const url = linkFor('scorer', code);
    if (url !== qrFor) { qrFor = url; $('pairQr').innerHTML = qrSvg(url); }
    return;
  }
  if (!tvBoard) tvBoard = Board($('tv'));
  tvBoard.update(tvState, { live: scorerSeen, liveText: scorerSeen ? 'Live · ' + code.toUpperCase() : 'Scorer offline · ' + code.toUpperCase(), tick: tvState.last });
}
function renderSolo() {
  const m = store.get();
  if (!soloBoard) soloBoard = Board($('solo'));
  soloBoard.update(m, { live: true, liveText: foulArmed ? 'Foul: press the ball' : '1–7 balls · . foul · 0 end turn · ⌫ undo', tick: msg.t || m.last });
}
function qrSvg(text) {
  if (!window.qrcode || !text) return '';
  try {
    const qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
    return '<svg viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" role="img" aria-label="QR code that opens the scorer"><path fill="#08140f" d="' + d + '"/></svg>';
  } catch (e) { return ''; }
}

// ---------- live link between devices ----------
// Three ways to talk: the local server (api/ on the same host), Claude's room when the page runs on claude.ai,
// or none (each device on its own).
const Net = {
  mode: 'none', ok: null, info: null, es: null, room: null, tbl: null, off: null, role: '', code: '',
  offText() {
    if (this.mode === 'static') return 'Linking a phone and a TV isn\u2019t in the online version yet. On the TV, open this page and choose Score on this screen.';
    return this.mode === 'none' ? 'Start the app with npm start to link a phone and a TV.' : 'Live link isn\u2019t available here.';
  },
  async init() {
    // the published site (GitHub Pages) has no server: each device scores on its own
    if (document.querySelector('meta[name="snooker-host"]')?.content === 'static') {
      this.mode = 'static'; this.ok = false; document.documentElement.classList.add('hosted'); return;
    }
    if (window.claude?.use) { this.mode = 'room'; return; }
    if (/^https?:$/.test(location.protocol)) {
      try { const r = await fetch('api/info', { cache: 'no-store' }); if (r.ok) { this.info = await r.json(); this.mode = 'local'; return; } } catch (e) {}
    }
    this.mode = 'none'; this.ok = false;
  },
  async join(c, role) {
    if (c === this.code && role === this.role && (this.es || this.tbl)) return;
    this.leave(); this.code = c; this.role = role; this.ok = null;
    if (this.mode === 'none' || this.mode === 'static') { this.ok = false; render(); return; } // no link here: this device only
    if (this.mode === 'local') {
      const es = this.es = new EventSource('api/t/' + encodeURIComponent(c) + '/events?role=' + role);
      es.onopen = () => { this.ok = true; if (role === 'scorer') publish(true); render(); };
      es.onerror = () => { if (this.es === es) { this.ok = null; render(); } };
      es.addEventListener('state', e => { if (this.es !== es) return; try { const d = JSON.parse(e.data); if (role === 'tv') onRemoteState(d.m); } catch (err) {} });
      es.addEventListener('peers', e => { if (this.es !== es) return; try { onPeers(JSON.parse(e.data)); } catch (err) {} });
      return;
    }
    if (this.mode === 'room') {
      try { this.room = this.room || await window.claude.use('room'); } catch (e) { this.room = null; }
      if (!this.room) { this.ok = false; render(); return; }
      let tbl;
      try { tbl = await this.room.join('tbl-' + c); } catch (e) { this.ok = false; render(); return; }
      if (c !== this.code || role !== this.role) { try { tbl.leave(); } catch (e) {} return; }
      this.tbl = tbl; this.ok = true;
      this.off = tbl.onPeers(ch => {
        const peers = ch.peers.filter(p => !p.sameTab);
        if (role === 'tv') {
          const sc = peers.filter(p => p.presence && p.presence.r === 'scorer' && p.presence.m).sort((a, b) => b.updatedAt - a.updatedAt)[0];
          onPeers({ scorer: sc ? 1 : 0, tv: 0 });
          if (sc) onRemoteState(sc.presence.m);
        } else onPeers({ tv: peers.filter(p => p.presence && p.presence.r === 'tv').length, scorer: 1 });
      }, () => {});
      if (role === 'tv') tbl.presence({ r: 'tv', q: null, m: null }).catch(() => {}); else publish(true);
      render();
      return;
    }
    render();
  },
  leave() {
    if (this.es) { this.es.close(); this.es = null; }
    if (this.tbl) { try { this.off && this.off(); this.tbl.leave(); } catch (e) {} this.tbl = null; this.off = null; }
  },
  send(m) {
    if (this.mode === 'local' && this.code) {
      fetch('api/t/' + encodeURIComponent(this.code) + '/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ m }), keepalive: true }).catch(() => {});
    } else if (this.mode === 'room' && this.tbl) this.tbl.presence({ r: 'scorer', q: ++seq, m }).catch(() => {});
  },
};
let code = '', scorerSeen = false, tvCount = 0, seq = 0;
function onPeers(p) {
  if (view === 'tv') { scorerSeen = p.scorer > 0; renderTV(); }
  else { tvCount = p.tv | 0; renderTvDot(); }
}
function onRemoteState(raw) {
  const s = sanitize(raw); if (!s) return;
  tvState = s; scorerSeen = true; renderTV();
}
const liveText = () => Net.ok === false ? Net.offText() : tvCount ? tvCount + ' TV screen' + (tvCount > 1 ? 's' : '') + ' showing this table.' : 'No TV is showing this table yet.';
function setCode(c) {
  code = c;
  return Net.join(c, view === 'tv' ? 'tv' : 'scorer');
}
let pubT = 0;
function publish(now) {
  if (view !== 'scorer' && view !== 'solo') return;
  const go = () => {
    const m = store.get();
    Net.send({ names: m.names, bestOf: m.bestOf, reds: m.reds, frames: m.frames, frameNo: m.frameNo, highBreak: m.highBreak, matchOver: m.matchOver, matchWinner: m.matchWinner, last: m.last,
      frame: Object.assign({}, m.frame, { brkBalls: m.frame.brkBalls.slice(-40), snap: null, log: undefined }) }); // the TV doesn't use the visit log
  };
  clearTimeout(pubT); if (now === true) go(); else pubT = setTimeout(go, 30);
}
function renderTvDot() {
  const d = $('sTv');
  d.classList.toggle('ok', tvCount > 0);
  d.textContent = Net.ok === false ? 'This phone only' : tvCount ? 'TV live' : 'Connect TV';
  if ($('sheet').classList.contains('on')) $('liveNote').textContent = liveText();
}
// the address another device should open: the scorer (from the TV's QR code) or the TV (from the phone)
function linkFor(kind, c) {
  let base;
  if (Net.mode === 'room') base = PAGE_URL;
  else {
    base = location.origin + location.pathname;
    const h = location.hostname;
    if (Net.info && Net.info.lan && Net.info.lan[0] && (h === 'localhost' || h.startsWith('127.') || h === '::1' || h === '[::1]'))
      base = location.protocol + '//' + Net.info.lan[0] + (location.port ? ':' + location.port : '') + location.pathname;
  }
  return base + '#' + kind + '-' + c;
}

// ---------- home picture: the table from above at the start of a frame ----------
function drawHero() {
  const W = 100, H = 180, put = (v, x, y, cls) => ball(v, cls).replace('style="', 'style="left:' + (x - 3.2) + '%;top:' + (y / H * 100 - 1.8) + '%;');
  let reds = '';
  for (let r = 0; r < 5; r++) for (let i = 0; i <= r; i++) reds += put(1, 50 + (i - r / 2) * 6.6, 62 - r * 6.2);
  const html = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="position:absolute;inset:0;width:100%;height:100%" aria-hidden="true">' +
    '<defs><radialGradient id="lampg" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="#2f8a5d"/><stop offset=".7" stop-color="#145a3a"/><stop offset="1" stop-color="#0b3423"/></radialGradient>' +
    '<linearGradient id="wood" x1="0" x2="1"><stop offset="0" stop-color="#3a2212"/><stop offset=".5" stop-color="#5a351c"/><stop offset="1" stop-color="#2d190c"/></linearGradient></defs>' +
    '<rect x="0" y="0" width="100" height="180" rx="7" fill="url(#wood)"/>' +
    '<rect x="6" y="6" width="88" height="168" rx="2" fill="url(#lampg)"/>' +
    '<rect x="6" y="6" width="88" height="168" rx="2" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="2.4"/>' +
    [[6, 6], [94, 6], [6, 90], [94, 90], [6, 174], [94, 174]].map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="4" fill="#050a07"/>').join('') +
    '<line x1="6" y1="140" x2="94" y2="140" stroke="rgba(245,240,228,.35)" stroke-width=".4"/>' +
    '<path d="M36 140a14 14 0 0 0 28 0" fill="none" stroke="rgba(245,240,228,.35)" stroke-width=".4"/></svg>';
  $('rk').innerHTML = html + reds + put(7, 50, 20) + put(6, 50, 69) + put(5, 50, 90) + put(4, 50, 140) + put(3, 36, 140) + put(2, 64, 140) +
    '<i class="b" style="left:' + (55 - 3.2) + '%;top:' + (150 / H * 100 - 1.8) + '%;--c:#f5f0e4;--d:#a9a290"></i>';
}

// ---------- rules guide: one card per rule, each with the tap that records it ----------
const K = k => '<kbd>' + k + '</kbd>';                       // a key on a number pad or keyboard
const T = (t, c) => '<kbd class="tap' + (c ? ' ' + c : '') + '">' + t + '</kbd>'; // a button in the app
const G = (...a) => '<span class="kg">' + a.join(' ') + '</span>';               // keeps a key and its partner on one line
const KR = K('1') + '–' + K('7');
const RULES = [
  { id: 'balls', chip: 'Balls', h: 'Reds are worth 1, the colours 2 to\u00a07',
    p: 'Each red scores 1. The six colours climb in value from yellow at 2 to black at 7. A full frame starts with 15 reds, and the app also plays 10 or 6 for a quicker game.',
    extra: () => '<ul class="rballs">' + BALLS.slice(1).map(b => '<li>' + ball(b.v, 'mini') + '<b class="num">' + b.v + '</b><span>' + b.n + '</span></li>').join('') + '</ul>',
    keys: ['Tap the ball, or press ' + G(KR)] },
  { id: 'order', chip: 'Order of play', h: 'Pot a red, then a colour',
    p: 'While reds are left, every red earns a shot at any colour, and a potted colour goes back on its spot. Once the reds are gone, the colours go down for good in order of value, yellow first and black last.',
    extra: () => '<div class="rseq"><span>' + ball(1, 'mini') + 'then any colour, while reds are left</span><span>Then in order ' + [2, 3, 4, 5, 6, 7].map(v => ball(v, 'mini')).join('') + '</span></div>',
    keys: ['Only the balls you can pot are lit, and the ball on glows', 'Two reds in one shot: ' + G(T('Red'), 'twice')] },
  { id: 'break', chip: 'Breaks', h: 'A break is one visit to the table',
    p: 'Each frame opens with a break-off from the D, and the players take turns to break off. After that, a break is the run of points from one visit. It grows with every pot and ends on a missed pot, a safety or a foul.',
    keys: [G(T('End turn'), 'or', K('0')) + ' after a missed pot', G(T('Safety'), 'or', K('8')) + ' after a safety shot'] },
  { id: 'foul', chip: 'Fouls', h: 'A foul gives the opponent at least\u00a04',
    p: 'The penalty is the highest of 4, the value of the ball on, and the value of the ball involved, such as the ball hit first or the one that went in. The points go to the opponent, who can play from there or have the offender play again.',
    keys: [T('Foul', 'foul') + ' then the ball involved, or ' + G(K('.'), 'then', KR), 'To send the offender back in: ' + T('Plays again'), 'A red that went in stays down: ' + G(T('Red off'), 'or', K('*'))] },
  { id: 'free', chip: 'Free ball', h: 'Snookered after a foul? Take a free ball',
    p: 'If a foul leaves the next player unable to hit both edges of the ball on, they may pick any other ball and play it as if it were the ball on. Potting it scores what the ball on would have.',
    keys: ['After the foul, ' + G(T('Free ball'), 'or', K('9'))] },
  { id: 'miss', chip: 'Foul and a miss', h: 'After a miss, the balls can go back',
    p: 'When a player makes no real attempt to hit the ball on, the referee calls a foul and a miss. The opponent takes the penalty and may have the balls put back where they were, for the offender to play the shot again.',
    keys: [T('Foul', 'foul') + ' then ' + T('Foul and a miss') + ' then the ball involved', 'To replay the shot: ' + T('Put balls back')] },
  { id: 'black', chip: 'Re-spotted black', h: 'Level after the black? It goes back on',
    p: 'If the scores are tied once the last black is potted or fouled, the black is spotted again and played on its own. The first player to score, by potting it or from the other player\u2019s foul, wins the frame.',
    keys: ['The app re-spots it for you', 'Then ' + G(T('Black'), 'or', K('7') + ',') + ' or a foul as usual'] },
  { id: 'snookers', chip: 'Snookers', h: 'Behind by more than is left? You need snookers',
    p: 'Remaining is the most that can still be scored from the balls on the table. Once a player trails by more than that, only penalty points from the opponent\u2019s fouls can close the gap, so they lay snookers to force them.',
    keys: ['Shown for you beside the break: <span class="chip">Needs snookers</span>'] },
  { id: 'concede', chip: 'Conceding', h: 'A player can concede the frame',
    p: 'This usually happens when the frame is out of reach. The player ahead takes the frame, and play moves on to the next one.',
    keys: ['In the menu, ' + T('End this frame') + ' and tap again to confirm, or ' + G(K('+'), 'twice')] },
];
function buildRules() {
  $('rTopics').innerHTML = RULES.map(r => '<button type="button" data-go="' + r.id + '">' + r.chip + '</button>').join('');
  $('rCards').innerHTML = RULES.map(r => '<section class="mcard rcard" id="rule-' + r.id + '" aria-labelledby="rh-' + r.id + '"><h3 id="rh-' + r.id + '">' + r.h + '</h3><p>' + r.p + '</p>' +
    (r.extra ? r.extra() : '') + '<div class="rkey"><small>In the app</small>' + r.keys.map(k => '<div>' + k + '</div>').join('') + '</div></section>').join('');
}
$('rTopics').addEventListener('click', e => {
  const b = e.target.closest('[data-go]'), card = b && $('rule-' + b.dataset.go);
  if (card) card.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
});

// ---------- routing ----------
let view = '';
function render() {
  if (view === 'scorer') { renderScorer(); renderTvDot(); }
  else if (view === 'solo') renderSolo();
  else if (view === 'tv') renderTV();
  else if (view === 'drill') renderDrill();
}
function route() {
  const h = location.hash.replace('#', '');
  if (h.startsWith('scorer-')) { // opened from the TV's QR code
    const c = cleanCode(h.slice(7));
    if (c.length >= 4) { LS.set('snk.code', c); toast('Linked to the TV ' + c.toUpperCase()); }
    location.replace('#scorer'); return;
  }
  if (h.startsWith('practice-') && !P.drill(h.slice(9))) { location.replace('#practice'); return; }
  if ((h === 'scorer' || h === 'solo') && needsNames(store.get())) { location.replace(h === 'solo' ? '#setup-solo' : '#setup'); return; }
  const v = h === 'scorer' || h === 'solo' || h === 'history' || h === 'practice' || h === 'rules' ? h : h === 'setup' || h === 'setup-solo' ? 'setup' : h.startsWith('practice-') ? 'drill' : h === 'tv' || h.startsWith('tv-') ? 'tv' : 'home';
  // Back goes where you came from; practice and stats link to each other, so neither sends you round in a loop
  if (v === 'history' && view && view !== 'history' && view !== 'practice' && view !== 'drill' && view !== 'rules') $('histBack').setAttribute('href', view === 'home' ? '#' : '#' + view);
  if (v === 'practice' && (view === 'home' || view === 'history')) $('pracBack').setAttribute('href', view === 'home' ? '#' : '#history');
  if (v === 'rules' && view && view !== 'rules') $('rulesBack').setAttribute('href', view === 'home' ? '#' : '#' + view);
  // Back from the names screen: to the match being scored if there is one, else home
  if (v === 'setup') $('suBack').setAttribute('href', (view === 'scorer' || view === 'solo') && !needsNames(store.get()) ? '#' + view : '#');
  const changed = v !== view;
  if (changed && (v === 'rules' || view === 'rules' || v === 'setup')) scrollTo(0, 0);
  view = v;
  for (const id of ['home', 'setup', 'scorer', 'tv', 'solo', 'history', 'practice', 'drill', 'rules']) $(id).classList.toggle('on', id === v);
  if (v !== 'scorer') $('sheet').classList.remove('on');
  if (changed) $('shareSheet').classList.remove('on');
  if (v !== 'tv') $('pair').classList.remove('on');
  document.title = v === 'tv' ? 'Snookd · TV' : 'Snookd';
  if (v === 'tv') {
    let c = cleanCode(h.slice(3));
    if (c.length < 4) { c = LS.get('snk.tvcode') || newCode(); LS.set('snk.tvcode', c); location.replace('#tv-' + c); return; }
    if (c !== code || changed) { tvState = null; scorerSeen = false; }
    setCode(c); keepAwake(true);
  } else if (v === 'scorer' || v === 'solo') {
    const saved = cleanCode(LS.get('snk.code'));
    const c = saved.length >= 4 ? saved : newCode();
    LS.set('snk.code', c);
    setCode(c);
  } else if (v === 'setup') { if (changed || suFor !== (h === 'setup-solo' ? 'solo' : 'scorer')) openSetup(h === 'setup-solo' ? 'solo' : 'scorer'); }
  else if (v === 'history') renderHistory();
  else if (v === 'practice') renderPractice();
  else if (v === 'drill') { openDrill(h.slice(9)); if (prefs.awake) keepAwake(true); }
  else { drawHero(); renderHome(); }
  if (!msg.t) say(store.get().last);
  render();
}
addEventListener('hashchange', route);
buildPad();
buildRules();
Net.init().then(() => {
  if (Net.mode === 'none') $('homeNote').textContent = 'Free to use. No sign-up. Start it with npm start to link a phone and a TV.';
  if (Net.mode === 'static') $('homeNote').textContent = 'Free to use. No sign-up. Your matches stay on this device.';
  const hot = window.claude?.hot;
  if (hot && hot.ready) hot.ready(boot); else boot(hot?.data ?? {});
});
}
