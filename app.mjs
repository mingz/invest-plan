import { assets, catalog, categories, searchCatalog } from './catalog.mjs';
import { example, position, presets, strategies, paths, years, months, total, reserveFor, range, rule, money, percent,
  simulate, validateItem, markdown, parsePlan } from './plan.mjs';
import { plot } from './chart.mjs';
import { openSketch } from './sketch.mjs';

const $ = id => document.getElementById(id);
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const categoryIcons = { 国内: 'i510300', 港股: 'i510500', 美股: 'i513500', ETF: 'i510500', 商品: 'i518880', 债券: 'iUS13W' };
function mark(code) {
  const a = assets[code];
  const symbol = $('i' + code) ? 'i' + code : categoryIcons[a.tags[0]];
  return `<span class="mark" style="--color:${a.color}">${icon(symbol)}</span>`;
}
const signed = n => `<span class="${n >= 0 ? 'gain' : 'loss'}">${n > 0 ? '+' : ''}${money(n)}</span>`;
const rate = n => `<span class="${n >= 0 ? 'gain' : 'loss'}">${percent(n)}</span>`;
const options = (entries, value) => Object.entries(entries).map(([k, label]) =>
  `<option value="${k}" ${k === String(value) ? 'selected' : ''}>${label}</option>`).join('');
const select = (id, label, entries, value) => `<label>${label}<select name="${id}">${options(entries, value)}</select></label>`;
const number = (id, label, value) => `<label>${label}<input type="number" name="${id}" step="any" required value="${value}"></label>`;
const codeLabels = items => Object.fromEntries(items.map(i => [i.code, assets[i.code].name]));
const loaded = new Map();
const applied = [];
let plan = example(), result, tab = 'positions', series = 'value', revision = 0, view = 'list';
const selectedYear = { history: 2025, scenario: new Date().getFullYear() + 1 };

function toggle(id, key, value) {
  for (const b of $(id).querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset[key] === value);
}

function notice(message = '') {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}

async function quotes(p) {
  if (p.mode === 'scenario' || loaded.has(p.year)) return;
  const response = await fetch(`./data/${p.year}.json`);
  if (!response.ok) throw new Error(`无法读取 ${p.year} 年行情（HTTP ${response.status}）`);
  loaded.set(p.year, await response.json());
}

function pie(reserve) {
  const slices = plan.items.map(i => ({
    ...assets[i.code], weight: i.weight, amount: plan.amount * Math.round(i.weight * 100) / 10000,
  }));
  if (reserve.weight) slices.push({ ...reserve, name: '现金储备', color: 'var(--cash)' });
  const point = points => {
    const angle = points / 10000 * Math.PI * 2;
    return `${100 * Math.sin(angle)} ${-100 * Math.cos(angle)}`;
  };
  let offset = 0;
  $('pie').innerHTML = slices.map(s => {
    const title = `<title>${s.name} · ${s.weight}% · ¥${money(s.amount)}</title>`;
    if (s.weight === 100) return `<circle r="100" fill="${s.color}">${title}</circle>`;
    const start = point(offset);
    offset += Math.round(s.weight * 100);
    return `<path fill="${s.color}" d="M0 0 L${start} A100 100 0 ${s.weight > 50 ? 1 : 0} 1 ${point(offset)}Z">${title}</path>`;
  }).join('');
  $('pieLegend').innerHTML = slices.map((s, k) => {
    const label = `<i style="background:${s.color}"></i><span>${s.name}</span><b>${s.weight}%</b><span>¥${money(s.amount)}</span>`;
    return s.code ? `<button type="button" data-edit="${k}" title="编辑${s.name}">${label}</button>` : `<div>${label}</div>`;
  }).join('');
}

