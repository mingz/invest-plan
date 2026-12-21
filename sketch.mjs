import { drawLimit, money, percent, resample, simulate, weekdays } from './plan.mjs';
import { assets } from './catalog.mjs';

const clamp = n => Math.max(0, Math.min(1, n));

// A stroke writes one return per simulated day. Later passes overwrite only
// the days crossed, even when the pointer moves back towards the start.
export function stroke(length) {
  const samples = Array(length).fill(0);
  let previous = 0, last = 0;
  return (x, y) => {
    const day = Math.round(clamp(x) * (length - 1));
    const value = day === 0 ? 0 : drawLimit * (1 - 2 * clamp(y));
    const start = samples[previous];
    for (let step = 1; step < Math.abs(day - previous); step++) {
      const index = previous + Math.sign(day - previous) * step;
      samples[index] = +(start + (value - start) * step / Math.abs(day - previous)).toFixed(2);
    }
    samples[day] = +value.toFixed(2);
    last = Math.max(last, day);
    samples.fill(samples[last], last + 1);
    previous = day;
    return { samples, day, last };
  };
}

export function openSketch(plan, index, item, apply) {
  const $ = id => document.getElementById(id);
  const dialog = $('drawModal'), pad = $('pad');
  const dates = weekdays(plan);
  const count = dates.length;
  const dateLabel = k => dates[k].slice(5).replace('-', '/');
  let saved, pointer, write, trace;

  $('drawTitle').textContent = `${assets[item.code].name} · 手绘走势`;
  $('drawRange').textContent = `${plan.year} 年 · ${count} 个模拟日`;
  $('xTicks').replaceChildren(...[0, .25, .5, .75, 1].map(t => {
    const tick = document.createElement('span');
    tick.textContent = dateLabel(Math.round(t * (count - 1)));
    return tick;
  }));
  $('yTicks').replaceChildren(...[1, .5, 0, -.5, -1].map(t => {
    const tick = document.createElement('span');
    tick.textContent = `${t > 0 ? '+' : ''}${t * drawLimit}%`;
    return tick;
  }));

  function paint(samples, day = count - 1, last = count - 1) {
    $('padHint').hidden = !!samples;
    $('drawCursor').hidden = !samples;
    $('sketchLine').setAttribute('points', samples ? samples.slice(0, last + 1).map((v, k) =>
      `${1000 * k / (count - 1)},${100 - v * 100 / drawLimit}`).join(' ') : '');
    $('sketchTail').setAttribute('points', samples && last < count - 1 ?
      `${1000 * last / (count - 1)},${100 - samples[last] * 100 / drawLimit} 1000,${100 - samples[last] * 100 / drawLimit}` : '');
    if (samples) {
      $('drawCursor').style.left = `${100 * day / (count - 1)}%`;
      $('drawCursor').style.top = `${50 - samples[day] * 50 / drawLimit}%`;
    }
    $('drawValue').textContent = samples ? `${dateLabel(day)}  ${percent(samples[day] / 100)}` : '期初 0%';
  }

  function drawn(samples) {
    return { ...item, path: 'drawn', sketch: samples, change: samples.at(-1) };
  }

  function preview(samples) {
    saved = samples;
    $('drawApply').disabled = !saved;
    $('drawReset').disabled = !saved;
    $('drawError').textContent = saved ? '' : '绘制后可预览组合收益与回撤';
    $('drawStats').style.visibility = saved ? 'visible' : 'hidden';
    paint(saved && resample(saved, count));
    if (!saved) return;
    const items = plan.items.slice();
    items[index] = drawn(saved);
    try {
      const r = simulate({ ...plan, items });
      $('drawBalance').textContent = `¥${money(r.value)}`;
      $('drawRate').textContent = percent(r.rate);
      $('drawDD').textContent = percent(r.drawdown);
      $('drawCount').textContent = `${r.holdings[index].count} 笔`;
    } catch (error) {
      $('drawStats').style.visibility = 'hidden';
      $('drawError').textContent = `组合暂不可计算：${error.message}`;
    }
  }

  function move(e) {
    if (pointer !== e.pointerId) return;
    const rect = pad.getBoundingClientRect();
    for (const sample of e.getCoalescedEvents?.() || []) {
      write((sample.clientX - rect.left) / rect.width, (sample.clientY - rect.top) / rect.height);
    }
    trace = write((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
    paint(trace.samples, trace.day, trace.last);
  }
  pad.onpointerdown = e => {
    if (pointer !== undefined || !e.isPrimary || e.button !== 0) return;
    pointer = e.pointerId;
    pad.setPointerCapture(pointer);
    write = stroke(count);
    $('drawApply').disabled = $('drawReset').disabled = true;
    $('drawStats').style.visibility = 'hidden';
    $('drawError').textContent = '松开后计算组合收益与回撤';
    move(e);
  };
  pad.onpointermove = move;
  pad.onpointerup = e => {
    if (pointer !== e.pointerId) return;
    move(e);
    pointer = undefined;
    preview(trace.last > 0 ? trace.samples : saved);
  };
  pad.onpointercancel = pad.onlostpointercapture = e => {
    if (pointer !== e.pointerId) return;
    pointer = undefined;
    preview(saved);
  };
  $('drawReset').onclick = () => preview(null);
  $('drawCancel').onclick = () => dialog.close();
  $('drawApply').onclick = () => {
    dialog.close();
    apply(drawn(saved));
  };
  preview(item.path === 'drawn' ? item.sketch : null);
  dialog.showModal();
  dialog.scrollTop = 0;
}
