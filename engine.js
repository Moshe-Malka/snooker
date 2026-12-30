/* Snooker scoring engine. Plain script: defines SnookerEngine on the global object.
   All functions are pure: they take a state and return a new one. */
(function (root) {
  'use strict';
  const BALLS = [null,
    { n: 'Red', v: 1, c: '#c8102e' },
    { n: 'Yellow', v: 2, c: '#f5c400' },
    { n: 'Green', v: 3, c: '#0f8a3c' },
    { n: 'Brown', v: 4, c: '#7a4a24' },
    { n: 'Blue', v: 5, c: '#1560bd' },
    { n: 'Pink', v: 6, c: '#f08cb4' },
    { n: 'Black', v: 7, c: '#141414' }];

  const clone = s => JSON.parse(JSON.stringify(s));

  const RED_COUNTS = [3, 6, 10, 15];
  const redCount = r => RED_COUNTS.includes(r | 0) ? r | 0 : 15;
  const mkStats = () => ({ pots: 0, fouls: 0, pen: 0, safeties: 0, misses: 0, freeBalls: 0, breaks: 0, brkPts: 0, b50: 0, b100: 0 });

  function newFrame(turn, reds) {
    return { scores: [0, 0], reds: redCount(reds), turn, onColour: false, colour: 2,
      phase: 'reds', brk: 0, brkBalls: [], over: false, winner: null, fouls: 0,
      hb: [0, 0], afterFoul: false, snap: null, brkDone: false, log: [] };
  }

  function newMatch(opts) {
    opts = opts || {};
    const bestOf = Math.max(1, (opts.bestOf | 0) || 3);
    const reds = redCount(opts.reds);
    return { names: (opts.names || ['Player 1', 'Player 2']).slice(0, 2),
      bestOf, reds, frames: [0, 0], frameNo: 1, breaker: 0, highBreak: [0, 0],
      matchOver: false, matchWinner: null, frame: newFrame(0, reds), last: 'New match',
      results: [], stats: [mkStats(), mkStats()], big: [], started: opts.started || null };
  }

  // Fill in fields that matches saved by older versions don't have.
  function fix(m) {
    if (!m.reds) m.reds = 15;
    if (!m.results) m.results = [];
    if (!m.stats) m.stats = [mkStats(), mkStats()];
    const f = m.frame;
    if (!f.hb) f.hb = [0, 0];
    if (f.afterFoul === undefined) { f.afterFoul = false; f.snap = null; f.brkDone = false; }
    // a frame saved before the log existed: log it from now only if nothing has happened yet,
    // so a timeline never shows a score it can't explain
    if (f.log === undefined && !f.over && !f.scores[0] && !f.scores[1] && !f.fouls && !f.brkBalls.length) f.log = [];
    return m;
  }

  /* ---------- frame timeline ----------
     Each frame keeps a log of visits, one short array per visit, oldest first:
       [player, end, balls, penalty]
     player  0 or 1, who was at the table
     end     how the visit ended: 'm' missed or ended the turn, 's' safety, 'f' foul, 'x' foul and a miss,
             'w' the frame ended on this visit, 'c' the frame was ended or conceded with New frame,
             'a' the player fouled against was given the table back to the offender ("plays again"),
             'r' balls put back after a foul and a miss (the offender plays again)
     balls   the break as a string of ball values, '17171'; a leading '*' means the first was a free ball
     penalty for 'f' and 'x' only: the points the foul gave the opponent
     The break's points are the sum of its digits. A visit is logged when it ends; the one in progress
     is the frame's brk and brkBalls. Frames saved before the log existed have no log. */
  const LOG_MAX = 600;
  function logVisit(m, end, pen) {
    const f = m.frame;
    if (!Array.isArray(f.log) || f.over || f.log.length >= LOG_MAX) return;
    const v = [f.turn, end, (f.fbRun ? '*' : '') + f.brkBalls.join('')];
    if (pen) v.push(pen);
    f.log.push(v);
    f.fbRun = false;
  }
  const visitPoints = v => { let n = 0; for (const c of String(v[2] || '')) if (c >= '1' && c <= '7') n += +c; return n; };
  // the score after each visit: [[0, 0], [s0, s1], ...]. A running visit can be added as the last one.
  function replay(log, running) {
    const out = [[0, 0]], s = [0, 0];
    for (const v of (log || []).concat(running ? [running] : [])) {
      s[v[0] ? 1 : 0] += visitPoints(v);
      if ((v[1] === 'f' || v[1] === 'x') && v[3]) s[v[0] ? 0 : 1] += v[3] | 0;
      out.push(s.slice());
    }
    return out;
  }
  // the visit in progress, in the log's form, or null
  const running = f => !f || f.over || !f.brkBalls || !f.brkBalls.length ? null : [f.turn, '', (f.fbRun ? '*' : '') + f.brkBalls.join('')];

  /* ---------- shot by shot ----------
     The visit log already holds every shot, so scoring needs no extra taps. In a visit, each ball of the break is
     one potting shot (a leading '*' marks a free ball), and the visit's end is the shot that lost the table:
     'm' a missed pot, 's' a safety, 'f' a foul, 'x' a foul and a miss. A frame won on the last ball ('w') or ended
     with New frame ('c') adds no shot, and handing the table back after a foul ('a', 'r') is a choice, not a visit.
     Pot success counts pots against missed pots only: a safety isn't a pot attempt, and a foul could be either.
     Several reds can go down on one shot (each scores 1, then one colour is on). A red can only follow a red, or a free
     ball taken as a red, on the same shot, so a '1' straight after a '1' is that shot again: its pot gets n, the balls it
     potted, and counts as one shot. */
  const END_SHOT = { m: 'miss', s: 'safety', f: 'foul', x: 'foulMiss' };
  const choice = v => v && (v[1] === 'a' || v[1] === 'r');
  // every shot of a frame's log, oldest first: { f: frame, visit: 1-based, p, k: pot|free|miss|safety|foul|foulMiss, v, onRed, pen }
  function shotsOf(log, frameNo) {
    const out = [];
    let visit = 0;
    for (const v of (log || [])) {
      if (!Array.isArray(v) || choice(v)) continue;
      visit++;
      const p = v[0] ? 1 : 0, balls = String(v[2] || '');
      let free = balls[0] === '*', prev = 0, last = null;
      for (const c of balls) {
        if (c < '1' || c > '7') continue;
        const b = +c;
        if (b === 1 && prev === 1 && last) { last.n++; continue; } // another red on the same shot
        last = { f: frameNo || 0, visit, p, k: free ? 'free' : 'pot', v: b, n: 1, onRed: prev === 1 && b > 1 };
        out.push(last);
        free = false; prev = b;
      }
      const k = END_SHOT[v[1]];
      if (k) out.push(k === 'foul' || k === 'foulMiss' ? { f: frameNo || 0, visit, p, k, pen: v[3] | 0 } : { f: frameNo || 0, visit, p, k });
    }
    return out;
  }
  // the potting shots in a visit's balls: a run of reds on one shot is one
  const potShots = balls => String(balls || '').replace(/[^1-7]/g, '').replace(/1{2,}/g, '1').length;
  const mkShot = () => ({ frames: 0, visits: 0, scoring: 0, pts: 0, shots: 0, pots: 0, missed: 0, safeties: 0, safeRated: 0, safeWon: 0,
    fouls: 0, pen: 0, onRed: 0, blackOnRed: 0, best: 0 });
  // Counts for both players from a list of frames, each { log } (a finished frame's result, or the frame in play with its
  // running visit added). Frames without a log (saved before it existed) are left out.
  function shotStats(frames) {
    const st = [mkShot(), mkShot()];
    let n = 0, visits = 0;
    for (const fr of (frames || [])) {
      const log = fr && fr.log;
      if (!Array.isArray(log)) continue;
      n++;
      const vs = log.filter(v => Array.isArray(v) && !choice(v));
      const played = [false, false];
      vs.forEach((v, i) => {
        const p = v[0] ? 1 : 0, s = st[p], pts = visitPoints(v), end = END_SHOT[v[1]];
        const pots = potShots(v[2]);
        if (!pots && !end) return; // a frame ended with New frame before this player played
        played[p] = true; visits++;
        s.visits++; s.pts += pts; s.pots += pots; s.shots += pots + (end ? 1 : 0);
        if (pts) { s.scoring++; if (pts > s.best) s.best = pts; }
        for (const x of shotsOf([v])) if (x.onRed) { s.onRed++; if (x.v === 7) s.blackOnRed++; }
        if (end === 'miss') s.missed++;
        if (end === 'safety') {
          s.safeties++;
          const nx = vs[i + 1]; // the opponent's reply: a safety worked if it gave them nothing to score from
          if (nx && (nx[0] ? 1 : 0) !== p && (visitPoints(nx) || END_SHOT[nx[1]])) { s.safeRated++; if (!visitPoints(nx)) s.safeWon++; }
        }
        if (end === 'foul' || end === 'foulMiss') { s.fouls++; s.pen += v[3] | 0; }
      });
      played.forEach((x, p) => { if (x) st[p].frames++; });
    }
    return { players: st, frames: n, visits };
  }
  // add b's counts into a (one player's), for totals across matches
  function addShot(a, b) { for (const k in b) a[k] = k === 'best' ? Math.max(a[k] | 0, b[k] | 0) : (a[k] | 0) + (b[k] | 0); return a; }
  // rates as fractions 0..1, or null where there is nothing to rate
  const ratio = (a, b) => b ? a / b : null;
  function shotRates(s) {
    return { pot: ratio(s.pots, s.pots + s.missed), safety: ratio(s.safeWon, s.safeRated), perVisit: ratio(s.pts, s.visits),
      avgBreak: ratio(s.pts, s.scoring), scoringVisits: ratio(s.scoring, s.visits), blackOnRed: ratio(s.blackOnRed, s.onRed) };
  }
  // a match's frames with logs, the one in play last (with its running visit)
  function matchFrames(x) {
    const out = (x.results || []).filter(r => r && Array.isArray(r.log)).map(r => ({ n: r.n, log: r.log }));
    const f = x.frame;
    if (f && !f.over && Array.isArray(f.log)) { const r = running(f); out.push({ n: x.frameNo, log: r ? f.log.concat([r]) : f.log }); }
    else if (!f && x.live && Array.isArray(x.live.log)) out.push({ n: x.live.n, log: x.live.log }); // a saved, unfinished match
    return out;
  }

  /* ---------- the maximum ----------
     A 147 is one break of all 15 reds, each followed by the black, then the six colours in order, with no free ball
     in it. Only that exact run counts: a break that reaches 147 any other way (a free ball, a red taken off) is not one. */
  const MAX_BALLS = '17'.repeat(15) + '234567';
  const isMaximum = f => !!f && f.brk === 147 && !f.fbRun && Array.isArray(f.brkBalls) && f.brkBalls.join('') === MAX_BALLS;
  // every maximum in a match state or a saved match, from the frame logs, oldest first: [{ p, n }]
  function maximums(x) {
    const out = [];
    for (const r of (x && x.results) || []) {
      if (!r || !Array.isArray(r.log)) continue;
      for (const v of r.log) if (Array.isArray(v) && String(v[2]) === MAX_BALLS) out.push({ p: v[0] ? 1 : 0, n: r.n });
    }
    const f = x && x.frame;
    if (f && !f.over && isMaximum(f)) out.push({ p: f.turn ? 1 : 0, n: x.frameNo });
    return out;
  }

  // What the player at the table must hit next.
  function ballOn(f) {
    if (f.over) return null;
    if (f.phase === 'reds') return f.onColour ? 'colour' : 'red';
    return f.colour; // colours phase or re-spotted black
  }

  // Reds potted on the shot just played, while a colour is on: 2 or more when several went down together.
  function shotReds(f) {
    if (!f || f.over || f.phase !== 'reds' || !f.onColour || !Array.isArray(f.brkBalls)) return 0;
    let n = 0;
    for (let i = f.brkBalls.length - 1; i >= 0 && f.brkBalls[i] === 1; i--) n++;
    return n;
  }

  function remaining(f) {
    if (f.over) return 0;
    if (f.phase === 'reds') return f.reds * 8 + 27 + (f.onColour ? 7 : 0);
    let s = 0; for (let v = f.colour; v <= 7; v++) s += v; return s;
  }

  // Can this ball be potted legally right now?
  function canPot(f, v) {
    if (f.over) return false;
    if (f.phase === 'reds') {
      if (v === 1) return f.reds > 0;          // a red, or another red on the same shot, while any are left
      return f.onColour;                        // any colour after a red
    }
    return v === f.colour;
  }

  function addPoints(m, p, pts, v) {
    const f = m.frame;
    f.scores[p] += pts;
    f.brk += pts;
    f.brkBalls.push(v);
    m.stats[p].pots++;
    if (f.brk > m.highBreak[p]) m.highBreak[p] = f.brk;
    if (f.brk > f.hb[p]) f.hb[p] = f.brk;
  }

  // Count the running break in the stats once.
  function countBreak(m) {
    const f = m.frame;
    if (f.brkDone || !f.brk) return;
    const st = m.stats[f.turn];
    st.breaks++; st.brkPts += f.brk;
    if (f.brk >= 100) st.b100++; else if (f.brk >= 50) st.b50++;
    if (f.brk >= 50) (m.big || (m.big = [])).push({ p: f.turn, v: f.brk, n: m.frameNo }); // each 50+ break, for the match report
    f.brkDone = true;
  }
  function endBreak(m) { countBreak(m); const f = m.frame; f.brk = 0; f.brkBalls = []; f.brkDone = false; f.fbRun = false; }
  function clearFoul(f) { f.afterFoul = false; f.snap = null; }

  // Frame is decided: award it and check the match.
  function finishFrame(m, winner, end) {
    const f = m.frame, fb = !!f.fbRun;
    if (end !== null) logVisit(m, end || 'w');
    f.fbRun = fb; // the winning break stays on show, so keep whether it began with a free ball
    countBreak(m);
    f.over = true; f.winner = winner;
    const r = { n: m.frameNo, w: winner, s: f.scores.slice(), hb: f.hb.slice() };
    if (Array.isArray(f.log)) r.log = f.log.slice();
    m.results.push(r);
    if (winner !== null) {
      m.frames[winner]++;
      if (m.frames[winner] > m.bestOf / 2) { m.matchOver = true; m.matchWinner = winner; }
    }
  }

  // Black was the last ball and someone scored on it (pot or foul).
  function blackDecides(m, end) {
    const f = m.frame;
    if (f.scores[0] === f.scores[1]) { f.phase = 'black'; f.colour = 7; f.respot = true; return; }
    finishFrame(m, f.scores[0] > f.scores[1] ? 0 : 1, end);
  }

  function moveToColoursIfNoReds(f) {
    if (f.phase === 'reds' && f.reds === 0 && !f.onColour) { f.phase = 'colours'; f.colour = 2; }
  }

  const name = (m, p) => m.names[p] || ('Player ' + (p + 1));

  function apply(state, a) {
    const m = fix(clone(state));
    const f = m.frame;
    const p = f.turn, o = p ^ 1;
    switch (a.t) {
      case 'pot': {
        const v = a.v | 0;
        if (v < 1 || v > 7) return { state, error: 'Unknown ball' };
        if (m.matchOver) return { state, error: 'The match is over' };
        if (f.over) return { state, error: 'Frame over. Press New frame' };
        if (!canPot(f, v)) {
          const on = ballOn(f);
          if (v === 1) return { state, error: 'No reds left. ' + (on === 'colour' ? 'A colour is on' : BALLS[on].n + ' is on') };
          return { state, error: on === 'red' ? 'A red is on' : on === 'colour' ? 'A colour is on'
            : BALLS[on].n + ' is on' };
        }
        clearFoul(f);
        const extra = v === 1 && f.onColour; // another red on the shot just played
        addPoints(m, p, v, v);
        if (f.phase === 'reds') {
          if (v === 1) { f.reds--; f.onColour = true; }
          else { f.onColour = false; moveToColoursIfNoReds(f); }
        } else if (f.phase === 'colours') {
          if (v === 7) blackDecides(m); else f.colour++;
        } else { // re-spotted black
          finishFrame(m, p);
        }
        m.last = extra ? name(m, p) + ' potted ' + shotReds(f) + ' reds on one shot (+1). Now a colour'
          : name(m, p) + ' potted ' + BALLS[v].n.toLowerCase() + ' (+' + v + ')';
        return { state: m };
      }
      case 'miss': {
        if (m.matchOver) return { state, error: 'The match is over' };
        if (f.over) return { state, error: 'Frame over. Press New frame' };
        if (a.kind === 'safety') m.stats[p].safeties++;
        logVisit(m, a.kind === 'safety' ? 's' : 'm');
        endBreak(m); clearFoul(f);
        f.turn = o; f.onColour = false;
        moveToColoursIfNoReds(f);
        m.last = (a.kind === 'safety' ? 'Safety by ' + name(m, p) + '. ' : '') + name(m, o) + ' to play';
        return { state: m };
      }
      case 'freeBall': { // after a foul: the nominated ball counts as the ball on
        if (m.matchOver) return { state, error: 'The match is over' };
        if (f.over) return { state, error: 'Frame over. Press New frame' };
        if (!f.afterFoul) return { state, error: 'Free ball is only after a foul' };
        clearFoul(f);
        const v = f.phase === 'reds' ? 1 : f.colour;
        if (!f.brkBalls.length) f.fbRun = true;
        addPoints(m, p, v, v);
        m.stats[p].freeBalls++;
        if (f.phase === 'reds') f.onColour = true;      // then any colour, reds unchanged
        else if (f.phase === 'black') finishFrame(m, p); // re-spotted black decided
        // in the colours the same colour stays on
        m.last = name(m, p) + ' potted a free ball (+' + v + ')';
        return { state: m };
      }
      case 'replace': { // foul and a miss: balls put back, the offender plays again
        if (f.over || !f.snap) return { state, error: 'Nothing to put back' };
        const s = f.snap;
        logVisit(m, 'r');
        f.reds = s.reds; f.onColour = s.onColour; f.phase = s.phase; f.colour = s.colour;
        endBreak(m); clearFoul(f);
        f.turn = s.turn;
        m.last = 'Balls put back: ' + name(m, s.turn) + ' to play again';
        return { state: m };
      }
      case 'foul': {
        if (m.matchOver) return { state, error: 'The match is over' };
        if (f.over) return { state, error: 'Frame over. Press New frame' };
        const v = Math.min(7, Math.max(1, a.v | 0));
        const on = ballOn(f);
        const pen = Math.max(4, v, typeof on === 'number' ? on : 0);
        const snap = { turn: p, reds: f.reds, onColour: f.onColour, phase: f.phase, colour: f.colour, miss: !!a.miss };
        f.scores[o] += pen;
        f.fouls++;
        m.stats[p].fouls++; m.stats[p].pen += pen; if (a.miss) m.stats[p].misses++;
        logVisit(m, a.miss ? 'x' : 'f', pen);
        endBreak(m);
        f.turn = o;
        f.onColour = false;
        moveToColoursIfNoReds(f);
        f.afterFoul = true; f.snap = snap;
        m.last = (a.miss ? 'Foul and a miss by ' : 'Foul by ') + name(m, p) + ': ' + pen + ' to ' + name(m, o);
        if (f.phase === 'black') finishFrame(m, o, null);
        else if (f.phase === 'colours' && f.colour === 7) blackDecides(m, null);
        return { state: m };
      }
      case 'redOff': { // a red went down in a foul, or left the table: no points
        if (f.over || f.phase !== 'reds' || f.reds === 0) return { state, error: 'No reds to take off' };
        f.reds--;
        moveToColoursIfNoReds(f);
        m.last = 'Red taken off (' + f.reds + ' left)';
        return { state: m };
      }
      case 'newFrame': {
        if (m.matchOver) return { state, error: 'The match is over. Start a new match' };
        if (!f.over) { // concession: the player ahead takes the frame
          const s = f.scores;
          finishFrame(m, s[0] === s[1] ? null : (s[0] > s[1] ? 0 : 1), 'c');
          if (m.matchOver) { m.last = name(m, m.matchWinner) + ' wins the match'; return { state: m }; }
        }
        m.frameNo++;
        m.breaker ^= 1;
        m.frame = newFrame(m.breaker, m.reds);
        m.last = 'Frame ' + m.frameNo + ': ' + name(m, m.breaker) + ' to break';
        return { state: m };
      }
      case 'setup': {
        if (a.names) m.names = [String(a.names[0] || 'Player 1').slice(0, 24), String(a.names[1] || 'Player 2').slice(0, 24)];
        if (a.bestOf) m.bestOf = Math.max(1, a.bestOf | 0);
        if (a.reds) {
          m.reds = redCount(a.reds);
          const fresh = !f.over && !f.scores[0] && !f.scores[1] && !f.fouls && f.phase === 'reds' && !f.onColour && !f.brkBalls.length;
          if (fresh) m.frame = newFrame(f.turn, m.reds); // otherwise it starts with the next frame
        }
        return { state: m };
      }
      case 'turn': { // hand the table to a player without scoring (e.g. "play again" after a foul)
        const to = a.p === 1 ? 1 : 0;
        if (f.afterFoul && f.snap && to === f.snap.turn && to !== p) logVisit(m, 'a');
        else if (f.brkBalls.length) logVisit(m, 'm');
        endBreak(m); clearFoul(f); f.turn = to; f.onColour = false; moveToColoursIfNoReds(f);
        return { state: m };
      }
      case 'endMatch': { // end the match early: the frame in play goes to the player ahead on points, then the frames decide
        if (m.matchOver) return { state, error: 'The match is over' };
        if (!f.over) { const s = f.scores; finishFrame(m, s[0] === s[1] ? null : (s[0] > s[1] ? 0 : 1), 'c'); }
        if (!m.matchOver) {
          if (m.frames[0] === m.frames[1]) return { state, error: 'Frames are level, so there is no winner yet. Play on, or end this frame first' };
          m.matchOver = true; m.matchWinner = m.frames[0] > m.frames[1] ? 0 : 1;
        }
        m.last = name(m, m.matchWinner) + ' wins the match (ended early)';
        return { state: m };
      }
      default: return { state, error: 'Unknown action' };
    }
  }

  // Undo steps are saved with the match. Each one is an earlier state on the way to this one, so its
  // finished frames, and its log of the frame it was in, are copies of this state's: save them as
  // references (0 for a finished frame's log, a length for the frame in play) instead of again.
  const sameFrame = (a, b) => a && b && a.n === b.n && a.w === b.w && a.s[0] === b.s[0] && a.s[1] === b.s[1];
  const logOf = (state, n) => {
    if (state.frameNo === n) return state.frame && state.frame.log;
    const r = (state.results || []).find(x => x && x.n === n);
    return r && r.log;
  };
  function packHist(state, hist) {
    const R = state.results || [];
    return hist.map(h => {
      if (!h || !h.frame) return h;
      const o = Object.assign({}, h);
      if (Array.isArray(h.results)) o.results = h.results.map((r, i) =>
        Array.isArray(r.log) && sameFrame(r, R[i]) && Array.isArray(R[i].log) && r.log.length === R[i].log.length ? Object.assign({}, r, { log: 0 }) : r);
      const hl = h.frame.log, L = logOf(state, h.frameNo);
      if (Array.isArray(hl) && Array.isArray(L) && hl.length <= L.length &&
          JSON.stringify(hl) === JSON.stringify(L.slice(0, hl.length))) o.frame = Object.assign({}, h.frame, { log: hl.length });
      return o;
    });
  }
  function unpackHist(state, hist) {
    const R = state.results || [];
    return (hist || []).map(h => {
      if (!h || !h.frame) return h;
      const o = Object.assign({}, h);
      if (Array.isArray(h.results)) o.results = h.results.map((r, i) => r && r.log === 0 ? Object.assign({}, r, { log: R[i] && Array.isArray(R[i].log) ? R[i].log.slice() : undefined }) : r);
      const L = logOf(state, h.frameNo);
      if (typeof h.frame.log === 'number') o.frame = Object.assign({}, h.frame, { log: Array.isArray(L) ? L.slice(0, h.frame.log) : undefined });
      return o;
    });
  }

  // A store with undo across any number of steps.
  function Store(initial) {
    let state = initial || newMatch();
    let hist = [];
    return {
      get: () => state,
      history: () => hist.length,
      dispatch(a) {
        const r = apply(state, a);
        if (!r.error) { hist.push(state); if (hist.length > 2000) hist.shift(); state = r.state; }
        return r;
      },
      undo() { if (!hist.length) return false; state = hist.pop(); return true; },
      reset(s) { state = s || newMatch({ names: state.names, bestOf: state.bestOf, reds: state.reds }); hist = []; },
      load(s, h) { state = fix(s); hist = unpackHist(state, h).map(fix); },
      dump: () => ({ state, hist }),
    };
  }

  root.SnookerEngine = { BALLS, RED_COUNTS, newMatch, newFrame, apply, ballOn, remaining, canPot, shotReds, fix, Store,
    visitPoints, replay, running, packHist, unpackHist, shotsOf, shotStats, addShot, shotRates, mkShot, matchFrames, isMaximum, maximums, MAX_BALLS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