function allocation() {
  const sum = total(plan.items);
  const reserve = reserveFor(plan);
  const valid = sum <= 100 && plan.items.every(i => range(i.weight, 0.01, 100));
  $('sum').innerHTML = `已配置 <b class="${valid ? 'gain' : 'loss'}">${Number.isFinite(sum) ? sum : '—'}%</b>`;
  $('bar').innerHTML = valid ? plan.items.map(i => `<i style="background:${assets[i.code].color};flex:${i.weight}"></i>`).join('') +
    (reserve.weight ? `<i style="flex:${reserve.weight};background:var(--cash)"></i>` : '') : '';
  $('reserve').classList.toggle('loss', !valid);
  const amount = range(plan.amount, 1, 1e10);
  $('reserve').innerHTML = valid ?
    `<span>${icon('cash')}现金储备 ${reserve.weight}%</span><b>${amount ? `¥${money(reserve.amount)}` : '—'}</b>` :
    (sum > 100 ? '配置超过 100%，请调低权重' : '请输入有效的配置比例');
  $('equal').disabled = !plan.items.length;
  const showPie = view === 'pie' && valid && amount;
  $('items').hidden = $('bar').hidden = showPie;
  $('pieView').hidden = !showPie;
  toggle('views', 'view', showPie ? 'pie' : 'list');
  $('views').querySelector('[data-view=pie]').disabled = !valid || !amount;
  if (showPie) pie(reserve);
  else view = 'list';
}

function config() {
  const scenario = plan.mode === 'scenario';
  $('applied').hidden = !applied.length;
  $('applied').querySelector('span').textContent = applied.length ? `上次应用：${applied.at(-1).name}` : '';
  document.body.classList.toggle('scenario', scenario);
  $('name').textContent = plan.name;
  toggle('modes', 'mode', plan.mode);
  $('period').textContent = `${plan.year} 年 · ${months(plan) === 12 ? '全年' : `${plan.from}–${plan.to} 月`}`;
  $('amount').value = Number.isFinite(plan.amount) ? plan.amount.toLocaleString('en-US', { maximumFractionDigits: 10 }) : '';
  $('items').innerHTML = plan.items.map((i, k) => {
    const { name } = assets[i.code];
    const desc = i.strategy === 'monthly' ? `每月定投 1/${i.installments || months(plan)}` :
      i.strategy === 'grid' ? `涨${i.rise}%卖 · 跌${i.fall}%买` : '一次买入';
    return `<div class="asset">
      <button class="edit plain" data-edit="${k}" title="${rule(i, plan)}">
        ${mark(i.code)}<span>${name}<small>${desc}</small>
        ${scenario ? `<small class="scenario-path">${paths[i.path]} ${percent(i.change / 100)}</small>` : ''}</span>
      </button>
      <div class="asset-weight">
        <label class="weight"><input aria-label="${name}配置比例" inputmode="decimal" data-weight="${k}" value="${Number.isFinite(i.weight) ? i.weight : ''}">%</label>
        ${scenario ? `<button class="link draw-link" data-draw="${k}" aria-label="${name}手绘走势">${icon('pen')}${i.path === 'drawn' ? '重新绘制' : '手绘走势'}</button>` : ''}
      </div>
      <button class="plain more" data-edit="${k}" aria-label="编辑${name}策略">${icon('arrow')}</button>
    </div>`;
  }).join('');
  $('add').disabled = plan.items.length === catalog.length;
  const filter = $('filter').value;
  $('filter').innerHTML = `<option value="">全部标的</option>` + options(codeLabels(plan.items), filter);
}

function unavailable(message) {
  result = null;
  $('waiting').hidden = false;
  $('waiting').textContent = message;
  $('save').disabled = $('result').hidden = $('details').hidden = true;
}

function show(r) {
  result = r;
  const history = plan.mode === 'history';
  $('save').disabled = $('result').hidden = $('details').hidden = false;
  $('waiting').hidden = true;
  $('summary').innerHTML = history ? '期末总资产' : '期末总资产 <small>假设 · 非历史</small>';
  $('range').textContent = `${r.curve[0].date}  —  ${r.curve.at(-1).date}`.replaceAll('-', '.');
  $('balance').innerHTML = `<span>¥</span>${money(r.value)}`;
  $('metrics').innerHTML = [
    ['累计收益 (元)', signed(r.profit)],
    ['区间收益率', rate(r.rate)], ['最大回撤', `<span class="loss">${percent(r.drawdown)}</span>`],
  ].map(([label, value]) => `<div>${label}<strong>${value}</strong></div>`).join('');
  $('note').querySelector('span').textContent = !plan.items.length ? '纯现金计划，不计息、不交易。查看口径' : history ?
    '含现金储备与待投余额，按基金净值与美债滚动估值。查看口径' :
    '非历史行情。可为每个标的手绘走势或设置区间涨跌幅。';
  $('count').textContent = r.trades.length;
  chart();
  table();
}

