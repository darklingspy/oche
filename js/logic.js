/* Oche – pure scoring logic (no DOM). Works in the browser (window.Oche) and in Node (module.exports) for tests. */
(function (root) {
  'use strict';

  // Clockwise from the top of a standard board
  const BOARD_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

  // ---------- Bob's 27 ----------
  // Targets D1..D20 then bull. 3 darts each. Hits add the double's value; no hits subtracts it.
  const BOB_TARGETS = [...Array(20)].map((_, i) => i + 1).concat([25]);
  function doubleValue(n) { return n === 25 ? 50 : 2 * n; }
  function bob27Step(score, n, hits) {
    const dv = doubleValue(n);
    return hits === 0 ? score - dv : score + hits * dv;
  }
  const BOB27_MAX = BOB_TARGETS.reduce((s, n) => bob27Step(s, n, 3), 27); // 1437

  // ---------- JDC Challenge ----------
  // Part 1: Shanghai 10-15 (3 darts each), Part 2: one dart at D1..D20 then bull, Part 3: Shanghai 15-20.
  // Face value per dart; single+double+treble of the number in one visit = Shanghai, +100.
  // Doubles: 50 per double hit, inner bull 100.
  const JDC_PLAN = []
    .concat([10, 11, 12, 13, 14, 15].map(n => ({ part: 1, type: 'shanghai', n })))
    .concat([...Array(20)].map((_, i) => ({ part: 2, type: 'double', n: i + 1 })))
    .concat([{ part: 2, type: 'double', n: 25 }])
    .concat([15, 16, 17, 18, 19, 20].map(n => ({ part: 3, type: 'shanghai', n })));

  // darts: array of 3 of 'S','D','T','M'
  function shanghaiVisit(n, darts) {
    const mult = { S: 1, D: 2, T: 3, M: 0 };
    const face = darts.reduce((s, d) => s + mult[d] * n, 0);
    const shanghai = darts.includes('S') && darts.includes('D') && darts.includes('T');
    return { points: face + (shanghai ? 100 : 0), shanghai };
  }
  function jdcDoubleDart(n, hit) { return hit ? (n === 25 ? 100 : 50) : 0; }

  const JDC_GRADES = [
    { min: 1250, name: 'Gold', label: 'Pro player', color: '#d4af37' },
    { min: 850, name: 'Black', label: 'Q-School contender', color: '#111111' },
    { min: 700, name: 'Red', label: 'Challenge Tour player', color: '#d23c3c' },
    { min: 600, name: 'Blue', label: 'County player', color: '#2f6fdb' },
    { min: 450, name: 'Green', label: 'Super League player', color: '#2e9e5b' },
    { min: 300, name: 'Yellow', label: 'Local league player', color: '#e8c330' },
    { min: 150, name: 'Purple', label: 'Novice', color: '#8a4fd6' },
    { min: 0, name: 'White', label: 'Improver', color: '#f2f2f2' }
  ];
  function jdcGrade(total) { return JDC_GRADES.find(g => total >= g.min); }
  function nextJdcGrade(total) {
    const higher = JDC_GRADES.filter(g => g.min > total);
    return higher.length ? higher[higher.length - 1] : null;
  }

  // ---------- Visit scores / x01 ----------
  const IMPOSSIBLE_VISITS = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
  function validVisit(score) {
    return Number.isInteger(score) && score >= 0 && score <= 180 && !IMPOSSIBLE_VISITS.has(score);
  }
  // Returns {remaining, bust, checkout}. A visit that exactly finishes is treated as a checkout (player confirms a double).
  function applyVisit(remaining, score) {
    if (score === remaining) return { remaining: 0, bust: false, checkout: true };
    const left = remaining - score;
    if (left < 2) return { remaining, bust: true, checkout: false };
    return { remaining: left, bust: false, checkout: false };
  }
  const BOGEY = new Set([169, 168, 166, 165, 163, 162, 159]);

  // ---------- Checkout routes ----------
  const DARTS = [];
  for (let n = 1; n <= 20; n++) {
    DARTS.push({ label: String(n), v: n, kind: 'S', n });
    DARTS.push({ label: 'D' + n, v: 2 * n, kind: 'D', n });
    DARTS.push({ label: 'T' + n, v: 3 * n, kind: 'T', n });
  }
  DARTS.push({ label: '25', v: 25, kind: 'S', n: 25 });
  DARTS.push({ label: 'Bull', v: 50, kind: 'D', n: 25 });
  const FINISHERS = DARTS.filter(d => d.kind === 'D');

  const FINISH_COST = { 20: 0, 16: 0.05, 8: 0.3, 18: 0.3, 10: 0.35, 12: 0.4, 4: 0.6, 6: 0.7, 14: 0.7, 2: 1.2, 1: 1.5, 25: 1.6 };
  function finishCost(d) { return FINISH_COST[d.n] !== undefined ? FINISH_COST[d.n] : (d.n % 2 ? 1.6 : 1.0); }
  const TREBLE_COST = { 20: 1, 19: 1.15, 18: 1.4, 17: 1.4, 16: 1.6, 15: 1.7 };
  function setupCost(d) {
    if (d.kind === 'S') return d.n === 25 ? 2.2 : (d.n === 20 ? 0.3 : d.n === 19 ? 0.35 : 0.5);
    if (d.kind === 'T') return TREBLE_COST[d.n] || 2.2;
    return d.n === 25 ? 2.5 : 2.8; // a double used as a set-up dart
  }

  const ROUTES = {};
  (function buildRoutes() {
    for (let s = 2; s <= 170; s++) {
      let best = null;
      const consider = (route, cost) => {
        if (!best || route.length < best.route.length || (route.length === best.route.length && cost < best.cost)) {
          best = { route, cost };
        }
      };
      for (const f of FINISHERS) if (f.v === s) consider([f], finishCost(f));
      if (!best) {
        for (const a of DARTS) for (const f of FINISHERS) {
          if (a.v + f.v === s) consider([a, f], setupCost(a) + finishCost(f));
        }
      }
      if (!best) {
        for (const a of DARTS) for (const b of DARTS) {
          const rest = s - a.v - b.v;
          if (rest < 2 || rest > 50) continue;
          for (const f of FINISHERS) if (f.v === rest) consider([a, b, f], setupCost(a) + setupCost(b) + finishCost(f));
        }
      }
      if (best) {
        const setup = best.route.slice(0, -1).sort((x, y) => setupCost(x) - setupCost(y));
        ROUTES[s] = setup.concat(best.route.slice(-1)).map(d => d.label);
      }
    }
  })();
  function checkoutRoute(score) { return ROUTES[score] || null; }
  function isCheckout(score) { return !!ROUTES[score]; }

  // ---------- Stats helpers ----------
  function rate(att, hit) { return att ? hit / att : null; }
  function addTarget(targets, key, att, hit) {
    const t = targets[key] || (targets[key] = [0, 0]);
    t[0] += att; t[1] += hit;
    return targets;
  }
  function mergeTargets(sessions) {
    const out = {};
    for (const s of sessions) for (const k in (s.targets || {})) addTarget(out, k, s.targets[k][0], s.targets[k][1]);
    return out;
  }

  const api = {
    BOARD_ORDER, BOB_TARGETS, doubleValue, bob27Step, BOB27_MAX,
    JDC_PLAN, shanghaiVisit, jdcDoubleDart, JDC_GRADES, jdcGrade, nextJdcGrade,
    validVisit, applyVisit, BOGEY, checkoutRoute, isCheckout,
    rate, addTarget, mergeTargets
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Oche = Object.assign(root.Oche || {}, api);
})(typeof window !== 'undefined' ? window : this);
