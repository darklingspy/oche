/* Oche – darts trainer. Plain JS, no build step, data stays on this device (localStorage). */
(function () {
  'use strict';
  const L = window.Oche, V = window.OcheVoice, Rec = window.OcheRec;
  const $app = document.getElementById('app');

  // ---------------- Storage ----------------
  const KEY = 'oche.v1';
  function emptyDb() { return { sessions: [], flash: {}, settings: { speak: false, voice: 'announcer' } }; }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && Array.isArray(d.sessions)) return Object.assign(emptyDb(), d, { settings: Object.assign(emptyDb().settings, d.settings) });
    } catch (_) {}
    return emptyDb();
  }
  let db = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (_) { toast('Could not save on this device'); } }

  // ---------------- Helpers ----------------
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = r => r === null || r === undefined ? '–' : Math.round(r * 100) + '%';
  const dbl = n => n === 25 ? 'Bull' : 'D' + n;
  const dblKey = n => n === 25 ? 'DB' : 'D' + n;
  const fmtDate = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const daysAgo = iso => (Date.now() - new Date(iso).getTime()) / 86400000;
  function gradePill(g) {
    const light = ['White', 'Yellow', 'Gold'].includes(g.name);
    return `<span class="grade" style="--g:${g.color};color:${light ? '#111' : '#fff'}">${g.name}</span>`;
  }
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 1800);
  }
  const Ann = window.OcheAnnouncer;
  function voiceMode() { return db.settings.voice || (db.settings.speak ? 'phone' : 'announcer'); }
  function say(text, clips) { Ann.speak(clips || null, text, voiceMode()); }
  const pid = name => String(name).toLowerCase();
  // After a visit: "Sixty!" then, if the next thrower is on a finish, "Claire, you require 32"
  function x01Call(s, first, firstText) {
    const nx = s.players[s.cur];
    const on = s.doubleOut ? L.isCheckout(nx.rem) : nx.rem <= 180;
    const clips = first.slice(), text = [firstText];
    if (on) { clips.push('req_' + pid(nx.name), 's' + nx.rem); text.push(`${nx.name}, you require ${nx.rem}`); }
    say(text.join('. '), clips);
  }

  // ---------------- Games ----------------
  const NEIGHBOURS = { 20: [1, 5], 19: [7, 3], 18: [4, 1], 17: [3, 2] };

  const GAMES = {
    jdc: {
      name: 'JDC Challenge', icon: '🏅', higher: true, unit: 'pts',
      blurb: 'Shanghai 10–15, one dart at each double + bull, Shanghai 15–20. Graded White → Gold.',
      voiceHelp: 'Shanghai: “single, double, treble” or “miss”. Doubles: “hit” or “miss”.',
      start: () => ({ i: 0, darts: [], total: 0, parts: [0, 0, 0], shanghais: 0, dHits: 0, log: [] }),
      done: s => s.i >= L.JDC_PLAN.length,
      act(s, a, v) {
        const step = L.JDC_PLAN[s.i];
        if (a === 'dart' && step.type === 'shanghai') {
          s.darts.push(v);
          if (s.darts.length === 3) {
            const r = L.shanghaiVisit(step.n, s.darts);
            s.total += r.points; s.parts[step.part - 1] += r.points; if (r.shanghai) s.shanghais++;
            s.log.push({ t: String(step.n), d: s.darts.join(''), p: r.points, sh: r.shanghai });
            say(r.shanghai ? 'Shanghai! ' + r.points : String(r.points));
            s.darts = []; s.i++;
          }
        } else if (a === 'dbl' && step.type === 'double') {
          const hit = v === 'hit', p = L.jdcDoubleDart(step.n, hit);
          s.total += p; s.parts[1] += p; if (hit) s.dHits++;
          s.log.push({ t: dbl(step.n), d: hit ? '✓' : '✗', p, n: step.n, hit });
          s.i++;
        }
        return s;
      },
      voice(s, text) {
        const step = L.JDC_PLAN[s.i];
        if (!step) return [];
        if (step.type === 'shanghai') return V.parseMults(text).slice(0, 3 - s.darts.length).map(m => ['dart', m]);
        const hm = V.parseHitMiss(text);
        if (hm.length) return [['dbl', hm[0] ? 'hit' : 'miss']];
        const d = V.parseDarts(text)[0];
        if (d) return [['dbl', d.m === 'D' && d.n === step.n ? 'hit' : 'miss']];
        return [];
      },
      view(s) {
        const step = L.JDC_PLAN[s.i];
        const g = L.jdcGrade(s.total), nx = L.nextJdcGrade(s.total);
        const partName = ['Shanghai 10–15', 'Doubles 1–20 + Bull', 'Shanghai 15–20'][step.part - 1];
        let pad;
        if (step.type === 'shanghai') {
          const mv = { S: step.n, D: step.n * 2, T: step.n * 3, M: 0 };
          pad = `<div class="slots">${[0, 1, 2].map(k => `<span class="slot ${s.darts[k] ? 'filled' : ''}">${s.darts[k] ? (s.darts[k] === 'M' ? 'Miss' : s.darts[k] + step.n) : ''}</span>`).join('')}</div>
            <div class="pad pad4">
              ${['S', 'D', 'T'].map(m => `<button class="key" data-act="g" data-a="dart" data-v="${m}">${{ S: 'Single', D: 'Double', T: 'Treble' }[m]}<small>${mv[m]}</small></button>`).join('')}
              <button class="key miss" data-act="g" data-a="dart" data-v="M">Miss<small>0</small></button>
            </div><p class="hint">Single + double + treble in one visit = Shanghai (+100)</p>`;
        } else {
          pad = `<div class="pad pad2">
              <button class="key hit" data-act="g" data-a="dbl" data-v="hit">Hit<small>+${step.n === 25 ? 100 : 50}</small></button>
              <button class="key miss" data-act="g" data-a="dbl" data-v="miss">Miss<small>0</small></button>
            </div><p class="hint">One dart${step.n === 25 ? ' — inner bull only' : ''}</p>`;
        }
        return `<div class="progress"><div style="width:${(s.i / L.JDC_PLAN.length) * 100}%"></div></div>
          <p class="eyebrow">Part ${step.part} · ${partName}</p>
          <div class="target">${step.type === 'shanghai' ? step.n : dbl(step.n)}</div>
          <div class="scoreline"><span class="big">${s.total}</span>${gradePill(g)}</div>
          <p class="sub">${nx ? `${nx.min - s.total} to ${nx.name}` : 'Top grade!'}</p>
          ${pad}
          ${logList(s.log.slice(-4).reverse().map(l => [l.t, l.d, (l.sh ? '🔥 ' : '') + '+' + l.p]))}`;
      },
      result(s) {
        const g = L.jdcGrade(s.total);
        const targets = {};
        s.log.filter(l => l.n).forEach(l => L.addTarget(targets, dblKey(l.n), 1, l.hit ? 1 : 0));
        return {
          score: s.total, targets,
          headline: `${s.total} · ${g.name}`,
          lines: [`Grade: ${gradePill(g)} ${g.label}`,
            `Shanghai 10–15: ${s.parts[0]} · Doubles: ${s.parts[1]} · Shanghai 15–20: ${s.parts[2]}`,
            `Doubles hit: ${s.dHits}/21 · Shanghais: ${s.shanghais}`]
        };
      }
    },

    bob27: {
      name: "Bob's 27", icon: '🎯', higher: true, unit: 'pts',
      blurb: 'Start on 27. Three darts at each double, D1 → Bull. Hits add, a blank visit subtracts.',
      voiceHelp: 'Say how many hit: “none”, “one”, “two”, “three” — or call the darts: “double one, miss, double one”.',
      start: o => ({ i: 0, score: 27, log: [], bust: false, playOn: !!(o && o.playOn) }),
      done: s => s.i >= L.BOB_TARGETS.length || s.bust,
      act(s, a, v) {
        if (a !== 'hits') return s;
        const n = L.BOB_TARGETS[s.i], h = +v;
        s.score = L.bob27Step(s.score, n, h);
        s.log.push({ n, h, score: s.score });
        s.i++;
        if (s.score < 0 && !s.playOn) s.bust = true;
        say(String(s.score));
        return s;
      },
      voice(s, text) {
        const n = L.BOB_TARGETS[s.i];
        const darts = V.parseDarts(text);
        if (darts.length >= 2 || (darts.length === 1 && darts[0].m === 'D')) {
          const h = darts.slice(0, 3).filter(d => d.m === 'D' && d.n === n).length;
          return [['hits', h]];
        }
        if (V.has(text, /\b(none|nothing|blank|miss|zero|no)\b/)) return [['hits', 0]];
        const num = V.firstNumber(text);
        if (num !== null && num >= 0 && num <= 3) return [['hits', num]];
        return [];
      },
      view(s) {
        const n = L.BOB_TARGETS[s.i], dv = L.doubleValue(n);
        return `<div class="progress"><div style="width:${(s.i / 21) * 100}%"></div></div>
          <p class="eyebrow">Target ${s.i + 1} of 21</p>
          <div class="target">${dbl(n)}</div>
          <div class="scoreline"><span class="big">${s.score}</span></div>
          <p class="sub">Each hit +${dv} · blank visit −${dv}</p>
          <p class="eyebrow">Darts that hit ${dbl(n)}</p>
          <div class="pad pad4">${[0, 1, 2, 3].map(h => `<button class="key ${h ? 'hit' : 'miss'}" data-act="g" data-a="hits" data-v="${h}">${h}<small>${h ? '+' + h * dv : '−' + dv}</small></button>`).join('')}</div>
          ${s.playOn ? '<p class="hint">Play-on mode: keep going below zero</p>' : ''}
          ${logList(s.log.slice(-4).reverse().map(l => [dbl(l.n), l.h + '/3', l.score]))}`;
      },
      result(s) {
        const targets = {};
        s.log.forEach(l => L.addTarget(targets, dblKey(l.n), 3, l.h));
        const hits = s.log.reduce((a, l) => a + l.h, 0), darts = s.log.length * 3;
        const last = s.log[s.log.length - 1];
        return {
          score: s.score, targets,
          headline: s.bust ? `Bust on ${dbl(last.n)}` : String(s.score),
          lines: [s.bust ? `Dropped below zero at ${dbl(last.n)} (${s.score}).` : `Finished on <b>${s.score}</b> (max ${L.BOB27_MAX}).`,
            `Doubles: ${hits}/${darts} (${pct(L.rate(darts, hits))})`]
        };
      }
    },

    atc: {
      name: 'Around the Clock', icon: '🕐', higher: false, unit: 'darts',
      blurb: '1 → 20 (+ bull) in order. Hit to move on. Singles, doubles or trebles.',
      variants: [['S', 'Singles'], ['D', 'Doubles'], ['T', 'Trebles']],
      key: o => 'atc-' + o.mode,
      voiceHelp: 'Say “hit” or “miss” for each dart (you can say several: “miss, miss, hit”).',
      list: m => m === 'T' ? [...Array(20)].map((_, i) => i + 1) : [...Array(20)].map((_, i) => i + 1).concat([25]),
      start: o => ({ mode: o.mode, i: 0, darts: 0, hits: 0, per: {}, visit: 0 }),
      done(s) { return s.i >= this.list(s.mode).length; },
      label(s, n) { if (n === 25) return s.mode === 'D' ? 'Bull' : 'Bull (25 or 50)'; return (s.mode === 'S' ? '' : s.mode) + n; },
      keyFor(s, n) { return n === 25 ? (s.mode === 'D' ? 'DB' : 'SB') : s.mode + n; },
      act(s, a) {
        const n = this.list(s.mode)[s.i];
        const k = this.keyFor(s, n);
        const t = s.per[k] || (s.per[k] = [0, 0]);
        s.darts++; t[0]++; s.visit = (s.visit + 1) % 3;
        if (a === 'hit') { s.hits++; t[1]++; s.i++; }
        return s;
      },
      voice(s, text) { return V.parseHitMiss(text).map(h => [h ? 'hit' : 'miss']); },
      view(s) {
        const list = this.list(s.mode), n = list[s.i];
        return `<div class="progress"><div style="width:${(s.i / list.length) * 100}%"></div></div>
          <p class="eyebrow">${{ S: 'Singles', D: 'Doubles', T: 'Trebles' }[s.mode]} · ${s.i + 1} of ${list.length}</p>
          <div class="target">${this.label(s, n)}</div>
          <div class="scoreline"><span class="big">${s.darts}</span><span class="unit">darts</span></div>
          <p class="sub">Hit rate ${pct(L.rate(s.darts, s.hits))} · dart ${s.visit + 1} of visit</p>
          <div class="pad pad2">
            <button class="key hit" data-act="g" data-a="hit">Hit</button>
            <button class="key miss" data-act="g" data-a="miss">Miss</button>
          </div>`;
      },
      result(s) {
        const targets = s.mode === 'S' ? {} : s.per;
        return {
          score: s.darts, targets,
          headline: `${s.darts} darts`,
          lines: [`Hit rate ${pct(L.rate(s.darts, s.hits))} (${s.hits}/${s.darts})`]
        };
      }
    },

    scoring: {
      name: 'Power Scoring', icon: '💯', higher: true, unit: 'avg',
      blurb: '30 darts at the treble. Honest 3-dart average and treble hit rate.',
      variants: [[20, 'T20'], [19, 'T19']],
      key: o => 'scoring-' + o.t,
      voiceHelp: 'Call each dart: “treble twenty”, “twenty”, “five”, “one”, “miss” — or a full visit: “T20 T20 5”.',
      start: o => ({ t: o.t, n: 30, darts: [] }),
      done: s => s.darts.length >= s.n,
      act(s, a, v) {
        if (a !== 'dart') return s;
        const [m, n] = v.split(':');
        s.darts.push({ m, n: +n });
        if (s.darts.length % 3 === 0) say(String(s.darts.slice(-3).reduce((a, d) => a + V.dartValue(d), 0)));
        return s;
      },
      voice(s, text) { return V.parseDarts(text).slice(0, s.n - s.darts.length).map(d => ['dart', d.m + ':' + d.n]); },
      view(s) {
        const t = s.t, [a, b] = NEIGHBOURS[t];
        const keys = [['T', t], ['S', t], ['D', t], ['S', a], ['S', b], ['T', a], ['T', b], ['M', 0]];
        const total = s.darts.reduce((x, d) => x + V.dartValue(d), 0);
        const inVisit = s.darts.length % 3, visitStart = s.darts.length - inVisit;
        const cur = s.darts.slice(visitStart);
        const visits = [];
        for (let i = 0; i + 3 <= s.darts.length; i += 3) visits.push(s.darts.slice(i, i + 3));
        const avg = s.darts.length ? (total / s.darts.length * 3).toFixed(1) : '–';
        return `<div class="progress"><div style="width:${(s.darts.length / s.n) * 100}%"></div></div>
          <p class="eyebrow">Dart ${Math.min(s.darts.length + 1, s.n)} of ${s.n}</p>
          <div class="slots">${[0, 1, 2].map(k => `<span class="slot ${cur[k] ? 'filled' : ''}">${cur[k] ? V.dartLabel(cur[k]) : ''}</span>`).join('')}</div>
          <div class="scoreline"><span class="big">${avg}</span><span class="unit">3-dart avg</span></div>
          <p class="sub">Total ${total} · trebles ${s.darts.filter(d => d.m === 'T' && d.n === t).length}</p>
          <div class="pad pad4">${keys.map(([m, n]) => `<button class="key ${m === 'T' && n === t ? 'hit' : m === 'M' ? 'miss' : ''}" data-act="g" data-a="dart" data-v="${m}:${n}">${V.dartLabel({ m, n })}<small>${V.dartValue({ m, n })}</small></button>`).join('')}</div>
          ${logList(visits.slice(-3).reverse().map((vv, i) => ['Visit ' + (visits.length - i), vv.map(V.dartLabel).join(' '), vv.reduce((x, d) => x + V.dartValue(d), 0)]))}`;
      },
      result(s) {
        const total = s.darts.reduce((x, d) => x + V.dartValue(d), 0);
        const tr = s.darts.filter(d => d.m === 'T' && d.n === s.t).length;
        const avg = Math.round(total / s.darts.length * 3 * 10) / 10;
        const tons = [];
        for (let i = 0; i + 3 <= s.darts.length; i += 3) tons.push(s.darts.slice(i, i + 3).reduce((x, d) => x + V.dartValue(d), 0));
        return {
          score: avg, targets: { ['T' + s.t]: [s.darts.length, tr] },
          headline: `${avg} average`,
          lines: [`Total ${total} from ${s.darts.length} darts`, `T${s.t} hit rate: ${pct(L.rate(s.darts.length, tr))} (${tr}/${s.darts.length})`,
            `Best visit: ${Math.max(...tons)} · 100+: ${tons.filter(x => x >= 100).length}`]
        };
      }
    },

    c121: {
      name: '121 Checkout', icon: '✅', higher: true, unit: '%',
      blurb: 'Nine darts to check out 121. Check out and the target goes up one. Ten attempts.',
      voiceHelp: 'Say the visit score: “sixty”, “one hundred and forty”. Finished? Say “game shot” or “checked out”.',
      start: () => ({ target: 121, rem: 121, visit: 0, attempt: 1, N: 10, results: [], entry: '', msg: '' }),
      done: s => s.attempt > s.N,
      noUndo: ['key', 'del'],
      act(s, a, v) {
        if (a === 'key') { if (s.entry.length < 3) s.entry += v; s.msg = ''; return s; }
        if (a === 'del') { s.entry = s.entry.slice(0, -1); return s; }
        if (a === 'out') { s.entry = String(s.rem); a = 'ok'; }
        if (a === 'ok') {
          const sc = s.entry === '' ? 0 : parseInt(s.entry, 10);
          if (!L.validVisit(sc)) { s.msg = `${sc} isn’t possible with three darts`; s.entry = ''; return s; }
          s.entry = '';
          const r = L.applyVisit(s.rem, sc);
          s.visit++;
          if (r.checkout) {
            s.results.push({ target: s.target, ok: true, darts: s.visit * 3 });
            s.msg = `✅ ${s.target} out in ${s.visit} visit${s.visit > 1 ? 's' : ''}`;
            say('Game shot');
            s.target++; s.attempt++; s.rem = s.target; s.visit = 0;
            return s;
          }
          if (r.bust) { s.msg = 'Bust'; say('Bust'); }
          else { s.rem = r.remaining; s.msg = ''; say(s.rem + ' left'); }
          if (s.visit >= 3) {
            s.results.push({ target: s.target, ok: false });
            s.msg = `✗ ${s.target} not out — go again`;
            s.attempt++; s.rem = s.target; s.visit = 0;
          }
        }
        return s;
      },
      voice(s, text) {
        if (V.has(text, /\b(game shot|checked out|check out|checkout|finished|done it)\b/)) return [['out']];
        if (V.has(text, /\b(bust|busted|no score)\b/)) return [['ok']];
        const n = V.firstNumber(text);
        if (n !== null && n <= 180) return String(n).split('').map(d => ['key', d]).concat([['ok']]);
        return [];
      },
      view(s) {
        const route = L.checkoutRoute(s.rem);
        return `<p class="eyebrow">Attempt ${Math.min(s.attempt, s.N)} of ${s.N} · target ${s.target}</p>
          <div class="target">${s.rem}</div>
          <p class="route">${route ? route.join(' · ') : 'No checkout — set up'}</p>
          <div class="slots">${[0, 1, 2].map(k => `<span class="slot ${k < s.visit ? 'filled' : ''}">${k < s.visit ? '✓' : 'V' + (k + 1)}</span>`).join('')}</div>
          <div class="entry">${s.entry || '<span class="ph">visit score</span>'}</div>
          <p class="sub msg">${esc(s.msg) || '&nbsp;'}</p>
          <div class="pad keypad">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button class="key" data-act="g" data-a="key" data-v="${d}">${d}</button>`).join('')}
            <button class="key" data-act="g" data-a="del">⌫</button>
            <button class="key" data-act="g" data-a="key" data-v="0">0</button>
            <button class="key hit" data-act="g" data-a="ok">Enter</button>
          </div>
          <button class="wide hit" data-act="g" data-a="out">Checked out ✓</button>
          ${logList(s.results.slice(-3).reverse().map(r => [String(r.target), r.ok ? '✓' : '✗', r.ok ? r.darts + ' darts' : '']))}`;
      },
      result(s) {
        const ok = s.results.filter(r => r.ok);
        const p = Math.round(ok.length / s.results.length * 100);
        return {
          score: p, targets: {},
          extra: { best: ok.length ? Math.max(...ok.map(r => r.target)) : null, checkouts: ok.length, attempts: s.results.length },
          headline: `${ok.length}/${s.results.length} checkouts`,
          lines: [`Checkout rate ${p}%`, ok.length ? `Highest finish: ${Math.max(...ok.map(r => r.target))}` : 'No finishes this time — try again!',
            ok.length ? `Average darts per finish: ${(ok.reduce((a, r) => a + r.darts, 0) / ok.length).toFixed(1)}` : '']
        };
      }
    },

    x01: {
      name: 'Family Match', icon: '🏠', noSave: true,
      voiceHelp: 'Say the visit score: “sixty”, “ton forty”. Finished? “Game shot”.',
      noUndo: ['key', 'del'],
      start(o) {
        return {
          start: o.start, bestOf: o.legs, legsToWin: Math.ceil(o.legs / 2), doubleOut: o.doubleOut !== false,
          players: o.players.map(name => ({ name, rem: o.start, legs: 0, last: null })),
          cur: 0, legStarter: 0, leg: 1, entry: '', msg: '', banner: '', winner: null
        };
      },
      done: s => s.winner !== null,
      act(s, a, v) {
        if (a === 'key') { if (s.entry.length < 3) s.entry += v; s.msg = ''; return s; }
        if (a === 'del') { s.entry = s.entry.slice(0, -1); return s; }
        const p = s.players[s.cur];
        if (a === 'out') { s.entry = String(p.rem); a = 'ok'; }
        if (a !== 'ok') return s;
        const sc = s.entry === '' ? 0 : parseInt(s.entry, 10);
        s.entry = '';
        if (!L.validVisit(sc)) { s.msg = `${sc} isn’t possible with three darts`; return s; }
        s.banner = ''; s.msg = '';
        const left = p.rem - sc;
        if (left === 0) {
          p.legs++; p.last = sc;
          if (p.legs >= s.legsToWin) { s.winner = s.cur; say(`Game shot and the match. ${p.name} wins!`, ['gameshot_match', 'wins_' + pid(p.name)]); return s; }
          s.banner = `🎯 ${p.name} wins leg ${s.leg}!`;
          s.leg++;
          s.legStarter = (s.legStarter + 1) % s.players.length;
          s.cur = s.legStarter;
          s.players.forEach(q => { q.rem = s.start; q.last = null; });
          say(`Game shot and the leg. ${s.players[s.cur].name} to throw first`, ['gameshot_leg', 'first_' + pid(s.players[s.cur].name)]);
          return s;
        }
        const bust = left < 0 || (s.doubleOut && left === 1);
        if (bust) { p.last = 'Bust'; s.msg = `${p.name}: bust — score stays ${p.rem}`; }
        else { p.rem = left; p.last = sc; }
        s.cur = (s.cur + 1) % s.players.length;
        x01Call(s, [bust ? 'bust' : 's' + sc], bust ? 'Bust' : sc === 0 ? 'No score' : String(sc));
        return s;
      },
      voice(s, text) { return GAMES.c121.voice(s, text); },
      view(s) {
        const p = s.players[s.cur];
        const route = s.doubleOut ? L.checkoutRoute(p.rem) : null;
        return `<p class="eyebrow">${s.start} · Leg ${s.leg} · best of ${s.bestOf}${s.doubleOut ? '' : ' · any finish'}</p>
          ${s.banner ? `<p class="banner">${esc(s.banner)}</p>` : ''}
          <div class="players n${s.players.length}">${s.players.map((q, i) => `<div class="pl ${i === s.cur ? 'on' : ''}">
              <span class="pn">${esc(q.name)}</span><b>${q.rem}</b>
              ${s.bestOf > 1 ? `<span class="legs">${'●'.repeat(q.legs)}${'○'.repeat(s.legsToWin - q.legs)}</span>` : ''}
              <small>${q.last === null ? '&nbsp;' : q.last === 'Bust' ? 'Bust' : 'last ' + q.last}</small></div>`).join('')}</div>
          <p class="throwing">${esc(p.name)} to throw${route ? ` · <span class="route-inline">${route.join(' · ')}</span>` : ''}</p>
          <div class="entry">${s.entry || '<span class="ph">enter score</span>'}</div>
          <p class="sub msg">${esc(s.msg) || '&nbsp;'}</p>
          <div class="pad keypad compact">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button class="key" data-act="g" data-a="key" data-v="${d}">${d}</button>`).join('')}
            <button class="key" data-act="g" data-a="del">⌫</button>
            <button class="key" data-act="g" data-a="key" data-v="0">0</button>
            <button class="key hit" data-act="g" data-a="ok">Enter</button>
          </div>
          <button class="wide hit" data-act="g" data-a="out">Checked out ✓</button>`;
      },
      result(s) {
        const w = s.players[s.winner];
        return {
          score: 0, targets: {},
          headline: `🏆 ${w.name} wins!`,
          lines: [`${s.start}, best of ${s.bestOf}`].concat(
            s.bestOf > 1 ? s.players.slice().sort((a, b) => b.legs - a.legs).map(q => `${esc(q.name)}: <b>${q.legs}</b> leg${q.legs === 1 ? '' : 's'}`) : [])
        };
      }
    },

    cricket: {
      name: 'Cricket', icon: '🏏', noSave: true,
      voiceHelp: 'Call each dart: “treble twenty”, “bull”, “miss”. Asked where it counts? Say “number” or “trebles”. “Next” ends the turn.',
      noUndo: ['mult'],
      start(o) {
        const cats = ['20', '19', '18', '17', '16', '15'].concat(o.dt ? ['D', 'T'] : [], ['B']);
        const zero = () => Object.fromEntries(cats.map(c => [c, 0]));
        return { cats, dt: !!o.dt, teams: o.teams, marks: [zero(), zero()], pts: [0, 0], cur: 0, idx: [0, 0],
          darts: [], mult: 'S', winner: null, last: ['', ''], round: 1, flash: '' };
      },
      done: s => s.winner !== null,
      catName: c => ({ D: 'Doubles', T: 'Trebles', B: 'Bull' }[c] || c),
      // Where a dart can count. A double/treble on 15–20 counts on its number first; once that
      // number is closed for everyone it moves to the Doubles/Trebles bed instead.
      choices(s, m, n) {
        const v = n * (m === 'T' ? 3 : m === 'D' ? 2 : 1), out = [];
        if (n >= 15 && n <= 20) out.push({ cat: String(n), marks: m === 'T' ? 3 : m === 'D' ? 2 : 1, unit: n });
        if (n === 25) out.push({ cat: 'B', marks: m === 'D' ? 2 : 1, unit: 25 });
        if (s.dt && n <= 20 && m === 'D') out.push({ cat: 'D', marks: 1, unit: v });
        if (s.dt && n <= 20 && m === 'T') out.push({ cat: 'T', marks: 1, unit: v });
        return out;
      },
      shut: (s, c) => s.marks[0][c] >= 3 && s.marks[1][c] >= 3,
      allIn: (s, t) => s.cats.every(c => s.marks[t][c] >= 3),
      // What a dart would do if counted on this target (no changes made)
      preview(s, t, opt) {
        const own = s.marks[t][opt.cat], o = 1 - t;
        const used = Math.min(opt.marks, Math.max(0, 3 - own));
        const pts = (opt.marks - used) > 0 && s.marks[o][opt.cat] < 3 ? (opt.marks - used) * opt.unit : 0;
        return { used, pts, opens: own < 3 && own + used >= 3 };
      },
      act(s, a, v) {
        if (s.winner !== null) return s;
        if (a === 'mult') { s.mult = s.mult === v ? 'S' : v; return s; }
        if (a === 'end') {
          if (s.pending) return s;
          while (s.darts.length < 3) s.darts.push({ label: '–', note: '', pts: 0, did: false });
          return this.endVisit(s);
        }
        if (a === 'pick') {
          // The thrower has called where an either-way dart counts
          if (!s.pending) return s;
          const opt = s.pending.opts.find(c => c.cat === v);
          if (!opt) return s;
          const label = s.pending.label;
          s.pending = null;
          return this.score(s, label, opt);
        }
        if (a !== 'dart' || s.pending) return s;
        const [m, nn] = String(v).split(':'), n = +nn;
        const label = m === 'M' ? 'Miss' : V.dartLabel({ m, n });
        s.flash = '';
        const live = m === 'M' ? [] : this.choices(s, m, n).filter(c => !this.shut(s, c.cat));
        s.mult = 'S';
        if (live.length > 1) { s.pending = { label, opts: live }; return s; } // e.g. T20: 20s or Trebles?
        return this.score(s, label, live[0] || null, m !== 'M');
      },
      score(s, label, opt, wasHit) {
        const t = s.cur, o = 1 - t;
        const d = { label, note: '', pts: 0, did: false };
        if (opt) {
          const own = s.marks[t][opt.cat], pv = this.preview(s, t, opt);
          s.marks[t][opt.cat] = Math.min(3, own + opt.marks);
          d.pts = pv.pts; s.pts[t] += pv.pts;
          const name = this.catName(opt.cat);
          d.did = true;
          d.note = d.pts ? `+${d.pts}` : name;
          if (pv.opens) {
            s.flash = s.marks[o][opt.cat] >= 3 ? `${name} closed` : `${name} open!`;
            if (d.pts) d.note = `open +${d.pts}`;
          }
        } else if (wasHit) d.note = 'no score';
        s.darts.push(d);
        // Close the board with at least as many points as the other team to win
        for (const x of [t, o]) {
          if (this.allIn(s, x) && s.pts[x] >= s.pts[1 - x]) {
            s.winner = x;
            say('Game shot and the match!', ['gameshot_match']);
            return s;
          }
        }
        if (s.darts.length >= 3) return this.endVisit(s);
        return s;
      },
      endVisit(s) {
        const t = s.cur, who = s.teams[t][s.idx[t]];
        const vp = s.darts.reduce((x, d) => x + d.pts, 0);
        s.last[t] = `${who}: ${s.darts.map(d => d.label).join(' ')}${vp ? ` · +${vp}` : ''}`;
        if (vp) say(String(vp)); else if (!s.darts.some(d => d.did)) say('No score');
        s.idx[t] = (s.idx[t] + 1) % s.teams[t].length;
        s.cur = 1 - t;
        if (s.cur === 0) s.round++;
        s.darts = []; s.mult = 'S';
        return s;
      },
      voice(s, text) {
        if (s.pending) {
          const has = c => s.pending.opts.some(o => o.cat === c);
          if (V.has(text, /\btrebles?\b/) && has('T')) return [['pick', 'T']];
          if (V.has(text, /\bdoubles?\b/) && has('D')) return [['pick', 'D']];
          const num = s.pending.opts.find(o => /^\d+$/.test(o.cat));
          if (num && (V.has(text, /\b(number|numbers)\b/) || V.firstNumber(text) === +num.cat)) return [['pick', num.cat]];
          return [];
        }
        if (V.has(text, /\b(next|end turn|that's it|done)\b/)) return [['end']];
        return V.parseDarts(text).slice(0, 3 - s.darts.length).map(d => ['dart', d.m + ':' + d.n]);
      },
      view(s) {
        const tn = t => esc(s.teams[t].join(' & '));
        const thrower = s.teams[s.cur][s.idx[s.cur]];
        const sym = k => ['', '╱', '✕', 'Ⓧ'][k];
        const rows = s.cats.map(c => {
          const a = s.marks[0][c], b = s.marks[1][c];
          const st = a >= 3 && b >= 3 ? 'shut' : a >= 3 ? 'open0' : b >= 3 ? 'open1' : '';
          return `<div class="crow ${st}"><span class="mk">${sym(a)}</span><b>${this.catName(c)}${st === 'shut' ? ' <small>closed</small>' : ''}</b><span class="mk">${sym(b)}</span></div>`;
        }).join('');
        const team = t => `<div class="cteam t${t} ${s.cur === t ? 'on' : ''}"><span class="pn">${tn(t)}</span><b>${s.pts[t]}</b><small>${esc(s.last[t]) || '&nbsp;'}</small></div>`;
        const m = s.mult;
        const num = n => `<button class="key ${n >= 15 ? 'tgt' : 'oth'}" data-act="g" data-a="dart" data-v="${m}:${n}">${m === 'S' ? '' : m}${n}</button>`;
        return `<p class="eyebrow">Round ${s.round}${s.dt ? ' · with doubles &amp; trebles' : ''}</p>
          <div class="cteams">${team(0)}${team(1)}</div>
          <div class="cboard">${rows}</div>
          <p class="throwing">${esc(thrower)} to throw · dart ${Math.min(s.darts.length + 1, 3)}${s.flash ? ` · <span class="route-inline">${esc(s.flash)}</span>` : ''}</p>
          <div class="slots cslots">${[0, 1, 2].map(k => { const d = s.darts[k]; return `<span class="slot ${d ? 'filled' : ''}">${d ? `${d.label}${d.note ? ` <small>${esc(d.note)}</small>` : ''}` : ''}</span>`; }).join('')}</div>
          ${s.pending ? `<div class="pickbox"><p class="eyebrow">${esc(s.pending.label)} — ${esc(thrower)}, where does it count?</p>
            <div class="pad pad2">${s.pending.opts.map(c => { const pv = this.preview(s, s.cur, c);
              const what = (pv.used ? `${pv.used} mark${pv.used > 1 ? 's' : ''}` : '') + (pv.used && pv.pts ? ' + ' : '') + (pv.pts ? `${pv.pts} pts` : '') + (pv.opens ? ' · opens' : '');
              return `<button class="key pick" data-act="g" data-a="pick" data-v="${c.cat}">${/^\d+$/.test(c.cat) ? `${c.marks} × ${c.cat}` : `1 × ${this.catName(c.cat).replace(/s$/, '')}`}<small>${what || 'no effect'}</small></button>`; }).join('')}</div>
            <p class="hint">Wrong dart? Tap Undo.</p></div>` : `          <div class="seg mults">${[['S', 'Single'], ['D', 'Double'], ['T', 'Treble']].map(([k, l]) => `<button class="${m === k ? 'on' : ''}" data-act="g" data-a="mult" data-v="${k}">${l}</button>`).join('')}</div>
          <div class="pad cpad6">${[20, 19, 18, 17, 16, 15].map(num).join('')}</div>
          ${s.dt && m !== 'S' ? `<div class="pad cpad7">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(num).join('')}</div>` : ''}
          <div class="pad cpad4">
            <button class="key" data-act="g" data-a="dart" data-v="S:25">25</button>
            <button class="key" data-act="g" data-a="dart" data-v="D:25">Bull</button>
            <button class="key miss" data-act="g" data-a="dart" data-v="M:0">Miss</button>
            <button class="key" data-act="g" data-a="end">Next ›</button>
          </div>`}`;
      },
      result(s) {
        const w = s.winner, tn = t => esc(s.teams[t].join(' & '));
        return {
          score: 0, targets: {},
          headline: `🏆 ${s.teams[w].join(' & ')} win${s.teams[w].length === 1 ? 's' : ''}!`,
          lines: [`${tn(0)}: <b>${s.pts[0]}</b> points`, `${tn(1)}: <b>${s.pts[1]}</b> points`, `${s.round} round${s.round === 1 ? '' : 's'}`]
        };
      }
    },

    flash: {
      name: 'Checkout Maths', icon: '🧠', higher: true, unit: '%', offBoard: true,
      blurb: 'No board needed. See a score, call your route, reveal the answer. Missed ones come back sooner.',
      voiceHelp: 'Say your route, then “show” — or say “knew it” / “missed”.',
      start() {
        const pool = [];
        for (let s = 2; s <= 170; s++) if (L.isCheckout(s)) pool.push(s);
        const box = s => (db.flash[s] || 0);
        const cards = [];
        while (cards.length < 15) {
          const tot = pool.reduce((a, s) => a + (6 - box(s)) ** 2, 0);
          let r = Math.random() * tot;
          for (const s of pool) { r -= (6 - box(s)) ** 2; if (r <= 0) { if (!cards.includes(s)) cards.push(s); break; } }
        }
        return { cards, i: 0, shown: false, res: [] };
      },
      done: s => s.i >= s.cards.length,
      act(s, a) {
        if (a === 'show') s.shown = true;
        if (a === 'knew' || a === 'missed') { s.res.push({ s: s.cards[s.i], ok: a === 'knew' }); s.i++; s.shown = false; }
        return s;
      },
      voice(s, text) {
        if (V.has(text, /\b(knew|correct|right|got it)\b/)) return [['knew']];
        if (V.has(text, /\b(missed|wrong|no idea)\b/)) return [['missed']];
        if (V.has(text, /\b(show|reveal|answer)\b/)) return [['show']];
        return [];
      },
      view(s) {
        const sc = s.cards[s.i];
        return `<div class="progress"><div style="width:${(s.i / s.cards.length) * 100}%"></div></div>
          <p class="eyebrow">Card ${s.i + 1} of ${s.cards.length}</p>
          <p class="sub">You need</p>
          <div class="target huge">${sc}</div>
          ${s.shown ? `<p class="route big-route">${L.checkoutRoute(sc).join(' · ')}</p>
            <div class="pad pad2"><button class="key hit" data-act="g" data-a="knew">Knew it</button><button class="key miss" data-act="g" data-a="missed">Missed</button></div>`
            : `<p class="hint">Say or think your route, then reveal.</p><button class="wide" data-act="g" data-a="show">Show route</button>`}`;
      },
      result(s) {
        const ok = s.res.filter(r => r.ok).length;
        return {
          score: Math.round(ok / s.res.length * 100), targets: {},
          headline: `${ok}/${s.res.length} known`,
          lines: [s.res.filter(r => !r.ok).length ? 'To revise: ' + s.res.filter(r => !r.ok).map(r => `${r.s} (${L.checkoutRoute(r.s).join(' ')})`).join(', ') : 'Clean sheet!']
        };
      },
      onSave(s) { s.res.forEach(r => { const b = db.flash[r.s] || 0; db.flash[r.s] = r.ok ? Math.min(5, b + 1) : 0; }); }
    }
  };
  const ORDER = ['jdc', 'bob27', 'atc', 'scoring', 'c121', 'flash'];

  function keyName(key) {
    const [g, v] = key.split('-');
    const def = GAMES[g];
    if (!def) return key;
    if (def.variants && v) { const vv = def.variants.find(x => String(x[0]) === v); return def.name + ' · ' + (vv ? vv[1] : v); }
    return def.name;
  }
  function keyOf(id, opts) { return GAMES[id].key ? GAMES[id].key(opts) : id; }
  function fmtScore(key, score) {
    const def = GAMES[key.split('-')[0]];
    return def.unit === '%' ? score + '%' : def.unit === 'darts' ? score + ' darts' : String(score);
  }
  function logList(rows) {
    if (!rows.length) return '';
    return `<ul class="log">${rows.map(r => `<li><span>${r[0]}</span><span>${r[1]}</span><b>${r[2]}</b></li>`).join('')}</ul>`;
  }

  // ---------------- Play engine ----------------
  let ui = { screen: 'home', tab: 'home' };
  let play = null, lastResult = null, heard = '';

  function startGame(id, opts) {
    opts = opts || {};
    const def = GAMES[id];
    play = { id, opts, state: def.start(opts), hist: [] };
    ui.screen = 'play';
    render();
  }
  function gameAct(a, v) {
    if (!play) return;
    const def = GAMES[play.id];
    if (!(def.noUndo || []).includes(a)) play.hist.push(JSON.stringify(play.state));
    if (play.hist.length > 200) play.hist.shift();
    play.state = def.act.call(def, JSON.parse(JSON.stringify(play.state)), a, v, play.opts);
    if (def.done.call(def, play.state)) return finish();
    render();
  }
  function undo() {
    if (!play || !play.hist.length) return toast('Nothing to undo');
    play.state = JSON.parse(play.hist.pop());
    render(); toast('Undone');
  }
  function finish() {
    const def = GAMES[play.id];
    const res = def.result.call(def, play.state, play.opts);
    if (def.noSave) { lastResult = { noSave: true, res, id: play.id }; ui.screen = 'result'; render(); return; }
    const key = keyOf(play.id, play.opts);
    const prev = db.sessions.filter(s => s.key === key);
    const prevBest = prev.length ? (def.higher ? Math.max(...prev.map(s => s.score)) : Math.min(...prev.map(s => s.score))) : null;
    const pb = prevBest === null ? false : (def.higher ? res.score > prevBest : res.score < prevBest);
    const session = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      game: play.id, key, date: new Date().toISOString(),
      score: res.score, headline: res.headline, targets: res.targets || {}, extra: res.extra || null
    };
    db.sessions.push(session);
    if (def.onSave) def.onSave(play.state);
    save();
    lastResult = { session, res, pb, prevBest, first: prevBest === null };
    if (pb) say('Personal best!');
    ui.screen = 'result';
    render();
  }

  // ---------------- Voice glue ----------------
  Rec.onState = st => {
    if (st === 'blocked') toast('Microphone permission was blocked');
    const b = document.querySelector('[data-act="mic"]');
    if (b) b.classList.toggle('on', Rec.on);
  };
  Rec.onText = text => {
    heard = text;
    const el = document.getElementById('heard');
    if (el) el.textContent = '“' + text + '”';
    if (!play || ui.screen !== 'play') return;
    if (V.has(text, /\b(undo|go back|scratch that)\b/)) return undo();
    const def = GAMES[play.id];
    const cmds = def.voice ? def.voice.call(def, play.state, text) : [];
    if (!cmds.length) return toast('Didn’t catch a score');
    for (const [a, v] of cmds) {
      if (!play || ui.screen !== 'play') break;
      gameAct(a, v);
    }
  };

  // ---------------- Coach ----------------
  const BENCH = { doubles: 0.30, trebles: 0.20, avg: 60, checkout: 0.40 }; // rough "solid league player" marks
  function metrics() {
    const all = db.sessions, recent = all.filter(s => daysAgo(s.date) <= 30);
    const T = L.mergeTargets(recent.length >= 3 ? recent : all);
    let dA = 0, dH = 0, tA = 0, tH = 0;
    for (const k in T) { if (/^D/.test(k)) { dA += T[k][0]; dH += T[k][1]; } if (/^T/.test(k)) { tA += T[k][0]; tH += T[k][1]; } }
    const sc = all.filter(s => s.game === 'scoring').slice(-5);
    const co = all.filter(s => s.game === 'c121').slice(-3);
    const jdc = all.filter(s => s.game === 'jdc');
    return {
      T, doubles: dA >= 20 ? dH / dA : null, dA, trebles: tA >= 30 ? tH / tA : null, tA,
      avg: sc.length ? sc.reduce((a, s) => a + s.score, 0) / sc.length : null,
      checkout: co.length ? co.reduce((a, s) => a + s.score, 0) / co.length / 100 : null,
      lastJdc: jdc[jdc.length - 1] || null, bestJdc: jdc.length ? Math.max(...jdc.map(s => s.score)) : null
    };
  }
  function weakDoubles(T, n) {
    return Object.keys(T).filter(k => /^D(\d+|B)$/.test(k) && T[k][0] >= 6)
      .map(k => ({ k, r: T[k][1] / T[k][0], a: T[k][0] }))
      .sort((a, b) => a.r - b.r).slice(0, n);
  }
  function coach() {
    const m = metrics();
    const plan = [];
    if (!db.sessions.length) {
      return { title: 'Start with a baseline', why: 'You can’t improve what you don’t measure. Play these once so the coach can find your weak spots.',
        plan: [['jdc', {}, 'Your overall grade'], ['bob27', {}, 'Doubles under pressure'], ['scoring', { t: 20 }, 'Your true scoring average']] };
    }
    const ratios = [
      ['doubles', m.doubles, m.doubles / BENCH.doubles, `Doubles at ${pct(m.doubles)} (aim ${pct(BENCH.doubles)})`],
      ['trebles', m.trebles, m.trebles / BENCH.trebles, `Trebles at ${pct(m.trebles)} (aim ${pct(BENCH.trebles)})`],
      ['avg', m.avg, m.avg / BENCH.avg, `3-dart average ${m.avg && m.avg.toFixed(1)} (aim ${BENCH.avg})`],
      ['checkout', m.checkout, m.checkout / BENCH.checkout, `121 checkout rate ${pct(m.checkout)} (aim ${pct(BENCH.checkout)})`]
    ];
    const missing = ratios.filter(r => r[1] === null);
    const known = ratios.filter(r => r[1] !== null).sort((a, b) => a[2] - b[2]);
    const lastJdcDays = m.lastJdc ? daysAgo(m.lastJdc.date) : Infinity;
    plan.push(['atc', { mode: 'S' }, 'Warm-up: find your rhythm']);
    let focus = known[0];
    if (missing.length && (!focus || focus[2] >= 1)) {
      const g = { doubles: ['bob27', {}], trebles: ['atc', { mode: 'T' }], avg: ['scoring', { t: 20 }], checkout: ['c121', {}] }[missing[0][0]];
      plan.push([g[0], g[1], 'Fill a gap in your data']);
    }
    let why = 'Not enough data yet — keep logging sessions.';
    if (focus) {
      why = focus[2] < 1 ? `Biggest gap: ${focus[3]}.` : `You’re above all four league marks. Next lift: ${focus[3]}.`;
      const f = {
        doubles: [['bob27', {}, 'Main drill: doubles'], ['atc', { mode: 'D' }, 'Doubles round the board']],
        trebles: [['atc', { mode: 'T' }, 'Main drill: trebles'], ['scoring', { t: 20 }, 'Score with the trebles']],
        avg: [['scoring', { t: 20 }, 'Main drill: scoring'], ['scoring', { t: 19 }, 'Switch to T19']],
        checkout: [['c121', {}, 'Main drill: finishing'], ['flash', {}, 'Learn the routes']]
      }[focus[0]];
      f.forEach(x => plan.push(x));
    }
    if (lastJdcDays > 7) plan.push(['jdc', {}, m.lastJdc ? 'Weekly check: re-measure your grade' : 'Get your first JDC grade']);
    const wd = weakDoubles(m.T, 3);
    return { title: 'Today’s session', why, plan: plan.slice(0, 4), weak: wd };
  }

  // ---------------- Board heatmap ----------------
  function heatColor(r, max) {
    if (r === null) return '#2a302b';
    const x = Math.max(0, Math.min(1, r / max));
    return `hsl(${Math.round(x * 125)}, 70%, ${38 + x * 8}%)`;
  }
  function arc(cx, cy, r1, r2, a1, a2) {
    const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)].map(v => v.toFixed(2)).join(' ');
    return `M${p(r2, a1)} A${r2} ${r2} 0 0 1 ${p(r2, a2)} L${p(r1, a2)} A${r1} ${r1} 0 0 0 ${p(r1, a1)} Z`;
  }
  function boardSvg(T) {
    const c = 170, rad = d => (d - 90) * Math.PI / 180;
    let out = `<svg viewBox="0 0 340 340" class="board" role="img" aria-label="Dartboard heatmap of hit rates">`;
    out += `<circle cx="${c}" cy="${c}" r="168" fill="#111"/>`;
    L.BOARD_ORDER.forEach((n, i) => {
      const a1 = rad(i * 18 - 9), a2 = rad(i * 18 + 9);
      const base = i % 2 ? '#e8dcc0' : '#1b1b1b';
      const d = T['D' + n], t = T['T' + n];
      const dr = d && d[0] ? d[1] / d[0] : null, tr = t && t[0] ? t[1] / t[0] : null;
      out += `<path d="${arc(c, c, 16, 132, a1, a2)}" fill="${base}" opacity=".18"/>`;
      out += `<path d="${arc(c, c, 82, 91, a1, a2)}" fill="${heatColor(tr, 0.4)}" stroke="#0b0d0b" stroke-width="1"><title>T${n}: ${t ? `${t[1]}/${t[0]} (${pct(tr)})` : 'no data'}</title></path>`;
      out += `<path d="${arc(c, c, 132, 143, a1, a2)}" fill="${heatColor(dr, 0.5)}" stroke="#0b0d0b" stroke-width="1"><title>D${n}: ${d ? `${d[1]}/${d[0]} (${pct(dr)})` : 'no data'}</title></path>`;
      const la = rad(i * 18);
      out += `<text x="${(c + 156 * Math.cos(la)).toFixed(1)}" y="${(c + 156 * Math.sin(la) + 4).toFixed(1)}" text-anchor="middle" class="num">${n}</text>`;
    });
    const b = T.DB, br = b && b[0] ? b[1] / b[0] : null;
    out += `<circle cx="${c}" cy="${c}" r="16" fill="#1d4d2a"/><circle cx="${c}" cy="${c}" r="8" fill="${heatColor(br, 0.3)}"><title>Bull: ${b ? `${b[1]}/${b[0]} (${pct(br)})` : 'no data'}</title></circle>`;
    return out + '</svg>';
  }

  // ---------------- Charts ----------------
  function spark(vals, higher) {
    const w = 300, h = 70, p = 6;
    const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
    const pts = vals.map((v, i) => [p + (vals.length === 1 ? (w - 2 * p) / 2 : i * (w - 2 * p) / (vals.length - 1)), h - p - (v - min) / span * (h - 2 * p)]);
    const best = higher ? max : min;
    return `<svg viewBox="0 0 ${w} ${h}" class="spark" preserveAspectRatio="none">
      <polyline points="${pts.map(q => q.map(x => x.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      ${pts.map((q, i) => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${vals[i] === best ? 4 : 2.5}" fill="${vals[i] === best ? 'var(--gold)' : 'var(--accent)'}"/>`).join('')}
    </svg>`;
  }

  // ---------------- Screens ----------------
  function gameCard(id) {
    const g = GAMES[id];
    const btns = g.variants
      ? `<div class="variants">${g.variants.map(([v, l]) => `<button class="chip" data-act="start" data-v="${id}" data-o='${JSON.stringify(id === 'atc' ? { mode: v } : { t: v })}'>${l}</button>`).join('')}</div>`
      : `<button class="chip" data-act="start" data-v="${id}">Start</button>`;
    return `<div class="card game"><div class="gh"><span class="icon">${g.icon}</span><div><h3>${g.name}</h3><p>${g.blurb}</p></div></div>${btns}</div>`;
  }

  const FAMILY = ['Mike', 'Claire', 'Sophia', 'Iris', 'Kev', 'Jamie'];
  const MAX_PLAYERS = 6;
  function cricketSetupView() {
    const c = ui.cricket;
    const teamOf = n => c.teams[0].includes(n) ? 0 : c.teams[1].includes(n) ? 1 : -1;
    const ready = c.teams[0].length && c.teams[1].length;
    return `<header class="bar"><button class="ghost" data-act="nav" data-v="home">‹ Back</button><span class="title">Cricket</span><span class="ghost" style="visibility:hidden">‹ Back</span></header>
      <main class="setup">
        <p class="eyebrow">Teams <span class="muted">Tap in throwing order</span></p>
        ${FAMILY.map(n => {
          const t = teamOf(n);
          return `<div class="tpick"><span class="tname">${n}</span><div class="seg small">${[[-1, 'Out'], [0, 'Team 1'], [1, 'Team 2']].map(([k, l]) =>
            `<button class="${t === k ? 'on' : ''} ${k >= 0 ? 'tm' + k : 'tmx'}" data-act="cteam" data-v="${n}" data-k="${k}">${l}${t === k && k >= 0 ? ` <small>#${c.teams[k].indexOf(n) + 1}</small>` : ''}</button>`).join('')}</div></div>`;
        }).join('')}
        <div class="vs"><span class="t0">${esc(c.teams[0].join(' & ') || 'Team 1')}</span> v <span class="t1">${esc(c.teams[1].join(' & ') || 'Team 2')}</span></div>
        <label class="toggle"><input type="checkbox" data-act="cdt" ${c.dt ? 'checked' : ''}> Include Doubles and Trebles as targets</label>
        <button class="wide big-btn" data-act="cstart" ${ready ? '' : 'disabled'}>${ready ? 'Game on! 🏏' : 'Put someone in each team'}</button>
        <div class="card rules"><p class="eyebrow">How it works</p>
          <p>Targets: 20 down to 15${c.dt ? ', Doubles (any double), Trebles (any treble)' : ''} and Bull. A single is one mark, a double two, a treble three; outer bull one, bull two.</p>
          <p>Three marks <b>opens</b> a target for your team, and every extra mark scores. When the other team gets three too, it’s <b>closed</b> for everyone.</p>
          <p>First team to get three on everything, with at least as many points, wins.</p>
          ${c.dt ? '<p class="sub">A double or treble on 15–20 can count either way: the thrower calls it, e.g. a treble 20 is three 20s or one Treble. If only one of them still counts, it goes there automatically.</p>' : ''}
        </div>
      </main>`;
  }

  function matchSetupView() {
    const m = ui.match;
    const seg = (k, vals, lab) => `<div class="seg">${vals.map(v => `<button class="${m[k] === v ? 'on' : ''}" data-act="mset" data-k="${k}" data-v="${v}">${lab ? lab(v) : v}</button>`).join('')}</div>`;
    return `<header class="bar"><button class="ghost" data-act="nav" data-v="home">‹ Back</button><span class="title">Family Match</span><span class="ghost" style="visibility:hidden">‹ Back</span></header>
      <main class="setup">
        <p class="eyebrow">Who’s playing? <span class="muted">Tap in throwing order</span></p>
        <div class="who">${FAMILY.map(n => { const i = m.players.indexOf(n); return `<button class="who-btn ${i >= 0 ? 'on' : ''}" data-act="mp" data-v="${n}">${i >= 0 ? `<span class="ord">${i + 1}</span>` : ''}${n}</button>`; }).join('')}</div>
        <p class="eyebrow">Game</p>${seg('start', [201, 301, 501])}
        <p class="eyebrow">Legs</p>${seg('legs', [1, 3, 5], v => v === 1 ? '1 leg' : 'Best of ' + v)}
        <label class="toggle"><input type="checkbox" data-act="mdo" ${m.doubleOut ? 'checked' : ''}> Finish on a double</label>
        <button class="wide big-btn" data-act="mstart" ${m.players.length ? '' : 'disabled'}>${m.players.length ? 'Game on! 🎯' : 'Pick at least one player'}</button>
        <p class="hint">Just for fun: family games aren’t saved to your stats.</p>
      </main>`;
  }

  function homeView() {
    const c = coach();
    const recent = db.sessions.slice(-4).reverse();
    return `<header class="top"><h1>Oche</h1><p>Practise with purpose.</p></header>
      <section class="card family"><div class="gh"><span class="icon">🏠</span><div><h3>Family games</h3><p>201, 301 or 501 for up to six players, or Cricket in two teams. Just for fun: nothing is recorded.</p></div></div>
        <div class="variants"><button class="chip" data-act="msetup">201 / 301 / 501</button><button class="chip" data-act="csetup">🏏 Cricket</button></div></section>
      <section class="card coach">
        <p class="eyebrow">Coach</p><h2>${c.title}</h2><p>${c.why}</p>
        <ol class="plan">${c.plan.map(([id, o, why]) => `<li><button data-act="start" data-v="${id}" data-o='${JSON.stringify(o)}'><span>${GAMES[id].icon} ${keyName(keyOf(id, o))}</span><small>${why}</small></button></li>`).join('')}</ol>
        ${c.weak && c.weak.length ? `<p class="weak">Weakest doubles: ${c.weak.map(w => `<b>${w.k.replace('DB', 'Bull')}</b> ${pct(w.r)}`).join(' · ')}</p>` : ''}
      </section>
      <h2 class="sec">Drills</h2>
      ${ORDER.map(gameCard).join('')}
      ${recent.length ? `<h2 class="sec">Recent</h2><ul class="recent">${recent.map(s => `<li><span>${keyName(s.key)}</span><span>${fmtDate(s.date)}</span><b>${esc(s.headline || fmtScore(s.key, s.score))}</b></li>`).join('')}</ul>` : ''}`;
  }

  function playView() {
    const def = GAMES[play.id];
    const title = keyName(keyOf(play.id, play.opts));
    return `<header class="bar">
        <button class="ghost" data-act="quit">${ui.quitArmed ? 'Tap again to quit' : '✕ Quit'}</button>
        <span class="title">${title}</span>
        <button class="ghost" data-act="undo" ${play.hist.length ? '' : 'disabled'}>↶ Undo</button>
      </header>
      <main class="play">${def.view.call(def, play.state, play.opts)}</main>
      <footer class="voice">
        ${Rec.supported ? `<button class="mic ${Rec.on ? 'on' : ''}" data-act="mic" aria-label="Voice scoring">🎙</button>
          <div><span id="heard" class="heard">${Rec.on ? (heard ? '“' + esc(heard) + '”' : 'Listening…') : 'Tap the mic for hands-free scoring'}</span><small>${def.voiceHelp || ''} “Undo” works too.</small></div>`
        : '<small>Voice scoring needs Chrome on Android or desktop.</small>'}
      </footer>`;
  }

  function resultView() {
    if (lastResult.noSave) {
      const r = lastResult.res;
      return `<main class="result"><p class="eyebrow">${GAMES[lastResult.id].name}</p>
        <div class="target">${esc(r.headline)}</div>
        <div class="card">${r.lines.map(l => `<p>${l}</p>`).join('')}</div>
        <div class="row"><button class="wide" data-act="rematch">Rematch</button><button class="wide ghost" data-act="nav" data-v="home">Done</button></div>
        <p class="hint">${lastResult.id === 'cricket' ? 'Rematch lets the other team throw first.' : 'Rematch moves the throwing order round by one.'}</p></main>`;
    }
    const { session, res, pb, prevBest, first } = lastResult;
    const def = GAMES[session.game];
    const hist = db.sessions.filter(s => s.key === session.key).map(s => s.score);
    return `<main class="result">
        <p class="eyebrow">${keyName(session.key)}</p>
        <div class="target">${esc(res.headline)}</div>
        ${pb ? `<p class="pb">🏆 Personal best! (was ${fmtScore(session.key, prevBest)})</p>` : first ? '<p class="pb">First one logged — that’s your baseline.</p>' : `<p class="sub">Best: ${fmtScore(session.key, def.higher ? Math.max(...hist) : Math.min(...hist))}</p>`}
        <div class="card">${res.lines.filter(Boolean).map(l => `<p>${l}</p>`).join('')}</div>
        ${hist.length > 1 ? `<div class="card"><p class="eyebrow">Last ${Math.min(hist.length, 20)} sessions</p>${spark(hist.slice(-20), def.higher)}</div>` : ''}
        <div class="row"><button class="wide" data-act="again">Play again</button><button class="wide ghost" data-act="nav" data-v="home">Done</button></div>
      </main>`;
  }

  function statsView() {
    if (!db.sessions.length) return `<header class="top"><h1>Stats</h1></header><div class="card"><p>No sessions yet. Play a drill and your stats will appear here.</p></div>`;
    const m = metrics(), T = L.mergeTargets(db.sessions);
    const g = m.bestJdc !== null ? L.jdcGrade(m.bestJdc) : null;
    const dbls = Object.keys(T).filter(k => /^D(\d+|B)$/.test(k) && T[k][0] >= 6).map(k => ({ k, r: T[k][1] / T[k][0], a: T[k][0] })).sort((a, b) => b.r - a.r);
    const keys = [...new Set(db.sessions.map(s => s.key))];
    return `<header class="top"><h1>Stats</h1><p>${db.sessions.length} sessions logged</p></header>
      <div class="tiles">
        <div class="tile"><small>3-dart avg</small><b>${m.avg ? m.avg.toFixed(1) : '–'}</b></div>
        <div class="tile"><small>Doubles</small><b>${pct(m.doubles)}</b></div>
        <div class="tile"><small>Trebles</small><b>${pct(m.trebles)}</b></div>
        <div class="tile"><small>121 checkout</small><b>${pct(m.checkout)}</b></div>
        <div class="tile span2"><small>JDC best</small><b>${m.bestJdc !== null ? m.bestJdc : '–'}</b>${g ? gradePill(g) : ''}</div>
      </div>
      <section class="card"><p class="eyebrow">Where your darts land</p>${boardSvg(T)}
        <p class="legend"><span class="sw" style="background:hsl(0,70%,38%)"></span>low <span class="sw" style="background:hsl(62,70%,42%)"></span>mid <span class="sw" style="background:hsl(125,70%,46%)"></span>high <span class="sw" style="background:#2a302b"></span>no data · outer ring = doubles, inner ring = trebles</p>
        ${dbls.length >= 2 ? `<div class="two"><div><p class="eyebrow">Best doubles</p>${dbls.slice(0, 3).map(d => `<p>${d.k.replace('DB', 'Bull')} <b>${pct(d.r)}</b> <small>(${d.a})</small></p>`).join('')}</div>
          <div><p class="eyebrow">Work on</p>${dbls.slice(-3).reverse().map(d => `<p>${d.k.replace('DB', 'Bull')} <b>${pct(d.r)}</b> <small>(${d.a})</small></p>`).join('')}</div></div>` : '<p class="sub">Play Bob’s 27 or JDC to fill in your doubles.</p>'}
      </section>
      <h2 class="sec">Trends</h2>
      ${keys.map(k => {
        const ss = db.sessions.filter(s => s.key === k), vals = ss.map(s => s.score), def = GAMES[k.split('-')[0]];
        const best = def.higher ? Math.max(...vals) : Math.min(...vals);
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        return `<section class="card trend"><div class="th"><h3>${keyName(k)}</h3><small>${ss.length}×</small></div>
          ${vals.length > 1 ? spark(vals.slice(-20), def.higher) : ''}
          <p class="trow"><span>Last <b>${fmtScore(k, vals[vals.length - 1])}</b></span><span>Avg <b>${fmtScore(k, Math.round(avg * 10) / 10)}</b></span><span>Best <b>${fmtScore(k, best)}</b></span></p></section>`;
      }).join('')}
      <h2 class="sec">History</h2>
      <ul class="recent">${db.sessions.slice(-30).reverse().map(s => `<li><span>${keyName(s.key)}</span><span>${fmtDate(s.date)}</span><b>${esc(s.headline || fmtScore(s.key, s.score))}</b><button class="x" data-act="del" data-v="${s.id}" aria-label="Delete">✕</button></li>`).join('')}</ul>`;
  }

  function chartView() {
    const q = ui.q || '';
    const rows = [];
    for (let s = 170; s >= 2; s--) {
      if (q && !String(s).startsWith(q)) continue;
      const r = L.checkoutRoute(s);
      rows.push(`<li><b>${s}</b><span>${r ? r.join(' · ') : '<i>no checkout</i>'}</span></li>`);
    }
    return `<header class="top"><h1>Checkouts</h1><p>Suggested routes, 170 down to 2.</p></header>
      ${gameCard('flash')}
      <input id="q" class="search" inputmode="numeric" placeholder="Find a score…" value="${esc(q)}">
      <ul class="chart">${rows.join('')}</ul>`;
  }

  function dataView() {
    const n = db.sessions.length;
    return `<header class="top"><h1>Settings</h1></header>
      <section class="card"><h3>Voice</h3>
        <p class="eyebrow" style="margin-top:12px">Call the scores</p>
        <div class="seg">${[['announcer', '🎤 Announcer'], ['phone', '📱 Phone voice'], ['off', 'Off']].map(([k, l]) => `<button class="${voiceMode() === k ? 'on' : ''}" data-act="vmode" data-v="${k}">${l}</button>`).join('')}</div>
        <p class="sub">${Ann.ready ? `Announcer voice installed (${esc(Ann.voice || 'Kokoro')}, ${Ann.have.size} clips).` : 'Announcer clips aren’t installed yet, so the phone’s voice is used instead.'}</p>
        <button class="wide ghost" data-act="vtest">▶ Test: “One hundred and eighty!”</button>
        <p class="sub">${Rec.supported ? 'Voice scoring works in this browser. The first time, allow microphone access.' : 'This browser has no speech recognition. Use Chrome (Android or desktop) for hands-free scoring.'}</p>
      </section>
      <section class="card"><h3>Your data</h3>
        <p>${n} session${n === 1 ? '' : 's'} stored on this device only. Nothing is uploaded.</p>
        <p class="sub">Back up now and then. Clearing browser data deletes your history.</p>
        <div class="row"><button class="wide" data-act="export">Export backup</button><button class="wide ghost" data-act="import">Import backup</button></div>
        <input type="file" id="file" accept="application/json,.json" hidden>
        <button class="wide danger" data-act="reset">${ui.resetArmed ? 'Tap again to delete everything' : 'Delete all data'}</button>
      </section>
      <section class="card"><h3>About</h3><p class="sub">Oche — a free darts practice app. JDC Challenge grades follow the published JDC guide (White → Gold); coach targets are rough marks for a solid league player.</p></section>`;
  }

  function nav() {
    const t = [['home', '🎯', 'Train'], ['stats', '📈', 'Stats'], ['chart', '🧮', 'Checkouts'], ['data', '⚙️', 'Settings']];
    return `<nav class="tabs">${t.map(([k, i, l]) => `<button class="${ui.screen === k ? 'on' : ''}" data-act="nav" data-v="${k}"><span>${i}</span>${l}</button>`).join('')}</nav>`;
  }

  function render() {
    let html;
    switch (ui.screen) {
      case 'play': html = playView(); break;
      case 'matchSetup': html = matchSetupView(); break;
      case 'cricketSetup': html = cricketSetupView(); break;
      case 'result': html = resultView() + nav(); break;
      case 'stats': html = statsView() + nav(); break;
      case 'chart': html = chartView() + nav(); break;
      case 'data': html = dataView() + nav(); break;
      default: html = homeView() + nav();
    }
    $app.innerHTML = html;
    $app.dataset.screen = ui.screen;
  }

  // ---------------- Events ----------------
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const act = el.dataset.act, v = el.dataset.v;
    if (act !== 'quit') ui.quitArmed = false;
    if (act !== 'reset') ui.resetArmed = false;
    switch (act) {
      case 'nav': ui.screen = v; play = null; window.scrollTo(0, 0); render(); break;
      case 'start': startGame(v, el.dataset.o ? JSON.parse(el.dataset.o) : {}); window.scrollTo(0, 0); break;
      case 'g': gameAct(el.dataset.a, v); break;
      case 'undo': undo(); break;
      case 'quit':
        if (ui.quitArmed) { ui.quitArmed = false; play = null; ui.screen = 'home'; render(); }
        else { ui.quitArmed = true; render(); setTimeout(() => { if (ui.quitArmed) { ui.quitArmed = false; if (ui.screen === 'play') render(); } }, 2500); }
        break;
      case 'again': startGame(play.id, play.opts); break;
      case 'mic': Rec.on ? Rec.stop() : Rec.start(); render(); break;
      case 'del': db.sessions = db.sessions.filter(s => s.id !== v); save(); render(); toast('Session deleted'); break;
      case 'vmode': db.settings.voice = v; save(); render(); break;
      case 'vtest': say('One hundred and eighty!', ['s180']); break;
      case 'msetup':
        ui.match = JSON.parse(JSON.stringify(db.settings.match || { players: ['Mike'], start: 501, legs: 3, doubleOut: true }));
        ui.match.players = ui.match.players.map(n => n === 'Soph' ? 'Sophia' : n);
        ui.screen = 'matchSetup'; window.scrollTo(0, 0); render(); break;
      case 'mp': {
        const ps = ui.match.players, i = ps.indexOf(v);
        if (i >= 0) ps.splice(i, 1); else if (ps.length < MAX_PLAYERS) ps.push(v);
        render(); break;
      }
      case 'mset': ui.match[el.dataset.k] = +v; render(); break;
      case 'mdo': ui.match.doubleOut = el.checked; break;
      case 'mstart':
        db.settings.match = ui.match; save();
        startGame('x01', JSON.parse(JSON.stringify(ui.match))); window.scrollTo(0, 0);
        say(`${ui.match.players[0]} to throw first. Game on!`, ['first_' + pid(ui.match.players[0]), 'gameon']);
        break;
      case 'rematch': {
        const o = JSON.parse(JSON.stringify(play.opts)), id = play.id;
        if (id === 'cricket') o.teams.reverse(); else o.players.push(o.players.shift());
        startGame(id, o);
        const first = id === 'cricket' ? o.teams[0][0] : o.players[0];
        say(`${first} to throw first. Game on!`, ['first_' + pid(first), 'gameon']);
        break;
      }
      case 'csetup':
        ui.cricket = JSON.parse(JSON.stringify(db.settings.cricket || { teams: [['Mike'], ['Claire']], dt: true }));
        ui.screen = 'cricketSetup'; window.scrollTo(0, 0); render(); break;
      case 'cteam': {
        const k = +el.dataset.k, T = ui.cricket.teams;
        T[0] = T[0].filter(n => n !== v); T[1] = T[1].filter(n => n !== v);
        if (k >= 0) T[k].push(v);
        render(); break;
      }
      case 'cdt': ui.cricket.dt = el.checked; break;
      case 'cstart': {
        const c = ui.cricket;
        if (!c.teams[0].length || !c.teams[1].length) break;
        db.settings.cricket = c; save();
        startGame('cricket', JSON.parse(JSON.stringify(c))); window.scrollTo(0, 0);
        say(`${c.teams[0][0]} to throw first. Game on!`, ['first_' + pid(c.teams[0][0]), 'gameon']);
        break;
      }
      case 'export': {
        const blob = new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = `oche-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        break;
      }
      case 'import': document.getElementById('file').click(); break;
      case 'reset':
        if (ui.resetArmed) { db = emptyDb(); save(); ui.resetArmed = false; toast('All data deleted'); render(); }
        else { ui.resetArmed = true; render(); }
        break;
    }
  });
  document.addEventListener('change', e => {
    if (e.target.id !== 'file' || !e.target.files[0]) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!Array.isArray(d.sessions)) throw new Error('bad');
        const ids = new Set(db.sessions.map(s => s.id));
        const add = d.sessions.filter(s => s && s.id && s.key && !ids.has(s.id));
        db.sessions = db.sessions.concat(add).sort((a, b) => a.date.localeCompare(b.date));
        db.flash = Object.assign({}, d.flash || {}, db.flash);
        save(); render(); toast(`Imported ${add.length} sessions`);
      } catch (_) { toast('That file isn’t an Oche backup'); }
    };
    r.readAsText(e.target.files[0]);
  });
  document.addEventListener('input', e => {
    if (e.target.id !== 'q') return;
    ui.q = e.target.value.replace(/\D/g, '');
    const pos = e.target.selectionStart;
    render();
    const q = document.getElementById('q'); q.focus(); try { q.setSelectionRange(pos, pos); } catch (_) {}
  });
  document.addEventListener('keydown', e => {
    if (!play || ui.screen !== 'play' || e.target.tagName === 'INPUT') return;
    if (play.id === 'c121' || play.id === 'x01') {
      if (/^\d$/.test(e.key)) gameAct('key', e.key);
      else if (e.key === 'Backspace') gameAct('del');
      else if (e.key === 'Enter') gameAct('ok');
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') undo();
  });

  // Keep the screen awake while throwing (where supported)
  let wake = null;
  async function keepAwake() { try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (_) {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
  document.addEventListener('click', keepAwake, { once: true });

  // Expose for testing
  window.OcheApp = { GAMES, coach, metrics, get db() { return db; }, startGame, gameAct, render };

  render();
})();