function chart() {
  toggle('series', 'series', series);
  $('legend').textContent = { value: '组合总资产', rate: '组合收益率', dd: '组合回撤' }[series];
  $('baseline').hidden = series === 'dd';
  $('baseline').textContent = series === 'value' ? '初始本金' : '零收益线';
  plot(result, series, plan.amount, `${plan.mode}:${plan.year}:${plan.from}:${plan.to}`);
}

function table() {
  toggle('tabs', 'tab', tab);
  const positions = tab === 'positions';
  $('filter').hidden = positions || !plan.items.length;
  $('unit').hidden = !positions;
  const labels = positions ? ['投资标的', '配置比例', '初始预算', '持仓市值', '可用现金', '应收分红', '期末资产', '累计收益', '收益率'] :
    ['成交 / 除息日', '投资标的', '操作', '触发原因', '成交价 / 每份息', '份额', '金额', '可用现金'];
  $('head').innerHTML = `<tr>${labels.map(s => `<th>${s}</th>`).join('')}</tr>`;
  const name = code => `<span class="symbol">${mark(code)}${assets[code].name}</span>`;
  const filter = $('filter').value;
  const rows = positions ? result.holdings.map((h, k) => [
    name(h.code), `${plan.items[k].weight}%`, money(h.budget), money(h.price * h.units),
    money(h.cash), money(h.payouts), money(h.value), signed(h.value - h.budget), rate(h.value / h.budget - 1),
  ]) : result.trades.filter(t => !filter || t.code === filter).map(t => [
    t.date, name(t.code), `<b class="tag ${t.type === '卖出' ? 'sell' : ''}">${t.type}</b>`,
    t.reason + (t.signal ? `<small>${t.signal.date} · ${percent(t.signal.move / 100)}<br>${t.reference.toFixed(4)} → ${t.signal.price.toFixed(4)}</small>` : ''),
    t.price.toFixed(4), t.units.toFixed(4), money(t.amount), money(t.cash),
  ]);
  if (positions && result.reserve.weight) {
    const { amount, weight } = result.reserve;
    rows.push([`<span class="symbol"><span class="mark cash">${icon('cash')}</span>现金储备</span>`,
      `${weight}%`, money(amount), '—', money(amount), '—', money(amount), '0.00', '0.00%']);
  }
  $('body').innerHTML = rows.length ? rows.map(row => `<tr>${row.map(s => `<td>${s}</td>`).join('')}</tr>`).join('') :
    `<tr><td colspan="${labels.length}">区间内无交易记录</td></tr>`;
  $('footnote').textContent = positions ? '期末资产含持仓市值、各项可用现金、应收分红和独立现金储备。储备不计息，不用于策略买入。' :
    '金额单位为元。触发原因下列出信号日、相对涨跌及参考价 → 信号价；下一报价日成交。分红列示除息前份额，不计入可用现金。';
  $('details').classList.toggle('transactions', !positions);
}

function compute() {
  revision++;
  allocation();
  try {
    show(simulate(plan, loaded.get(plan.year)));
  } catch (error) {
    unavailable(error.message);
  }
}

async function replace(next, action = '') {
  const importing = action === 'import';
  const id = ++revision;
  notice();
  if (next.mode === 'history' && !loaded.has(next.year)) notice(`正在读取 ${next.year} 年行情…`);
  try {
    await quotes(next);
    if (revision !== id) return;
    notice();
    // Do not replace the editor until imported parameters and quotes work together.
    const checked = importing && simulate(next, loaded.get(next.year));
    if (importing || action === 'reset') applied.length = 0;
    if (action === 'undo') applied.pop();
    plan = next;
    selectedYear[plan.mode] = plan.year;
    config();
    allocation();
    if (importing) {
      show(checked);
      notice('计划已导入，可继续编辑。');
    } else compute();
  } catch (error) {
    if (revision !== id) return;
    notice(`${importing ? '导入失败，原计划未更改' : '加载失败，请刷新重试'}：${error.message}`);
    if (!result) unavailable('暂无可用结果，请检查计划与行情文件。');
  }
}

