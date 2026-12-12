/* Oche – speech parsing (pure) + browser speech recognition wrapper. */
(function (root) {
  'use strict';

  const UNITS = { zero: 0, oh: 0, nought: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  // Common mis-hearings from speech engines
  const FIXES = { to: 'two', too: 'two', for: 'four', won: 'one', ate: 'eight', tree: 'three', free: 'three', tripple: 'triple',
    trouble: 'treble', dubble: 'double', bullseye: 'bull', 'bull\'s-eye': 'bull', bulls: 'bull', ton: 'hundred' };

  function normalise(text) {
    return String(text).toLowerCase()
      .replace(/(\d)\s*-\s*(\d)/g, '$1 $2')
      .replace(/[^a-z0-9' ]+/g, ' ')
      .replace(/\b([tds])(\d{1,2})\b/g, (m, a, n) => ({ t: 'treble ', d: 'double ', s: 'single ' }[a] + n))
      .split(/\s+/).filter(Boolean)
      .map(w => FIXES[w] || w);
  }

  // Turn number words into numbers: "one hundred and forty five" -> 145, "ton forty" -> 140
  function wordsToTokens(words) {
    const out = [];
    let cur = null;
    const flush = () => { if (cur !== null) { out.push(cur); cur = null; } };
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (/^\d+$/.test(w)) { flush(); out.push(parseInt(w, 10)); continue; }
      if (w in UNITS) {
        if (cur !== null && cur % 10 === 0 && cur >= 20 && cur % 100 !== 0) { cur += UNITS[w]; }
        else if (cur !== null && cur >= 100 && cur % 100 === 0) { cur += UNITS[w]; }
        else { flush(); cur = UNITS[w]; }
        continue;
      }
      if (w in TENS) {
        if (cur !== null && cur >= 100 && cur % 100 === 0) cur += TENS[w];
        else { flush(); cur = TENS[w]; }
        continue;
      }
      if (w === 'hundred') { cur = (cur === null ? 1 : cur) * 100; continue; }
      if (w === 'and' && cur !== null && cur >= 100) continue;
      flush();
      out.push(w);
    }
    flush();
    return out;
  }

  function tokens(text) { return wordsToTokens(normalise(text)); }

  // Darts like "treble 20 single 5 miss" -> [{m:'T',n:20},{m:'S',n:5},{m:'M',n:0}]
  const MISS = new Set(['miss', 'missed', 'nothing', 'none', 'zero', 'outside', 'wire', 'bounce', 'bounced', 'no']);
  function parseDarts(text) {
    const t = tokens(text);
    const darts = [];
    for (let i = 0; i < t.length; i++) {
      const w = t[i], nx = t[i + 1];
      if (w === 'treble' || w === 'triple' || w === 'double' || w === 'single') {
        const m = w === 'double' ? 'D' : w === 'single' ? 'S' : 'T';
        if (nx === 'bull') { darts.push(m === 'S' ? { m: 'S', n: 25 } : { m: 'D', n: 25 }); i++; continue; }
        if (typeof nx === 'number' && nx >= 1 && nx <= 20) { darts.push({ m, n: nx }); i++; continue; }
        continue;
      }
      if (w === 'outer' && nx === 'bull') { darts.push({ m: 'S', n: 25 }); i++; continue; }
      if (w === 'bull') { darts.push({ m: 'D', n: 25 }); continue; }
      if (w === 25) { darts.push({ m: 'S', n: 25 }); continue; }
      if (w === 0 || MISS.has(w)) { darts.push({ m: 'M', n: 0 }); continue; }
      if (typeof w === 'number' && w >= 1 && w <= 20) { darts.push({ m: 'S', n: w }); continue; }
    }
    return darts;
  }
  function dartValue(d) { return d.m === 'M' ? 0 : d.n * (d.m === 'T' ? 3 : d.m === 'D' ? 2 : 1); }
  function dartLabel(d) {
    if (d.m === 'M') return 'Miss';
    if (d.n === 25) return d.m === 'D' ? 'Bull' : '25';
    return (d.m === 'S' ? '' : d.m) + d.n;
  }

  // Hit / miss words in order: "hit miss hit"
  const HIT = new Set(['hit', 'yes', 'yeah', 'yep', 'good', 'got', 'in']);
  function parseHitMiss(text) {
    const out = [];
    for (const w of normalise(text)) {
      if (HIT.has(w)) out.push(true);
      else if (MISS.has(w)) out.push(false);
    }
    return out;
  }
  // Multipliers in order: "single double treble" -> ['S','D','T']
  function parseMults(text) {
    const out = [];
    for (const w of tokens(text)) {
      if (w === 'single') out.push('S');
      else if (w === 'double') out.push('D');
      else if (w === 'treble' || w === 'triple') out.push('T');
      else if (w === 0 || MISS.has(w)) out.push('M');
    }
    return out;
  }
  function firstNumber(text) {
    const n = tokens(text).find(w => typeof w === 'number');
    return n === undefined ? null : n;
  }
  function has(text, re) { return re.test(normalise(text).join(' ')); }

  const api = { normalise, tokens, parseDarts, dartValue, dartLabel, parseHitMiss, parseMults, firstNumber, has };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.OcheVoice = api;

  // ---------- Browser recognition wrapper ----------
  const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
  const Rec = {
    supported: !!SR, on: false, rec: null, onText: null, onState: null, muteUntil: 0,
    start() {
      if (!SR || this.on) return;
      this.on = true;
      const r = this.rec = new SR();
      r.lang = 'en-GB'; r.continuous = true; r.interimResults = false; r.maxAlternatives = 1;
      r.onresult = e => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (!e.results[i].isFinal) continue;
          if (Date.now() < this.muteUntil) continue;
          const txt = e.results[i][0].transcript.trim();
          if (txt && this.onText) this.onText(txt);
        }
      };
      r.onerror = e => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.on = false; this.onState && this.onState('blocked'); }
      };
      r.onend = () => { if (this.on) { try { r.start(); } catch (_) { /* already started */ } } else this.onState && this.onState('off'); };
      try { r.start(); this.onState && this.onState('on'); } catch (_) { this.on = false; }
    },
    stop() { this.on = false; if (this.rec) { try { this.rec.stop(); } catch (_) {} } this.onState && this.onState('off'); },
    say(text) {
      if (!root.speechSynthesis || !text) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-GB';
      // Ignore what the mic hears while the phone is talking
      this.muteUntil = Date.now() + 600 + text.length * 90;
      u.onend = () => { this.muteUntil = Date.now() + 300; };
      root.speechSynthesis.cancel();
      root.speechSynthesis.speak(u);
    }
  };
  root.OcheRec = Rec;
})(typeof window !== 'undefined' ? window : this);
