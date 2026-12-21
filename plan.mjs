import { assets, catalog } from './catalog.mjs';

export const years = [2025, 2024, 2023];
export const strategies = { monthly: '按月定投', grid: '涨卖跌买', hold: '一次买入' };
export const paths = { steady: '匀速变化', dip: '先跌后涨', peak: '先涨后跌', wave: '震荡变化' };
export const months = p => p.to - p.from + 1;
export const period = p => `${p.year} 年 ${p.from}–${p.to} 月`;
export const modeLabel = p => p.mode === 'history' ? '历史回测' : '假设情景';
export const money = x => x.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const percent = x => `${x > 0 ? '+' : ''}${(x * 100).toFixed(2)}%`;

export function position(code, weight = 20, strategy = 'grid', change = 10) {
  return { code, weight, strategy, installments: 0, initial: '2/3', rise: 10, sell: '1/3',
    fall: 20, buy: '1/3', change, path: 'steady' };
}

export function example() {
  return { name: '年度投资计划', amount: 100000, mode: 'history', year: 2025, from: 1, to: 12,
    items: [position('518880', 20, 'monthly', 8), position('US13W', 20, 'monthly', 4),
      position('510300', 20, 'grid', 12), position('513500'), position('513100', 20, 'grid', 15)] };
}

export function fraction(text) {
  if (typeof text !== 'string' || !/^\d{1,6}(?:\/\d{1,6}|(?:\.\d{1,6})?%?)?$/.test(text)) return NaN;
  if (text.endsWith('%')) return Number(text.slice(0, -1)) / 100;
  const [n, d = 1] = text.split('/');
  return n / d;
}

// Keep allocations in basis points. Only round money for display.
const allocated = items => items.reduce((sum, i) => sum + Math.round(i.weight * 100), 0);
export const total = items => allocated(items) / 100;

export function reserveFor(p) {
  const points = 10000 - allocated(p.items);
  return { weight: points / 100, amount: p.amount * points / 10000 };
}

function check(ok, error) {
  if (!ok) throw new Error(error);
}

export function range(n, min, max) {
  return Number.isFinite(n) && n >= min && n <= max && +n.toFixed(2) === n;
}

function shape(value, template) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === Object.keys(template).length &&
    Object.keys(template).every(k => Object.hasOwn(value, k));
}

export function validateItem(i) {
  check(shape(i, position('')) && typeof i.code === 'string' && Object.hasOwn(assets, i.code), '标的或参数不完整');
  check(range(i.weight, 0.01, 100), '配置比例须大于 0 且不超过 100%，最多两位小数');
  check(typeof i.strategy === 'string' && Object.hasOwn(strategies, i.strategy), '未知的投资策略');
  check(Number.isInteger(i.installments) && i.installments >= 0 && i.installments <= 12, '定投期数须为 0 至 12 的整数');
  check(range(i.rise, 0.01, 1000) && range(i.fall, 0.01, 99.99), '上涨阈值须在 0.01–1000%，下跌阈值须在 0.01–99.99%');
  for (const field of ['initial', 'sell', 'buy']) {
    const n = fraction(i[field]);
    check(n > 0 && n <= 1, '仓位与买卖份额须在 0 到 100% 之间（不含 0），如 1/3、0.5 或 30%');
  }
  check(range(i.change, -99, 1000) && typeof i.path === 'string' && Object.hasOwn(paths, i.path),
    '请选择有效走势，区间涨跌幅须在 -99% 至 1000% 之间');
}