function modal(title, fields, submit, confirm = '保存') {
  $('library').hidden = true;
  $('fields').hidden = $('confirm').hidden = false;
  $('dialogTitle').textContent = title;
  $('fields').innerHTML = fields;
  $('error').textContent = '';
  $('remove').hidden = true;
  $('confirm').textContent = confirm;
  $('cancel').hidden = !submit;
  $('editor').onsubmit = event => {
    event.preventDefault();
    if (!$('library').hidden) return;
    try {
      submit?.(Object.fromEntries(new FormData($('editor'))));
      $('modal').close();
    } catch (error) {
      $('error').textContent = error.message;
    }
  };
  if (!$('modal').open) $('modal').showModal();
  else $('closeModal').focus();
}

function pick(index, draft) {
  const occupied = new Set(plan.items.filter((_, k) => index !== k).map(i => i.code));
  let category = '';
  modal('标的库', '', null);
  $('fields').hidden = $('confirm').hidden = true;
  $('library').hidden = false;
  $('query').value = '';
  $('historyOnly').checked = false;
  $('categories').innerHTML = ['', ...categories].map(c =>
    `<button type="button" data-category="${c}">${c || '全部'}</button>`).join('');
  function refresh() {
    toggle('categories', 'category', category);
    const list = searchCatalog(category, $('query').value)
      .filter(a => !$('historyOnly').checked || a.kind !== 'stock');
    $('matches').textContent = `${list.length} 个标的`;
    $('choices').innerHTML = list.map(a => {
      const used = occupied.has(a.code);
      const info = a.kind === 'stock' ? '仅情景' : a.kind === 'bill' ? '滚动估值' : '基金净值';
      return `<button type="button" data-code="${a.code}" ${used ? 'disabled' : ''}>
        ${mark(a.code)}<span>${a.name} <small>${a.code}</small><small>${a.description}</small></span>
        <small class="${a.kind === 'stock' ? 'limited' : ''}">${used ? '已配置' : info}</small>${icon('arrow')}</button>`;
    }).join('') || '<p>未找到标的，请更换分类或关键词。</p>';
    $('choices').scrollTop = 0;
  }
  $('categories').onclick = event => {
    const button = event.target.closest('button');
    if (button) {
      category = button.dataset.category;
      refresh();
    }
  };
  $('query').oninput = $('historyOnly').onchange = refresh;
  $('choices').onclick = event => {
    const code = event.target.closest('button')?.dataset.code;
    if (code && !occupied.has(code)) edit(index, { ...draft, code });
  };
  refresh();
  $('modal').scrollTop = 0;
}

