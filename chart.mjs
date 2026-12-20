import { money, percent } from './plan.mjs';

const canvas = document.querySelector('#line');
const tooltip = document.querySelector('#tooltip');
const ctx = canvas.getContext('2d');
let curve, field, principal, cursor, left, width;

export function plot(result, series, amount) {
  curve = result.curve;
  field = series;
  principal = amount;
  cursor = undefined;
  tooltip.hidden = true;
  draw();
}

function draw() {
  if (!curve || !canvas.clientWidth) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  ctx.scale(ratio, ratio);
  ctx.font = '12px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  const base = field === 'value' ? principal : 0;
  const red = field === 'dd';
  const ink = red ? '#db685b' : '#009a80';
  const format = n => field === 'value' ? `¥${money(n)}` : percent(n);
  const values = curve.map(r => r[field]);
  const min = Math.min(...values, base), max = Math.max(...values, base);
  const span = Math.max(max - min, base * 1e-6, 0.0001);
  const raw = span / 5;
  const scale = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * scale >= raw) * scale;
  const low = Math.floor((min - span * 0.025) / step);
  const high = red ? 0 : Math.ceil((max + span * 0.025) / step);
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
  ctx.fillStyle = '#7e8c98';
  ctx.textAlign = 'right';
  for (let k = low; k <= high; k++) {
    const pos = y(k * step);
    ctx.fillText(tick(k * step), left - 12, pos);
    line(left, pos, left + width, pos, '#e4ebee', [3, 4]);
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
  if (!red) line(left, y(base), left + width, y(base), '#9caeb7', [6, 5]);
  const area = new Path2D();
  values.forEach((v, k) => k ? area.lineTo(x(k), y(v)) : area.moveTo(x(k), y(v)));
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.35;
  ctx.lineJoin = 'round';
  ctx.stroke(area);
  area.lineTo(x(values.length - 1), bottom);
  area.lineTo(left, bottom);
  area.closePath();
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, ink + '3b');
  gradient.addColorStop(1, ink + '02');
  ctx.fillStyle = gradient;
  ctx.fill(area);
  const k = cursor ?? values.length - 1, cx = x(k), cy = y(values[k]);
  if (cursor !== undefined) {
    line(cx, top, cx, bottom, ink, [4, 3]);
    tooltip.hidden = false;
    tooltip.textContent = `${curve[k].date}\n${format(values[k])}`;
    tooltip.style.left = `${cx + (cx > w / 2 ? -tooltip.offsetWidth - 12 : 12)}px`;
    tooltip.style.top = `${Math.max(0, cy - 62)}px`;
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, 2 * Math.PI);
  ctx.fillStyle = ink + '27';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, 2 * Math.PI);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function inspect(k) {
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
