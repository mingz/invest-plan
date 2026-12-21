import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { example, markdown, parsePlan, position, simulate, years } from '../plan.mjs';
import { catalog, searchCatalog } from '../catalog.mjs';
import { stroke } from '../sketch.mjs';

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

test('an 80% holding gaining 10% returns 8% on all capital in both modes', () => {
  const p = { ...example(), to: 1, items: [position('510300', 80, 'hold', 10)] };
  for (const mode of ['history', 'scenario']) {
    p.mode = mode;
    const r = simulate(p, mode === 'history' ? days([100, 80, 110]) : undefined);
    assert.deepEqual(r.reserve, { weight: 20, amount: 20000 });
    close(r.value, 108000);
    close(r.rate, 0.08);
    if (mode === 'history') close(r.drawdown, -0.16);
    const md = markdown(p, r);
    assert.match(md, /现金储备 \| 20% \| 20,000.00/);
    assert.deepEqual(parsePlan(md), p);
  }
});

test('strategy cash cannot spend the portfolio reserve even after repeated dips', () => {
  const p = single();
  p.items[0].weight = 50;
  const r = simulate(p, days([100, 80, 75, 60, 55]));
  assert.deepEqual(r.trades.map(t => t.amount), [300, 150]);
  assert.equal(r.holdings[0].cash, 0);
  assert.equal(r.reserve.amount, 450);
  assert.equal(r.value, 450 + 5 * 55);
});

test('a cash-only plan needs no quotes, has no trades and round-trips', () => {
  for (const mode of ['history', 'scenario']) {
    const p = { ...example(), items: [], mode, year: 2024, from: 2, to: 2, amount: 123.45 };
    const r = simulate(p);
    assert.equal(r.reserve.weight, 100);
    assert.equal(r.curve.length, 21);
    assert.ok(r.curve.every(day => day.value === p.amount && day.dd === 0 && day.rate === 0));
    assert.deepEqual(r.trades, []);
    assert.deepEqual(parsePlan(markdown(p, r)), p);
  }
});

test('basis point allocations distinguish a tiny reserve, exact coverage and excess', () => {
  const p = { ...example(), mode: 'scenario', items: example().items.slice(0, 3) };
  p.items.forEach(i => { i.weight = 33.33; });
  assert.deepEqual(simulate(p).reserve, { weight: 0.01, amount: 10 });
  p.items[0].weight = 33.34;
  assert.equal(simulate(p).reserve.amount, 0);
  for (const invalid of [33.35, -10, 0, 33.333, NaN, Infinity, '10']) {
    p.items[0].weight = invalid;
    assert.throws(() => simulate(p), /比例|超过/);
  }
});

test('search by market, name or ticker; stocks never substitute a proxy in history', () => {
  assert.deepEqual(searchCatalog('港股', '00700').map(a => a.name), ['腾讯控股']);
  assert.equal(searchCatalog('美股', 'aApl')[0].name, '苹果');
  assert.equal(searchCatalog('国内', '苹果').length, 0);
  assert.ok(searchCatalog('ETF', '恒生科技').some(a => a.code === '513180'));
  const p = { ...example(), items: [position('AAPL', 50)] };
  assert.throws(() => simulate(p, quotes(2025)), /仅支持情景/);
  p.mode = 'scenario';
  assert.deepEqual(parsePlan(markdown(p, simulate(p))), p);
});

test('every historical instrument covers each month; every Treasury term uses its own tenor', () => {
  const items = catalog.filter(a => a.kind !== 'stock').map(a => position(a.code, 1, 'monthly'));
  for (const year of years) {
    const data = quotes(year);
    const r = simulate({ ...example(), year, items }, data);
    assert.ok(r.holdings.every(h => h.count === 12 && h.value > 0));
    assert.deepEqual(Object.keys(data).sort(), items.map(i => i.code).sort());
  }
  const p = { ...single(), items: [position('US52W', 100, 'hold')] };
  const r = simulate(p, { US52W: days([4, 5])['510300'] });
  close(r.value, 900 * (36000 - 5 * 363) / (36000 - 4 * 364));
});

test('partial strokes interpolate from zero, hold the tail and overwrite crossed days', () => {
  const write = stroke(9);
  assert.deepEqual(write(0.5, 0.25).samples, [0, 7.5, 15, 22.5, 30, 30, 30, 30, 30]);
  write(0.75, 0.5);
  assert.deepEqual(write(0.5, 2).samples, [0, 7.5, 15, 22.5, -60, -30, 0, 0, 0]);
  assert.deepEqual(write(1.2, -1).samples, [0, 7.5, 15, 22.5, -60, -30, 0, 30, 60]);
  assert.equal(write(-1, 1).samples[0], 0);
});

test('same endpoint, different path changes trades and drawdown but not the reserve', () => {
  const p = { ...example(), mode: 'scenario', items: [position('510300', 80, 'grid', 0)] };
  const flat = simulate(p);
  Object.assign(p.items[0], { path: 'drawn', sketch: [0, 30, -30, 0] });
  const r = simulate(p);
  assert.equal(flat.trades.length, 1);
  assert.ok(r.trades.some(t => t.type === '卖出') && r.trades.some(t => t.reason === '下跌加仓'));
  assert.ok(r.drawdown < flat.drawdown);
  assert.equal(r.holdings[0].price, flat.holdings[0].price);
  assert.equal(r.reserve.amount, 20000);
  const restored = parsePlan(markdown(p, r));
  assert.deepEqual(simulate(restored), r);
  restored.from = 12;
  const shorter = simulate(restored);
  assert.equal(shorter.holdings[0].price, 100);
  assert.ok(shorter.drawdown < 0);
  assert.equal(simulate({ ...p, mode: 'history' }, quotes(2025)).holdings[0].price, 4.7536);
});

test('drawings drive monthly purchases independently and reject damaged data', () => {
  const p = { ...example(), mode: 'scenario', to: 3, items: [
    { ...position('518880', 50, 'monthly', 0), path: 'drawn', sketch: [0, -50, 0] },
    { ...position('US13W', 50, 'monthly', 0), path: 'drawn', sketch: [0, 50, 0] },
  ] };
  const r = simulate(p);
  assert.ok(r.holdings[0].value > 50000 && r.holdings[1].value < 50000);
  for (const sketch of [null, [], [0], [1, 0], [0, -100, 0], [0, '1', 0], [0, 5], Array(263).fill(0)]) {
    p.items[0].sketch = sketch;
    assert.throws(() => simulate(p), /手绘/);
  }
});
