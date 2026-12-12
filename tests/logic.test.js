// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const L = require('../js/logic.js');
const V = require('../js/voice.js');

test("Bob's 27 scoring", () => {
  assert.strictEqual(L.bob27Step(27, 1, 0), 25);
  assert.strictEqual(L.bob27Step(27, 1, 3), 33);
  assert.strictEqual(L.bob27Step(10, 25, 0), -40);
  assert.strictEqual(L.BOB27_MAX, 1437);
});

test('JDC Challenge scoring', () => {
  assert.deepStrictEqual(L.shanghaiVisit(15, ['S', 'D', 'T']), { points: 190, shanghai: true });
  assert.deepStrictEqual(L.shanghaiVisit(20, ['T', 'T', 'M']), { points: 120, shanghai: false });
  assert.strictEqual(L.jdcDoubleDart(16, true), 50);
  assert.strictEqual(L.jdcDoubleDart(25, true), 100);
  assert.strictEqual(L.jdcDoubleDart(16, false), 0);
  assert.strictEqual(L.JDC_PLAN.length, 33);
  let max = 0;
  for (const t of L.JDC_PLAN) max += t.type === 'shanghai' ? L.shanghaiVisit(t.n, ['S', 'D', 'T']).points : L.jdcDoubleDart(t.n, true);
  assert.strictEqual(max, 3380);
  assert.strictEqual(L.jdcGrade(149).name, 'White');
  assert.strictEqual(L.jdcGrade(150).name, 'Purple');
  assert.strictEqual(L.jdcGrade(849).name, 'Red');
  assert.strictEqual(L.jdcGrade(1250).name, 'Gold');
});

test('visits, busts and checkouts', () => {
  assert.ok(L.validVisit(180)); assert.ok(!L.validVisit(179)); assert.ok(!L.validVisit(181));
  assert.deepStrictEqual(L.applyVisit(40, 40), { remaining: 0, bust: false, checkout: true });
  assert.strictEqual(L.applyVisit(40, 39).bust, true);
  assert.strictEqual(L.applyVisit(40, 60).bust, true);
  assert.strictEqual(L.applyVisit(121, 60).remaining, 61);
});

test('checkout routes are valid finishes', () => {
  const val = l => l === 'Bull' ? 50 : l === '25' ? 25 : l[0] === 'T' ? 3 * +l.slice(1) : l[0] === 'D' ? 2 * +l.slice(1) : +l;
  for (let s = 2; s <= 170; s++) {
    const r = L.checkoutRoute(s);
    if (L.BOGEY.has(s)) { assert.strictEqual(r, null, `${s} should be a bogey`); continue; }
    assert.ok(r, `${s} needs a route`);
    assert.strictEqual(r.reduce((a, l) => a + val(l), 0), s, `${s} route adds up`);
    const last = r[r.length - 1];
    assert.ok(last === 'Bull' || last[0] === 'D', `${s} ends on a double`);
  }
  assert.deepStrictEqual(L.checkoutRoute(170), ['T20', 'T20', 'Bull']);
  assert.deepStrictEqual(L.checkoutRoute(100), ['T20', 'D20']);
  assert.deepStrictEqual(L.checkoutRoute(32), ['D16']);
});

test('voice parsing', () => {
  assert.deepStrictEqual(V.tokens('one hundred and forty five'), [145]);
  assert.deepStrictEqual(V.tokens('ton forty'), [140]);
  assert.deepStrictEqual(V.parseDarts('treble twenty single five miss').map(V.dartLabel), ['T20', '5', 'Miss']);
  assert.deepStrictEqual(V.parseDarts('T20 T19 bullseye').map(V.dartLabel), ['T20', 'T19', 'Bull']);
  assert.deepStrictEqual(V.parseHitMiss('miss miss hit'), [false, false, true]);
  assert.deepStrictEqual(V.parseMults('single double treble'), ['S', 'D', 'T']);
  assert.strictEqual(V.firstNumber('two hits'), 2);
});