function edit(index, draft = plan.items[index]) {
  const current = plan.items[index];
  const i = draft.strategy ? draft : position(draft.code, Math.min(10, Math.max(0, reserveFor(plan).weight)) || 10);
  const asset = assets[i.code];
  const split = (id, label) => `<label>${label}<input required name="${id}" value="${i[id]}"></label>`;
  const switchMode = plan.mode === 'history' && asset.kind === 'stock';
  const scenario = plan.mode === 'scenario' || switchMode;
  const available = reserveFor({ ...plan, items: plan.items.filter((_, k) => k !== index) }).weight;
  let sketch = i.sketch;
  function readItem(values) {
    const updated = { ...i, ...values };
    if (updated.path === 'drawn') {
      updated.sketch = sketch;
      updated.change = sketch.at(-1);
    } else delete updated.sketch;
    for (const key of ['weight', 'installments', 'rise', 'fall', 'change']) updated[key] = Number(updated[key]);
    validateItem(updated);
    return updated;
  }
  modal(current ? '编辑标的' : '添加标的', `
    <button type="button" id="choose" class="plain">${mark(i.code)}<span>${asset.name} · ${i.code}<small>${asset.description}</small></span>更换 ${icon('arrow')}</button>
    ${switchMode ? '<p class="limited">个股没有历史行情。保存后整个计划将切换到情景模拟，不替换为指数。</p>' : ''}
    <div class="pair">${number('weight', '配置比例 (%)', i.weight || '')}${select('strategy', '投资策略', strategies, i.strategy)}</div>
    <p id="remaining"></p>
    <div id="monthly">
      ${select('installments', '每月投入初始预算的', { 0: `按区间等分（1/${months(plan)}）`,
        ...Object.fromEntries(Array.from({ length: 12 }, (_, k) => [k + 1, `1/${k + 1}`])) }, i.installments)}
      <p>从首月起，每月首个报价日买入，资金用完或区间结束即停止。</p>
    </div>
    <div id="grid">
      ${split('initial', '首次投入 / 初始预算')}
      <div class="pair">${number('rise', '上涨阈值 (%)', i.rise)}${split('sell', '卖出 / 当前持仓')}</div>
      <div class="pair">${number('fall', '下跌阈值 (%)', i.fall)}${split('buy', '买入 / 初始预算')}</div>
      <p>份额可填 1/3、0.5 或 30%。相对上次成交价触发，下一报价日执行，只使用本项现金。</p>
    </div>
    <p id="hold">首个报价日全额买入，持有至区间结束。</p>
    ${scenario ? `<div class="pair">${select('path', '假设走势', paths, i.path)}
      ${number('change', '区间涨跌幅 (%)', i.change)}
      <button type="button" id="redraw">${icon('pen')}重新绘制</button></div>` : ''}
    `, v => {
    const updated = readItem(v);
    const items = plan.items.slice();
    items[index] = updated;
    if (switchMode) {
      replace({ ...plan, items, mode: 'scenario', year: selectedYear.scenario });
      return;
    }
    plan.items = items;
    config();
    compute();
  }, switchMode ? '切换到情景并保存' : '保存');
  $('modal').scrollTop = 0;
  const fields = $('editor').elements;
  if (scenario) {
    let previousPath = i.path;
    function syncPath() {
      const drawn = previousPath === 'drawn';
      fields.path.value = previousPath;
      fields.change.disabled = fields.change.parentElement.hidden = drawn;
      $('redraw').hidden = !drawn;
    }
    function draw() {
      syncPath();
      if (!$('editor').reportValidity()) return;
      try {
        const pending = readItem(Object.fromEntries(new FormData($('editor'))));
        const target = switchMode ? { ...plan, mode: 'scenario', year: selectedYear.scenario } : plan;
        openSketch(target, index, pending, updated => {
          sketch = updated.sketch;
          previousPath = 'drawn';
          fields.change.value = updated.change;
          syncPath();
        });
        $('error').textContent = '';
      } catch (error) {
        $('error').textContent = error.message;
      }
    }
    fields.path.onchange = () => {
      if (fields.path.value === 'drawn') draw();
      else {
        previousPath = fields.path.value;
        syncPath();
      }
    };
    $('redraw').onclick = draw;
    syncPath();
  }
  function update() {
    for (const key of Object.keys(strategies)) {
      $(key).hidden = fields.strategy.value !== key;
      $(key).querySelectorAll('input,select').forEach(el => { el.disabled = $(key).hidden; });
    }
  }
  function remaining() {
    const points = Math.round(available * 100) - Math.round(fields.weight.valueAsNumber * 100);
    $('remaining').textContent = !Number.isFinite(points) ? '请输入有效权重。' : points < 0 ?
      `保存后将超配 ${-points / 100}%，请调低权重后再计算。` : `保存后保留 ${points / 100}% 为现金储备。`;
    $('remaining').classList.toggle('limited', points < 0);
  }
  fields.weight.oninput = remaining;
  fields.strategy.onchange = update;
  update();
  remaining();
  $('choose').onclick = () => {
    if (!$('editor').reportValidity()) return;
    try {
      pick(index, readItem(Object.fromEntries(new FormData($('editor')))));
    } catch (error) {
      $('error').textContent = error.message;
    }
  };
  $('remove').hidden = !current;
  $('remove').onclick = () => {
    plan.items.splice(index, 1);
    $('modal').close();
    config();
    compute();
  };
}

