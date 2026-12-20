import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { example, markdown, parsePlan, position, simulate, years } from '../plan.mjs';

const quotes = y => JSON.parse(readFileSync(new URL(`../data/${y}.json`, import.meta.url)));
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const single = () => ({ ...example(), amount: 900, to: 1, items: [position('510300', 100)] });
const days = prices => ({ '510300': prices.map((price, k) => [`2025-01-${String(k + 2).padStart(2, '0')}`, price]) });

test('a signal fills once at the next price, then resets to the fill, not the signal', () => {
  const result = simulate(single(), days([100, 110, 120, 131, 132]));
  assert.deepEqual(result.trades.map(t => [t.date, t.type, t.units]), [
    ['2025-01-02', '买入', 6], ['2025-01-04', '卖出', 2],
  ]);
  assert.equal(result.trades[1].signal.date, '2025-01-03');
  assert.equal(result.holdings[0].reference, 120);
  assert.equal(result.value, 540 + 4 * 132);
  assert.deepEqual(result.curve.slice(0, 2), simulate(single(), days([100, 110])).curve);
});

test('purchases use only the item’s remaining cash; failed buys do not move the reference', () => {
  const p = single();
  p.items[0].buy = '50%';
  const result = simulate(p, days([100, 80, 75, 60, 55, 61, 64]));
  assert.deepEqual(result.trades.map(t => t.amount), [600, 300]);
  assert.equal(result.holdings[0].cash, 0);
  assert.equal(result.holdings[0].reference, 75);
  close(result.drawdown, 550 / 900 - 1);
  const sold = single();
  sold.items[0].sell = '100%';
  const exit = simulate(sold, days([100, 115, 120, 160, 180]));
  assert.equal(exit.holdings[0].units, 0);
  assert.equal(exit.trades.length, 2);
});

test('separate first trading days, idle cash, ex-date receivable and no look-ahead on holidays', () => {
  const p = { ...example(), amount: 400, to: 2,
    items: [position('510300', 50, 'monthly'), position('518880', 50, 'monthly')] };
  const result = simulate(p, {
    '510300': [['2025-01-02', 10], ['2025-01-03', 11], ['2025-02-06', 10, 1]],
    '518880': [['2025-01-03', 20], ['2025-02-05', 22]],
  });
  assert.deepEqual(result.curve.map(c => c.value), [400, 410, 420, 420]);
  assert.deepEqual(result.trades.map(t => t.amount), [100, 100, 100, 10, 100]);
  assert.equal(result.holdings[0].payouts, 10);
  assert.equal(result.holdings[0].cash, 0);
});

test('Treasury discount quote includes calendar-day carry and mark-to-market', () => {
  const p = { ...single(), items: [position('US13W', 100, 'hold')] };
  const r = simulate(p, { US13W: [['2025-01-03', 4], ['2025-01-06', 5]] });
  close(r.value, 900 * (36000 - 5 * 88) / (36000 - 4 * 91));
});

test('2025 example reproduces the independently calculated daily portfolio', () => {
  const result = simulate(example(), quotes(2025));
  close(result.value, 112314.87381878127);
  close(result.drawdown, -0.0639456705158918);
  assert.equal(result.curve.find(day => day.dd === result.drawdown).date, '2025-04-08');
  assert.deepEqual(result.holdings.map(h => h.count), [12, 12, 3, 2, 3]);
  assert.equal(result.trades.filter(t => t.type === '分红').length, 1);
  assert.equal(result.curve.length, 260);
});

test('Markdown round-trips all snapshots and an edited scenario without fetching history', () => {
  const p = example();
  for (const year of years) {
    p.year = year;
    const r = simulate(p, quotes(year));
    const md = markdown(p, r);
    assert.deepEqual(parsePlan(md.replaceAll('\n', '\r\n')), p);
  }
  Object.assign(p, { mode: 'scenario', year: 2027, from: 3, name: '新年 | 自选' });
  Object.assign(p.items[0], { change: -25, path: 'dip', installments: 6 });
  const r = simulate(p);
  const restored = parsePlan(markdown(p, r));
  assert.deepEqual(restored, p);
  assert.equal(r.holdings[0].count, 6);
  close(r.holdings[0].price, 75);
  assert.equal(simulate(restored).value, r.value);
});

test('bad configurations, unsupported versions and missing monthly quotes are rejected', () => {
  const p = example();
  const md = markdown(p, simulate(p, quotes(p.year)));
  for (const text of [md + md, md.replace('v1', 'v2'), md.replace('"weight": 20', '"weight": 0'),
    md.replace('"buy": "1/3"', '"buy": "1/0"'), md.replace('"year": 2025', '"year": 2020'),
    md.replace('"code": "518880"', '"code": "US13W"'),
    md.replace('"items":', '"items"')]) {
    assert.throws(() => parsePlan(text));
  }
  assert.throws(() => simulate({ ...single(), to: 2 }, days([100, 120])), /历史行情/);
});
