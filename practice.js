/* Practice drills for one player. Plain script: defines SnookerPractice on the global object.
   All functions are pure: they take a state and return a new one. Match scoring lives in engine.js. */
(function (root) {
  'use strict';
  const NAMES = [null, 'red', 'yellow', 'green', 'brown', 'blue', 'pink', 'black'];
  const COLOURS_MAX = 27; // yellow to black
  const clone = s => JSON.parse(JSON.stringify(s));

  // kind: 'break' (reds then colours, as in a match), 'colours' (yellow to black), 'attempts' (Pot or Miss, n tries)
  const DRILLS = [
    { id: 'lineup', name: 'Line-up', kind: 'break', reds: 15, ball: 1,
      desc: 'All 15 reds in a line with the colours on their spots. Make the biggest break you can.' },
    { id: 'colours', name: 'Colours clearance', kind: 'colours', ball: 2,
      desc: 'Yellow to black in order. Clear as many as you can, 27 points at most.' },
    { id: 'long', name: 'Long pots', kind: 'attempts', n: 10, value: 0, ball: 5,
      desc: 'Ten long pots from baulk. Tap Pot or Miss for each one.' },
    { id: 'century', name: 'Century attempt', kind: 'break', reds: 15, target: 100, ball: 6,
      desc: 'The line-up, with 100 as the target. Watch the break climb.' },
    { id: 'black', name: 'Black from spot', kind: 'attempts', n: 10, value: 7, ball: 7,
      desc: 'Pot a red, then the black off its spot. Ten tries.' },
  ];
  const drill = id => DRILLS.find(d => d.id === id) || null;

  // A fresh run of a drill.
  function start(id) {
    const d = drill(id);
    if (!d) return null;
    return { id, balls: [], shots: [], reds: d.kind === 'break' ? d.reds : 0, onColour: false, colour: 2, done: false, ended: null };
  }

  // What must be potted next: 'red', 'colour' (any colour after a red), 2 to 7, or null (attempts drill or finished).
  function ballOn(s) {
    const d = drill(s.id);
    if (!d || s.done || d.kind === 'attempts') return null;
    if (s.reds > 0 && !s.onColour) return 'red';
    if (s.onColour) return 'colour';
    return s.colour <= 7 ? s.colour : null;
  }
  function canPot(s, v) {
    const on = ballOn(s);
    if (on === null) return false;
    if (on === 'red') return v === 1;
    if (on === 'colour') return v >= 2 || (v === 1 && s.reds > 0); // another red in the same shot, as in a match
    return v === on;
  }
  const points = s => { const d = drill(s.id); return d && d.kind === 'attempts' ? s.shots.filter(Boolean).length * d.value : s.balls.reduce((a, v) => a + v, 0); };
  const pots = s => { const d = drill(s.id); return d && d.kind === 'attempts' ? s.shots.filter(Boolean).length : s.balls.length; };
  // the most the break can still add
  function remaining(s) {
    const d = drill(s.id);
    if (!d || s.done || d.kind === 'attempts') return 0;
    let r = s.reds * 8 + (s.onColour ? 7 : 0);
    for (let v = s.reds > 0 || s.onColour ? 2 : s.colour; v <= 7; v++) r += v;
    return r;
  }
  // colours taken in order once the reds are gone (the clearance part of a break)
  const cleared = s => (s.reds === 0 && !s.onColour ? Math.min(6, s.colour - 2) : 0);
  const empty = s => !s.balls.length && !s.shots.length;

  function apply(state, a) {
    const d = drill(state && state.id);
    if (!d) return { error: 'No such drill' };
    if (state.done) return { error: 'The drill is over' };
    const s = clone(state);
    if (a.t === 'end') { s.done = true; s.ended = 'end'; return { state: s }; }
    if (d.kind === 'attempts') {
      if (a.t !== 'pot' && a.t !== 'miss') return { error: 'Tap Pot or Miss' };
      s.shots.push(a.t === 'pot' ? 1 : 0);
      if (s.shots.length >= d.n) { s.done = true; s.ended = 'all'; }
      return { state: s };
    }
    if (a.t === 'miss') { s.done = true; s.ended = 'miss'; return { state: s }; }
    if (a.t !== 'pot') return { error: 'Unknown step' };
    const v = a.v | 0;
    if (v < 1 || v > 7) return { error: 'No such ball' };
    const on = ballOn(s);
    if (!canPot(s, v)) {
      if (on === 'red') return { error: 'A red is on' };
      if (on === 'colour') return { error: 'No reds left' };
      return { error: 'The ' + NAMES[on] + ' is on' };
    }
    s.balls.push(v);
    if (on === 'red' || (on === 'colour' && v === 1)) { s.reds--; s.onColour = true; }
    else if (on === 'colour') { s.onColour = false; s.colour = 2; }
    else { s.colour++; if (s.colour > 7) { s.done = true; s.ended = 'clear'; } }
    return { state: s };
  }

  // The finished run, as saved. score is what a personal best compares (points, or pots for an attempts drill).
  function result(s, date) {
    const d = drill(s.id);
    const r = { id: s.id, date: date || 0, points: points(s), pots: pots(s) };
    if (d.kind === 'attempts') { r.n = s.shots.length; r.score = r.pots; }
    else { r.score = r.points; r.cleared = cleared(s); }
    return r;
  }
  const better = (a, b) => !b || a.score > b.score || (a.score === b.score && a.points > b.points);

  // Add a finished run to the saved practice data: { bests: { id: result }, sessions: [result, newest first] }.
  function record(data, r) {
    const out = fix(data);
    const prev = out.bests[r.id] || null;
    const isBest = better(r, prev);
    if (isBest) out.bests[r.id] = r;
    out.sessions.unshift(r);
    out.sessions = out.sessions.slice(0, 50);
    return { data: out, best: isBest && r.score > 0, prev };
  }

  // Saved data from any version (or nonsense) into a well-formed shape.
  function fix(data) {
    const n = (v, hi) => { v = Math.round(+v); return Number.isFinite(v) ? Math.min(hi, Math.max(0, v)) : 0; };
    const clean = r => {
      if (!r || typeof r !== 'object' || !drill(r.id)) return null;
      const d = drill(r.id), o = { id: r.id, date: n(r.date, 1e14), points: n(r.points, 999), pots: n(r.pots, 999) };
      if (d.kind === 'attempts') { o.n = n(r.n, d.n); o.pots = Math.min(o.pots, o.n); o.points = o.pots * d.value; o.score = o.pots; }
      else { o.score = o.points; o.cleared = n(r.cleared, 6); }
      return o;
    };
    const src = data && typeof data === 'object' ? data : {};
    const bests = {};
    for (const d of DRILLS) { const b = clean(src.bests && src.bests[d.id]); if (b && b.id === d.id) bests[d.id] = b; }
    const sessions = (Array.isArray(src.sessions) ? src.sessions : []).map(clean).filter(Boolean).slice(0, 50);
    return { bests, sessions };
  }

  // Words for a result.
  function scoreText(r) {
    const d = drill(r.id);
    if (d.kind === 'break') return r.points + ' break';
    if (d.kind === 'colours') return r.cleared + ' of 6 · ' + r.points + ' pts';
    return r.pots + ' of ' + r.n + (d.value ? ' · ' + r.points + ' pts' : '');
  }
  function bestText(r) { // short, for a column
    if (!r) return '–';
    const d = drill(r.id);
    if (d.kind === 'break') return String(r.points);
    if (d.kind === 'colours') return r.points + ' pts';
    return r.pots + ' of ' + r.n;
  }

  // A run that can be undone, like the match store.
  function Run(s) {
    let state = s, hist = [];
    return {
      get: () => state,
      history: () => hist.length,
      dispatch(a) { const r = apply(state, a); if (!r.error) { hist.push(state); if (hist.length > 500) hist.shift(); state = r.state; } return r; },
      undo() { if (!hist.length || state.done) return false; state = hist.pop(); return true; },
      load(x, h) { state = x; hist = Array.isArray(h) ? h : []; },
      dump: () => ({ state, hist }),
    };
  }

  root.SnookerPractice = { DRILLS, COLOURS_MAX, drill, start, apply, ballOn, canPot, points, pots, remaining, cleared, empty, result, record, fix, scoreText, bestText, Run };
})(typeof globalThis !== 'undefined' ? globalThis : this);