function guide() {
  const sources = catalog.filter(a => a.kind === 'fund').map(a =>
    `<a href="https://fundf10.eastmoney.com/jjjz_${a.code}.html" target="_blank" rel="noopener">${a.description} ${a.code}</a>`).join('、');
  modal('数据与计算说明', `
    <h3>历史回测 · 2023–2025</h3>
    <p>人民币 ETF / LOF 采用公开披露的单位净值，不是交易所收盘价、指数点位或商品现货。境外基金净值已含汇率影响。仅用本地日数据，不补造。除息计应收；样本不含需另行处理的拆分。</p>
    <details><summary>查看基金净值与分红来源 · 天天基金</summary><p>${sources}。</p></details>
    <p>美债使用<a href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_bill_rates&field_tdr_date_value=${selectedYear.history}" target="_blank" rel="noopener">美国财政部每日银行贴现报价</a>，按固定美元兑人民币汇率模拟所选 4、13、26 或 52 周滚动指数（起点 100）。以当日同期限利率近似剩余期限估值，非基金实价。</p>
    <h3>情景模拟 · 非真实行情</h3>
    <p>点击标的旁的「手绘走势」，按日期拖动绘制相对期初的涨跌幅（±60%）。每日取一个值，点间线性连接，首日为 0%，末段水平延续。更换区间后按相对时间重新采样。松手预览组合，应用后才保存到当前标的。</p>
    <p>个股仅用于情景模拟，无个股历史数据。所有情景按人民币收益假设，不另算汇率、分红和拆股。仅取周一至周五，起点 100，按区间涨跌幅变化。先跌后涨或先涨后跌在中点低于较低端或高于较高端 25%；震荡为线性趋势叠加三轮 15% 正弦波。不代表预测。</p>
    <h3>成交与估值</h3>
    <p>未分配比例自动成为独立现金储备，不计息、不参与交易。移除全部标的即为纯现金，按周一至周五展示恒定本金。主动等权会用完储备。</p>
    <p>点击标的调整示例规则。首投与定投按各自首个报价日净值；涨跌以最近一次实际成交为基准，达阈值后下一报价日执行，期末未成交信号作废。假设净值可及时获知并按净值成交，忽略披露延迟、限购、溢折价与结算时滞，实际交易可能不同。</p>
    <p>现金独立、不计息、不透支，允许碎份。除息按原份额计应收，不复投。净值已扣基金内费，不另计税费、滑点。休市沿用前值，不成交。回撤为组合总资产相对历史峰值的跌幅。展示值四舍五入。</p>
    <h3>计划文件</h3>
    <p>导出为可读 Markdown。仅支持本工具的 invest-plan-v1 配置块，导入按配置重新计算，不读取表格改动。刷新前请先导出。</p>`, null, '知道了');
}

function choosePreset() {
  let selected = presets[0];
  modal('常见配置方案', `
    <div id="presetList">${presets.map((p, k) => `<button type="button" data-preset="${k}">${p.name}</button>`).join('')}</div>
    <div id="presetPreview" aria-live="polite"></div>
    <p>仅为配置示例，不承诺收益。保留本金、模式和区间，替换当前标的与走势。可撤销回到应用前的计划。</p>`, () => {
    const next = { ...plan, items: structuredClone(selected.items) };
    const checked = simulate(next, loaded.get(plan.year));
    applied.push({ name: selected.name, previous: plan });
    plan = next;
    revision++;
    notice();
    config();
    allocation();
    show(checked);
  }, '应用方案');
  function render() {
    toggle('presetList', 'preset', String(presets.indexOf(selected)));
    const reserve = reserveFor({ ...plan, items: selected.items });
    const rows = selected.items.map(i => {
      const a = assets[i.code];
      const change = plan.mode === 'scenario' ? ` · 假设匀速 ${percent(i.change / 100)}` : '';
      return `<div class="preset-row">${mark(i.code)}<div>${a.name} · ${i.code}
        <small>${a.description}</small><small>${rule(i, plan)}${change}</small></div><b>${i.weight}%</b></div>`;
    }).join('');
    $('presetPreview').innerHTML = `<p>${selected.idea}</p>${rows}
      <div class="preset-row"><span class="mark cash">${icon('cash')}</span><div>现金储备<small>不计息，不交易</small></div><b>${reserve.weight}%</b></div>
      <p class="preset-risk"><b>风险与差异</b>　${selected.risk}</p>`;
  }
  $('presetList').onclick = e => {
    const button = e.target.closest('button');
    if (button) {
      selected = presets[+button.dataset.preset];
      render();
    }
  };
  render();
}