export function validate(p) {
  check(shape(p, example()), '计划字段缺失或格式不兼容');
  check(typeof p.name === 'string' && p.name.trim() && p.name.length <= 40 && !/[\p{Cc}<>`]/u.test(p.name),
    '请输入 1–40 字的单行计划名称，不含尖括号或反引号');
  check(range(p.amount, 1, 1e10), '本金须在 1 元到 100 亿元之间，最多两位小数');
  check(p.mode === 'history' ? years.includes(p.year) :
    p.mode === 'scenario' && Number.isInteger(p.year) && p.year >= 2000 && p.year <= 2100, '不支持的模式或年份');
  check(Number.isInteger(p.from) && Number.isInteger(p.to) && p.from >= 1 && p.to <= 12 && p.from <= p.to, '请选择同年内有效的起止月份');
  check(Array.isArray(p.items) && p.items.length <= catalog.length, '请配置有效数量的标的');
  p.items.forEach(validateItem);
  check(new Set(p.items.map(i => i.code)).size === p.items.length, '请勿重复配置同一标的');
  check(total(p.items) <= 100, `已配置 ${total(p.items)}%，合计不能超过 100%`);
  if (p.mode === 'history') {
    const stocks = p.items.filter(i => assets[i.code].kind === 'stock');
    check(!stocks.length, `${stocks.map(i => assets[i.code].name).join('、')}仅支持情景模拟，暂无历史日线`);
  }
}

export function rule(i, p) {
  if (i.strategy === 'monthly') {
    const count = i.installments || months(p);
    return `每月首个交易日投入预算的 1/${count}，共 ${Math.min(count, months(p))} 期`;
  }
  if (i.strategy === 'hold') return '首个交易日一次买入全部预算';
  return `首投 ${i.initial}，涨 ${i.rise}% 卖持仓的 ${i.sell}，跌 ${i.fall}% 买预算的 ${i.buy}`;
}

function weekdays(p) {
  const dates = [];
  for (let t = Date.UTC(p.year, p.from - 1, 1); t < Date.UTC(p.year, p.to, 1); t += 86400000) {
    const day = new Date(t);
    if (day.getUTCDay() % 6) dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}

function scenario(p, i) {
  const dates = weekdays(p);
  const end = 1 + i.change / 100;
  return dates.map((day, k) => {
    const x = k / (dates.length - 1);
    let value = 1 + x * (end - 1);
    if (i.path === 'wave') value *= 1 + 0.15 * Math.sin(6 * Math.PI * x);
    if (i.path === 'dip' || i.path === 'peak') {
      const mid = i.path === 'dip' ? Math.min(1, end) * 0.75 : Math.max(1, end) * 1.25;
      value = x <= 0.5 ? 1 + (mid - 1) * 2 * x : mid + (end - mid) * (2 * x - 1);
    }
    return [day, 100 * value];
  });
}

// Mark the old bill at its remaining tenor using today's constant-term rate.
function rollingBills(rows, tenor) {
  let nav = 100;
  return rows.map(([date, rate], k) => {
    if (k) {
      const [last, prev] = rows[k - 1];
      const days = (Date.parse(date) - Date.parse(last)) / 86400000;
      nav *= (1 - rate * (tenor - days) / 36000) / (1 - prev * tenor / 36000);
    }
    return [date, nav];
  });
}

function calendar(p, i, data) {
  if (p.mode === 'scenario') return scenario(p, i);
  const rows = data?.[i.code];
  const asset = assets[i.code];
  const error = `${asset.name} 的历史行情缺失或无效`;
  check(Array.isArray(rows), error);
  const selected = rows.filter(([date, price, dividend = 0], k) => {
    check(/^\d{4}-\d{2}-\d{2}$/.test(date) && +date.slice(0, 4) === p.year &&
      (!k || date > rows[k - 1][0]) && Number.isFinite(price) && price > 0 &&
      Number.isFinite(dividend) && dividend >= 0, error);
    const m = +date.slice(5, 7);
    return m >= p.from && m <= p.to;
  });
  check(new Set(selected.map(([d]) => d.slice(5, 7))).size === months(p), error);
  return asset.kind === 'bill' ? rollingBills(selected, asset.days) : selected;
}

export function simulate(p, data) {
  validate(p);
  const reserve = reserveFor(p);
  const events = new Map();
  if (!p.items.length) {
    for (const date of weekdays(p)) events.set(date, []);
  }
  const trades = [], curve = [];
  const holdings = p.items.map(i => {
    const budget = p.amount * Math.round(i.weight * 100) / 10000;
    const h = { code: i.code, budget, cash: budget, units: 0, price: 0, reference: 0, count: 0, payouts: 0 };
    for (const [date, price, dividend] of calendar(p, i, data)) {
      if (!events.has(date)) events.set(date, []);
      events.get(date).push({ i, h, price, dividend });
    }
    return h;
  });
  let peak = p.amount, drawdown = 0;
  for (const date of [...events.keys()].sort()) {
    for (const { i, h, price, dividend } of events.get(date)) {
      const month = date.slice(0, 7);
      const first = !h.price;
      h.price = price;
      // Ex-date receivables contribute to wealth but cannot fund a trade.
      if (dividend && h.units) {
        const amount = dividend * h.units;
        h.payouts += amount;
        trades.push({ date, code: i.code, type: '分红', reason: '除息应收', price: dividend,
          amount, units: h.units, cash: h.cash });
      }
      let order = h.pending;
      h.pending = null;
      const n = i.installments || months(p);
      if (i.strategy === 'monthly' && month !== h.month && h.count < n) {
        order = { amount: h.budget / n, reason: '按月定投' };
      } else if (first && i.strategy !== 'monthly') {
        order = { amount: h.budget * (i.strategy === 'hold' ? 1 : fraction(i.initial)), reason: '首次建仓' };
      }
      h.month = month;
      if (order) {
        const sell = order.units !== undefined;
        const amount = sell ? order.units * price : Math.min(order.amount, h.cash);
        const units = sell ? order.units : amount / price;
        if (amount > 0) {
          h.cash += sell ? amount : -amount;
          if (h.cash < h.budget * 1e-14) h.cash = 0;
          h.units += sell ? -units : units;
          h.count++;
          trades.push({ date, code: i.code, type: sell ? '卖出' : '买入', reason: order.reason,
            signal: order.signal, reference: h.reference, price, amount, units, cash: h.cash });
          h.reference = price;
        }
      }
      if (i.strategy !== 'grid') continue;
      // Signals are known only after the observation. Fill on the next local quote.
      const move = (price / h.reference - 1) * 100;
      const signal = { date, price, move };
      if (move >= i.rise - 1e-10 && h.units > 0) {
        h.pending = { units: h.units * fraction(i.sell), signal, reason: '上涨止盈' };
      } else if (move <= -i.fall + 1e-10 && h.cash > 0) {
        h.pending = { amount: h.budget * fraction(i.buy), signal, reason: '下跌加仓' };
      }
    }
    let value = reserve.amount;
    for (const h of holdings) {
      h.value = h.cash + h.units * h.price + h.payouts;
      value += h.value;
    }
    if (Math.abs(value - p.amount) < p.amount * 1e-14) value = p.amount;
    peak = Math.max(peak, value);
    const dd = value / peak - 1;
    drawdown = Math.min(drawdown, dd);
    curve.push({ date, value, rate: value / p.amount - 1, dd });
  }
  const { value, rate } = curve.at(-1);
  return { holdings, reserve, trades, curve, value, rate, profit: value - p.amount, drawdown };
}

export function markdown(p, result) {
  validate(p);
  const rows = p.items.map((i, k) => {
    const { name, description } = assets[i.code];
    const assumption = p.mode === 'scenario' ? `；${paths[i.path]}，区间 ${i.change}%` : '';
    return `| ${name}（${description} · ${i.code}） | ${i.weight}% | ${money(result.holdings[k].budget)} | ${rule(i, p)}${assumption} | ${money(result.holdings[k].value)} |`;
  });
  const { amount, weight } = result.reserve;
  rows.push(`| 现金储备 | ${weight}% | ${money(amount)} | 未分配本金，独立保留，不计息、不交易 | ${money(amount)} |`);
  return `# ${p.name.replace(/[\\*_#[\]!|]/g, '\\$&')}

${period(p)} · ${modeLabel(p)} · 本金 ¥${money(p.amount)}

| 标的（品种或代理） | 比例 | 预算（元） | 交易计划 | 期末（元） |
| --- | ---: | ---: | --- | ---: |
${rows.join('\n')}

期末资产 ¥${money(result.value)}，收益 ¥${money(result.profit)}，区间收益率 ${percent(result.rate)}，最大回撤 ${percent(result.drawdown)}。

${p.mode === 'history' ? `口径：人民币 ETF / LOF 每日单位净值（公开披露，经天天基金核对），QDII 净值已含汇率影响。美债按所选期限的美国财政部每日贴现报价和固定汇率模拟滚动，不是基金实价。净值含基金内费，除息应收单列不复投。` : '纯假设：周一至周五按人民币计，起点 100，不另计汇率、分红或拆股；中点低于两端较低值或高于较高值 25%，震荡为线性趋势叠加三轮 15% 正弦波。不是历史行情或预测。'}

各项现金独立、不计息；定投从首月起。涨跌相对上次成交价，达阈值后于该项下一报价日成交，买入不超可用现金，不做空。可持碎份，不计额外交易费、税和滑点。收益含未投资金，未强制平仓。仅供模拟，不构成投资建议。

## 可导入配置

重新导入时以此配置为准，表格和结果将重新生成。现金储备按 100% 减去标的权重合计自动计算，不占用各策略的待投余额。

\`\`\`invest-plan-v1
${JSON.stringify(p, null, 2)}
\`\`\`
`;
}

export function parsePlan(text) {
  const blocks = [...text.replace(/\r\n/g, '\n').matchAll(/^```invest-plan-v1[ \t]*\n([\s\S]*?)^```[ \t]*$/gm)];
  check(blocks.length === 1, '需要且只能有一个 invest-plan-v1 配置块');
  let p;
  try {
    p = JSON.parse(blocks[0][1]);
  } catch (error) {
    throw new Error('计划配置不是有效的 JSON', { cause: error });
  }
  validate(p);
  return p;
}
