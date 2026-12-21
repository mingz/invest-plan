import { money, percent } from './plan.mjs';

const canvas = document.querySelector('#line');
const tooltip = document.querySelector('#tooltip');
const ctx = canvas.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let curve, field, principal, cursor, left, width, lastView, started, frame;

export function plot(result, series, amount, period) {
  const view = `${period}:${series}`;
  started = !reducedMotion.matches && view !== lastView ? performance.now() : undefined;
  lastView = view;
  curve = result.curve;
  field = series;
  principal = amount;
  cursor = undefined;
  tooltip.hidden = true;
  draw();
}

function draw() {
  cancelAnimationFrame(frame);
  if (!curve || !canvas.clientWidth) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
  if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const style = getComputedStyle(canvas);
  ctx.font = `${w < 400 ? 11 : 12}px ${style.fontFamily}`;
  ctx.textBaseline = 'middle';
  const base = field === 'value' ? principal : 0;
  const red = field === 'dd';
  const color = style.getPropertyValue(red ? '--loss' : '--curve').trim();
  const format = n => field === 'value' ? `¥${money(n)}` : percent(n);
  const values = curve.map(r => r[field]);
  const min = Math.min(...values, base), max = Math.max(...values, base);
  const flat = min === max;
  const span = flat ? (base || 1) * 0.04 : Math.max(max - min, base * 1e-6, 0.0001);
  const raw = span / 5;
  const scale = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * scale >= raw) * scale;
  const margin = span * (flat ? 0.5 : 0.025);
  const low = Math.floor((min - margin) / step);
  const high = red ? 0 : Math.ceil((max + margin) / step);
  const tick = n => field === 'value' ? n.toLocaleString('en-US', { maximumFractionDigits: 4 }) :
    `${+(100 * n).toFixed(3)}%`;
  left = Math.ceil(Math.max(ctx.measureText(tick(low * step)).width, ctx.measureText(tick(high * step)).width)) + 13;
  width = w - left - 12;
  const top = 13, bottom = h - 33;
  const x = i => left + width * i / (values.length - 1);
  const y = n => top + (bottom - top) * (high - n / step) / (high - low);
  function line(x1, y1, x2, y2, color, dash = []) {
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = style.getPropertyValue('--muted');
  ctx.textAlign = 'right';
  for (let k = low; k <= high; k++) {
    const pos = y(k * step);
    ctx.fillText(tick(k * step), left - 12, pos);
    line(left, pos, left + width, pos, '#eceef2');
  }
  const starts = curve.map((_, k) => k).filter(k => !k || curve[k].date.slice(5, 7) !== curve[k - 1].date.slice(5, 7));
  const stride = Math.ceil(starts.length / Math.max(2, Math.floor(width / 43)));
  const labels = starts.length === 1 ? [0, Math.floor(curve.length / 2), curve.length - 1] : starts;
  labels.forEach((k, index) => {
    if (index % stride) return;
    const date = curve[k].date;
    ctx.textAlign = 'center';
    ctx.fillText(starts.length === 1 ? date.slice(5).replace('-', '/') : `${+date.slice(5, 7)}月`,
      Math.min(w - 20, x(k)), h - 10);
  });
  if (!red) line(left, y(base), left + width, y(base), '#92929d', [5, 5]);
  const elapsed = started === undefined || reducedMotion.matches ? 1 : Math.min(1, (performance.now() - started) / 650);
  if (elapsed < 1) frame = requestAnimationFrame(draw);
  const end = (values.length - 1) * (1 - (1 - elapsed) ** 2);
  const last = Math.floor(end);
  const tip = values[last] + (values[Math.ceil(end)] - values[last]) * (end - last);
  const area = new Path2D();
  area.moveTo(left, y(values[0]));
  for (let k = 1; k <= last; k++) area.lineTo(x(k), y(values[k]));
  area.lineTo(x(end), y(tip));
  ctx.strokeStyle = color;
  ctx.lineWidth = w < 400 ? 2 : 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke(area);
  area.lineTo(x(end), red ? top : bottom);
  area.lineTo(left, red ? top : bottom);
  area.closePath();
  const gradient = ctx.createLinearGradient(0, red ? bottom : top, 0, red ? top : bottom);
  gradient.addColorStop(0, color + '40');
  gradient.addColorStop(1, color + '00');
  ctx.fillStyle = gradient;
  ctx.fill(area);
  const cx = x(cursor ?? end), cy = y(values[cursor] ?? tip);
  if (cursor !== undefined) {
    line(cx, top, cx, bottom, color, [4, 3]);
    tooltip.hidden = false;
    tooltip.textContent = `${curve[cursor].date}\n${format(values[cursor])}`;
    const offset = cx > w / 2 ? cx - tooltip.offsetWidth - 12 : cx + 12;
    tooltip.style.left = `${Math.max(0, Math.min(w - tooltip.offsetWidth, offset))}px`;
    tooltip.style.top = `${Math.max(0, cy - 62)}px`;
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, 2 * Math.PI);
  ctx.fillStyle = color + '24';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function inspect(k) {
  started = undefined;
  cursor = Math.min(curve.length - 1, Math.max(0, k));
  draw();
}
canvas.onpointermove = canvas.onpointerdown = e => inspect(Math.round((e.offsetX - left) / width * (curve.length - 1)));
canvas.onblur = canvas.onpointerleave = () => {
  cursor = undefined;
  tooltip.hidden = true;
  draw();
};
canvas.onkeydown = e => {
  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    inspect((cursor ?? curve.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1));
  }
};
new ResizeObserver(draw).observe(canvas);