$('presets').onclick = choosePreset;
$('undo').onclick = () => replace(applied.at(-1).previous, 'undo');
$('guide').onclick = $('note').onclick = guide;
$('cancel').onclick = $('closeModal').onclick = () => $('modal').close();
$('rename').onclick = () => {
  modal('修改计划名称', '<label>计划名称<input name="title" maxlength="40" required></label>', v => {
    if (!v.title.trim() || /[\p{Cc}<>`]/u.test(v.title)) throw new Error('请输入有效的单行名称，不含尖括号或反引号');
    plan.name = v.title.trim();
    $('name').textContent = plan.name;
  });
  $('editor').elements.title.value = plan.name;
};
$('dates').onclick = () => {
  const list = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, `${i + 1} 月`]));
  const year = plan.mode === 'history' ?
    select('year', '回测年份', Object.fromEntries(years.map(y => [y, `${y} 年`])), plan.year) :
    number('year', '模拟年份 (2000–2100)', plan.year);
  modal('投资周期', `${year}<div class="pair">${select('from', '开始月份', list, plan.from)}
    ${select('to', '结束月份', list, plan.to)}</div><p>按自然月回测，定投默认按区间月数等分预算。</p>`, v => {
    if (+v.from > +v.to) throw new Error('结束月份不能早于开始月份');
    if (!Number.isInteger(+v.year) || +v.year < 2000 || +v.year > 2100) throw new Error('请选择有效年份');
    replace({ ...plan, year: +v.year, from: +v.from, to: +v.to });
  }, '应用');
};
$('resetPlan').onclick = () => modal('重置示例', '<p>将恢复 2025 年五项等权示例，未导出的修改将丢失。</p>',
  () => replace(example(), 'reset'), '确认重置');
$('modes').onclick = e => {
  const mode = e.target.closest('button')?.dataset.mode;
  if (mode === 'history' && plan.items.some(i => assets[i.code].kind === 'stock')) {
    notice('个股仅支持情景模拟。请先移除或更换个股，再切换到历史回测。');
    return;
  }
  if (mode && mode !== plan.mode) replace({ ...plan, mode, year: selectedYear[mode] });
};
$('series').onclick = e => {
  series = e.target.closest('button')?.dataset.series || series;
  chart();
};
$('tabs').onclick = e => {
  tab = e.target.closest('button')?.dataset.tab || tab;
  table();
};
$('filter').onchange = table;
$('views').onclick = e => {
  const button = e.target.closest('button');
  if (!button) return;
  view = button.dataset.view;
  allocation();
};
$('pieLegend').onclick = $('items').onclick = e => {
  const draw = e.target.closest('[data-draw]');
  if (draw) {
    const index = +draw.dataset.draw;
    openSketch(plan, index, plan.items[index], item => {
      plan.items[index] = item;
      config();
      compute();
    });
    return;
  }
  const button = e.target.closest('[data-edit]');
  if (button) edit(+button.dataset.edit);
};
$('items').oninput = e => {
  const text = e.target.value.trim();
  plan.items[e.target.dataset.weight].weight = /^\d*\.?\d+$/.test(text) ? Number(text) : NaN;
  compute();
};
$('amount').onfocus = e => { e.target.value = e.target.value.replaceAll(',', ''); };
$('amount').oninput = e => {
  const text = e.target.value.trim();
  plan.amount = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text) ? Number(text.replaceAll(',', '')) : NaN;
  compute();
};
$('amount').onblur = () => {
  if (Number.isFinite(plan.amount)) $('amount').value = plan.amount.toLocaleString('en-US', { maximumFractionDigits: 10 });
};
$('add').onclick = () => pick(plan.items.length);
$('equal').onclick = () => {
  const n = plan.items.length;
  plan.items.forEach((i, k) => { i.weight = (Math.floor(10000 / n) + (k < 10000 % n ? 1 : 0)) / 100; });
  config();
  compute();
};
$('load').onclick = () => $('file').click();
$('file').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  try {
    if (file.size > 512 * 1024) throw new Error('计划文件不能超过 512 KB');
    await replace(parsePlan(await file.text()), 'import');
  } catch (error) {
    notice(`导入失败，原计划未更改：${error.message}`);
  }
};
$('save').onclick = () => {
  const blob = new Blob([markdown(plan, result)], { type: 'text/markdown;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${plan.name.replace(/[\\/:*?"|]/g, '-')}-${plan.year}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

config();
allocation();
replace(plan);
