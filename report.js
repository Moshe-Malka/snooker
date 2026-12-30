/* Snookd: the match report. A plain-text summary and a picture of the result.
   Plain script: defines SnookerReport on the global object (and module.exports in Node, for the tests).
   data() and text() are pure; png() draws the report card on a canvas in the browser. */
(function (root) {
  'use strict';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const num = v => { v = Math.round(+v); return Number.isFinite(v) && v > 0 ? v : 0; };
  const pair = a => Array.isArray(a) && a.length >= 2 ? [num(a[0]), num(a[1])] : [0, 0];

  // "28 Dec 2026", in the device's own time zone
  function dateText(t) {
    const d = new Date(t);
    if (!t || isNaN(d)) return '';
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  // One shape for the report, from a match state (the one being scored) or a saved past match.
  // when: the time the match ended or the report was made.
  function data(x, when) {
    const names = [0, 1].map(p => String((x.names && x.names[p]) || 'Player ' + (p + 1)));
    const f = x.frame; // only a match state has one
    const over = !!x.matchOver;
    const winner = over ? (f ? x.matchWinner : x.winner) : null;
    const live = f ? (f.over || over ? null : { s: pair(f.scores), n: num(x.frameNo) || 1 }) : (x.live ? { s: pair(x.live.s), n: num(x.live.n) || 1 } : null);
    const frames = (x.results || []).map(r => ({ n: num(r.n), s: pair(r.s), w: r.w === 0 || r.w === 1 ? r.w : null }));
    const st = x.stats || [{}, {}];
    // breaks of 50 and over: each one when the match saved them, else only how many
    const big = [[], []], count = [0, 0], cent = [0, 0];
    for (const b of Array.isArray(x.big) ? x.big : []) if (b && (b.p === 0 || b.p === 1) && num(b.v) >= 50) big[b.p].push(num(b.v));
    for (const p of [0, 1]) { count[p] = num(st[p] && st[p].b50) + num(st[p] && st[p].b100); cent[p] = num(st[p] && st[p].b100); }
    if (f && !f.over && !f.brkDone && num(f.brk) >= 50) { big[f.turn === 1 ? 1 : 0].push(num(f.brk)); count[f.turn === 1 ? 1 : 0]++; if (num(f.brk) >= 100) cent[f.turn === 1 ? 1 : 0]++; }
    const known = [0, 1].map(p => big[p].length === count[p]);
    return {
      names, bestOf: num(x.bestOf) || 1, reds: num(x.reds) || 15, won: pair(x.frames), over, winner,
      frames, live: live && (live.s[0] || live.s[1]) ? live : null, unfinished: !over,
      high: pair(x.highBreak),
      fifties: [0, 1].map(p => known[p] ? big[p].filter(v => v < 100) : null), fiftyCount: [0, 1].map(p => count[p] - cent[p]),
      centuries: [0, 1].map(p => known[p] ? big[p].filter(v => v >= 100) : null), centuryCount: cent,
      points: [0, 1].map(p => frames.reduce((a, r) => a + r.s[p], 0) + (live ? live.s[p] : 0)),
      date: dateText(when),
    };
  }

  function resultLine(d) {
    const [a, b] = d.won;
    if (d.over && d.winner !== null) return d.names[d.winner] + ' wins ' + Math.max(a, b) + '–' + Math.min(a, b);
    if (a === b) return 'Frames ' + a + '–' + b + ', match not finished';
    const lead = a > b ? 0 : 1;
    return d.names[lead] + ' leads ' + Math.max(a, b) + '–' + Math.min(a, b) + ', match not finished';
  }

  // the breaks one player made in one group, as words
  const breaksText = (list, n) => list ? (list.length ? list.join(', ') : 'none') : (n ? n + (n === 1 ? ' break' : ' breaks') : 'none');

  function text(d) {
    const L = [];
    L.push('Snooker match report');
    L.push(d.names[0] + ' v ' + d.names[1]);
    L.push([d.date, 'Best of ' + d.bestOf, d.reds + ' reds'].filter(Boolean).join(' · '));
    L.push('');
    L.push(resultLine(d));
    L.push('');
    L.push('Frames');
    if (!d.frames.length && !d.live) L.push('No frames finished');
    for (const r of d.frames) L.push('Frame ' + r.n + ': ' + r.s[0] + '–' + r.s[1] + ' (' + (r.w === null ? 'level' : d.names[r.w]) + ')');
    if (d.live) L.push('Frame ' + d.live.n + ': ' + d.live.s[0] + '–' + d.live.s[1] + ' (in play)');
    L.push('');
    L.push('Highest break');
    for (const p of [0, 1]) L.push(d.names[p] + ': ' + d.high[p]);
    for (const [title, lists, counts] of [['50+ breaks', d.fifties, d.fiftyCount], ['Centuries', d.centuries, d.centuryCount]]) {
      L.push('');
      L.push(title);
      if (!counts[0] && !counts[1]) L.push('None');
      else for (const p of [0, 1]) L.push(d.names[p] + ': ' + breaksText(lists[p], counts[p]));
    }
    L.push('');
    L.push('Scored with Snookd');
    return L.join('\n');
  }

  // a file name like "snookd-sam-v-alex-28-dec-2026"
  function fileName(d) {
    const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '');
    return ['snookd', slug(d.names[0]) || 'player-1', 'v', slug(d.names[1]) || 'player-2', slug(d.date)].filter(Boolean).join('-');
  }

  // ---------- the report card picture (browser only) ----------
  const W = 1080, H = 1350, PAD = 72;
  const C = { felt: '#08140f', cloth: '#0e3a27', ivory: '#f5f0e4', mute: '#9db1a6', faint: '#6f8579', chalk: '#5aa9ff', win: '#f4d58d',
    line: 'rgba(245,240,228,.10)', line2: 'rgba(245,240,228,.18)', panel: 'rgba(255,255,255,.035)', panel2: 'rgba(255,255,255,.07)' };
  const NUM = '"Saira Condensed", "Arial Narrow", sans-serif', UI = '"Inter Tight", "Segoe UI", system-ui, sans-serif';
  const FONTS = ['600 40px "Saira Condensed"', '700 40px "Saira Condensed"', '800 40px "Saira Condensed"', '500 30px "Inter Tight"', '600 30px "Inter Tight"'];

  async function loadFonts() {
    if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return;
    try { await Promise.all(FONTS.map(f => document.fonts.load(f))); } catch (e) {}
  }
  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  // write text no wider than max: smaller first, then cut short with "…"
  function fit(g, s, x, y, max, weight, size, family, min) {
    s = String(s);
    let px = size;
    g.font = weight + ' ' + px + 'px ' + family;
    while (g.measureText(s).width > max && px > (min || size)) { px -= 2; g.font = weight + ' ' + px + 'px ' + family; }
    if (g.measureText(s).width > max) {
      while (s.length > 1 && g.measureText(s + '…').width > max) s = s.slice(0, -1).trimEnd();
      s += '…';
    }
    g.fillText(s, x, y);
    return px;
  }
  function ballAt(g, x, y, r, c, d) {
    g.save();
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = r * 0.5; g.shadowOffsetY = r * 0.24;
    const body = g.createRadialGradient(x, y - r * 0.1, 0, x, y - r * 0.1, r);
    body.addColorStop(0, c); body.addColorStop(0.45, c); body.addColorStop(1, d);
    g.fillStyle = body; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.restore();
    const hx = x - r * 0.32, hy = y - r * 0.44, hi = g.createRadialGradient(hx, hy, 0, hx, hy, r * 0.6);
    hi.addColorStop(0, 'rgba(255,255,255,.9)'); hi.addColorStop(0.17, 'rgba(255,255,255,.9)'); hi.addColorStop(0.43, 'rgba(255,255,255,.25)'); hi.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hi; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }

  // the app icon: a cue ball snookered behind the black, the red beyond (as in icon.svg)
  const RED = '#f0364c';
  function mark(g, x, y, s) {
    g.save();
    rr(g, x, y, s, s, s * 0.24); g.clip();
    const cl = g.createRadialGradient(x + s / 2, y + s * 0.08, 0, x + s / 2, y + s * 0.08, s * 1.05);
    cl.addColorStop(0, '#1b5a3c'); cl.addColorStop(0.55, '#0d2f20'); cl.addColorStop(1, '#07130e');
    g.fillStyle = cl; g.fillRect(x, y, s, s);
    ballAt(g, x + s * 0.703, y + s * 0.258, s * 0.117, '#e11937', '#4f0512');
    ballAt(g, x + s * 0.527, y + s * 0.453, s * 0.164, '#2b2f2d', '#030404');
    ballAt(g, x + s * 0.32, y + s * 0.707, s * 0.1875, '#fbf7ec', '#a9a290');
    g.restore();
    g.save(); g.strokeStyle = 'rgba(245,240,228,.16)'; g.lineWidth = 2; rr(g, x, y, s, s, s * 0.24); g.stroke(); g.restore();
  }

  function draw(cv, d) {
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.textBaseline = 'alphabetic';
    // the cloth under a lamp
    g.fillStyle = C.felt; g.fillRect(0, 0, W, H);
    let gr = g.createRadialGradient(W / 2, 0, 0, W / 2, 0, H * 0.95);
    gr.addColorStop(0, C.cloth); gr.addColorStop(0.62, C.felt); gr.addColorStop(1, C.felt);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    gr = g.createRadialGradient(W / 2, -H * 0.06, 0, W / 2, -H * 0.06, W * 0.7);
    gr.addColorStop(0, 'rgba(255,236,190,.12)'); gr.addColorStop(1, 'rgba(255,236,190,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);

    // brand and date
    mark(g, PAD, 76, 54);
    g.textAlign = 'left'; g.font = '800 50px ' + NUM; g.fillStyle = C.ivory; g.fillText('Snook', PAD + 72, 120);
    g.fillStyle = RED; g.fillText('d', PAD + 72 + g.measureText('Snook').width, 120);
    g.fillStyle = C.mute;
    g.textAlign = 'right'; g.font = '500 30px ' + UI; g.fillText(d.date, W - PAD, 115);

    // title and match
    g.textAlign = 'left'; g.fillStyle = C.ivory; g.font = '800 104px ' + NUM; g.fillText('Match report', PAD, 238);
    g.fillStyle = C.mute; g.font = '500 32px ' + UI;
    g.fillText('Best of ' + d.bestOf + ' · ' + d.reds + ' reds' + (d.unfinished ? ' · not finished' : ''), PAD, 296);

    // Three blocks between the title and the foot: the players, each frame's score, the breaks.
    // Their heights depend on how many frames there are; the space left is shared out between them.
    const pw = W - PAD * 2, ph = 136, gap = 14;
    const chips = d.frames.map(r => ({ n: r.n, s: r.s, w: r.w })).concat(d.live ? [{ n: d.live.n, s: d.live.s, w: null, live: true }] : []);
    const cols = chips.length <= 5 ? 5 : chips.length <= 12 ? 6 : chips.length <= 24 ? 8 : 10;
    const rows = Math.min(4, Math.ceil(chips.length / cols) || 1), shown = Math.min(chips.length, cols * 4);
    const ch = [100, 92, 78, 62][rows - 1], cw = (pw - gap * (cols - 1)) / cols;
    const hPlayers = ph * 2 + 18, hFrames = 34 + rows * ch + (rows - 1) * gap, hBreaks = 22 + 3 * 68 + 12;
    const top = 330, bottom = H - 104, spare = Math.max(0, bottom - top - hPlayers - hFrames - hBreaks);
    const between = Math.min(110, spare / 3), lead = (spare - between * 2) / 2;
    const yPlayers = top + Math.min(lead, between / 2), yFrames = yPlayers + hPlayers + between, yBreaks = yFrames + hFrames + between;

    // the two players and the frames they won
    for (const p of [0, 1]) {
      const y = yPlayers + p * (ph + 18), won = d.winner === p;
      rr(g, PAD, y, pw, ph, 34);
      if (won) { const pg = g.createLinearGradient(0, y, 0, y + ph); pg.addColorStop(0, 'rgba(244,213,141,.16)'); pg.addColorStop(1, 'rgba(244,213,141,.04)'); g.fillStyle = pg; }
      else g.fillStyle = C.panel;
      g.fill(); g.lineWidth = 2; g.strokeStyle = won ? 'rgba(244,213,141,.55)' : C.line; g.stroke();
      g.textAlign = 'right'; g.fillStyle = won ? C.win : C.ivory; g.font = '800 116px ' + NUM;
      const fr = String(d.won[p]), fw = g.measureText(fr).width;
      g.fillText(fr, W - PAD - 40, y + ph / 2 + 41);
      g.textAlign = 'left';
      const nameMax = pw - 40 - 40 - fw - 32;
      if (won) {
        g.fillStyle = C.win; g.font = '600 26px ' + UI; g.fillText('Wins the match', PAD + 40, y + 50);
        g.fillStyle = C.ivory; fit(g, d.names[p], PAD + 40, y + 104, nameMax, '600', 48, UI, 34);
      } else {
        g.fillStyle = d.winner === null ? C.ivory : C.mute; fit(g, d.names[p], PAD + 40, y + ph / 2 + 17, nameMax, '600', 48, UI, 34);
      }
    }

    // each frame's score: a label on top, the score below with the winner's side in gold
    let y = yFrames + 22;
    g.fillStyle = C.mute; g.font = '600 28px ' + UI; g.textAlign = 'left'; g.fillText('Frames', PAD, y);
    const areaT = yFrames + 34;
    if (!chips.length) { g.fillStyle = C.faint; g.font = '500 30px ' + UI; g.fillText('No frames finished', PAD, areaT + 56); }
    if (shown < chips.length) { g.textAlign = 'right'; g.fillStyle = C.faint; g.font = '500 24px ' + UI; g.fillText('First ' + shown + ' of ' + chips.length, W - PAD, y); }
    for (let i = 0; i < shown; i++) {
      const c = chips[i], cx = PAD + (i % cols) * (cw + gap), cy = areaT + Math.floor(i / cols) * (ch + gap);
      rr(g, cx, cy, cw, ch, Math.min(20, ch / 3)); g.fillStyle = C.panel2; g.fill();
      if (c.live) { g.lineWidth = 2; g.strokeStyle = 'rgba(90,169,255,.6)'; g.stroke(); }
      const ls = Math.round(Math.max(18, ch * 0.21)), label = c.live ? (cw < 120 ? 'Live' : 'In play') : (cw < 120 ? String(c.n) : 'Frame ' + c.n);
      g.textAlign = 'center'; g.fillStyle = c.live ? C.chalk : C.faint; fit(g, label, cx + cw / 2, cy + ls + 8, cw - 12, '500', ls, UI, 16);
      // the score, made smaller until it fits the chip
      const parts = [String(c.s[0]), '–', String(c.s[1])];
      let fs = Math.round(ch * 0.44), ws;
      const measure = () => { g.font = '700 ' + fs + 'px ' + NUM; ws = parts.map(t => g.measureText(t).width); return ws[0] + ws[1] + ws[2] + 8; };
      while (measure() > cw - 16 && fs > 18) fs--;
      let sx = cx + (cw - (ws[0] + ws[1] + ws[2] + 8)) / 2;
      const by = cy + ch - Math.round(ch * 0.17);
      g.textAlign = 'left';
      g.fillStyle = c.w === 0 ? C.win : C.ivory; g.fillText(parts[0], sx, by); sx += ws[0] + 4;
      g.fillStyle = C.faint; g.fillText(parts[1], sx, by); sx += ws[1] + 4;
      g.fillStyle = c.w === 1 ? C.win : C.ivory; g.fillText(parts[2], sx, by);
    }

    // breaks: one row each, a column for each player
    y = yBreaks + 22;
    const lx = PAD, c1 = PAD + 330, cw2 = (W - PAD - c1) / 2, colR = [c1 + cw2, W - PAD];
    g.textAlign = 'left'; g.fillStyle = C.mute; g.font = '600 28px ' + UI; g.fillText('Breaks', lx, y);
    for (const p of [0, 1]) { g.textAlign = 'right'; g.fillStyle = d.winner === p ? C.win : C.ivory; fit(g, d.names[p], colR[p], y, cw2 - 24, '600', 28, UI, 22); }
    const list = (l, n) => l ? (l.length ? l.join(', ') : '–') : (n ? n + '' : '–');
    const rowsB = [['Highest break', p => String(d.high[p])], ['50+ breaks', p => list(d.fifties[p], d.fiftyCount[p])], ['Centuries', p => list(d.centuries[p], d.centuryCount[p])]];
    rowsB.forEach(([label, val], i) => {
      const ry = y + 22 + i * 68;
      g.fillStyle = C.line; g.fillRect(PAD, ry, pw, 2);
      g.textAlign = 'left'; g.fillStyle = C.mute; g.font = '500 30px ' + UI; g.fillText(label, lx, ry + 47);
      for (const p of [0, 1]) { g.textAlign = 'right'; g.fillStyle = C.ivory; fit(g, val(p), colR[p], ry + 51, cw2 - 24, '700', 44, NUM, 28); }
    });

    // foot
    g.fillStyle = C.line; g.fillRect(PAD, H - 80, pw, 2);
    g.textAlign = 'left'; g.fillStyle = C.faint; g.font = '500 26px ' + UI; g.fillText('Scored with Snookd. Free, no sign-up.', PAD, H - 34);
    const bx = W - PAD - 12;
    [7, 6, 5, 4, 3, 2, 1].forEach((v, i) => ballAt(g, bx - i * 30, H - 43, 11, BALL_C[v], BALL_D[v]));
    return cv;
  }
  const BALL_C = [null, '#c8102e', '#f5c400', '#0f8a3c', '#7a4a24', '#1560bd', '#f08cb4', '#141414'];
  const BALL_D = [null, '#5c0714', '#9a6f00', '#04401b', '#3b2010', '#08326a', '#b0527c', '#000000'];

  // the report card as a PNG
  async function png(d) {
    await loadFonts();
    const cv = draw(document.createElement('canvas'), d);
    return new Promise(res => { try { cv.toBlob(b => res(b), 'image/png'); } catch (e) { res(null); } });
  }

  const api = { data, text, fileName, dateText, draw, png, W, H };
  root.SnookerReport = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
