// Draws an Excel chart from its ChartModel: columns and bars (side by side, stacked, 100% stacked), lines, areas, any mix of
// these on one or two value axes, pies and doughnuts. Title, legend, gridlines, axis labels and data labels follow the file's
// settings. Sizes are in the slide's pixels (Excel's at 100% zoom); the caller has already scaled the canvas.

import { fillTextScaled, fontFor, measureScaled } from './fonts.ts';
import type { Ctx } from './fonts.ts';
import { formatValue } from './numfmt.ts';
import type { Axis, ChartModel, Plot, Rect, Series } from './types.ts';

const PT = 96 / 72;
const FONT = 'Calibri';

interface Text {
  font: string;
  scaleX: number;
  px: number;
}

function text(sizePt: number, bold = false): Text {
  const px = sizePt * PT;
  const f = fontFor(FONT, px, bold, false);
  return { ...f, px };
}

function put(ctx: Ctx, t: Text, s: string, x: number, y: number, align: CanvasTextAlign, color: string, baseline: CanvasTextBaseline = 'middle'): void {
  ctx.font = t.font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillStyle = color;
  fillTextScaled(ctx, s, x, y, t.scaleX);
}

function width(ctx: Ctx, t: Text, s: string): number {
  ctx.font = t.font;
  return measureScaled(ctx, s, t.scaleX);
}

export function drawChart(ctx: Ctx, chart: ChartModel, rect: Rect): void {
  ctx.save();
  if (chart.fill) {
    ctx.fillStyle = chart.fill;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }
  if (chart.border) {
    ctx.strokeStyle = chart.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
  }
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();

  const inner = { x: rect.x + 9, y: rect.y + 7, w: rect.w - 18, h: rect.h - 14 };
  if (chart.title) {
    const t = text(chart.title.size, chart.title.bold);
    const lines = chart.title.text.split('\n');
    lines.forEach((l, i) => put(ctx, t, l, rect.x + rect.w / 2, inner.y + t.px * 0.6 + i * t.px * 1.2, 'center', chart.title!.color));
    const h = lines.length * t.px * 1.2 + 6;
    inner.y += h;
    inner.h -= h;
  }

  if (!chart.plots.length) {
    const t = text(11);
    put(ctx, t, chart.unsupported.length ? `A ${chart.unsupported[0]} chart (not shown in this version)` : 'This chart has nothing to show', rect.x + rect.w / 2, rect.y + rect.h / 2, 'center', '#808080');
    ctx.restore();
    return;
  }

  const pie = chart.plots.find((p) => p.type === 'pie' || p.type === 'doughnut');
  if (chart.legend) drawLegend(ctx, chart, inner, pie ?? null);
  if (pie) drawPie(ctx, chart, pie, inner);
  else drawCartesian(ctx, chart, inner);
  ctx.restore();
}

// ------------------------------------------------------------------ legend

interface Entry {
  label: string;
  color: string;
  kind: 'box' | 'line';
  dash: boolean;
  marker?: Series['marker'];
}

function drawLegend(ctx: Ctx, chart: ChartModel, inner: Rect, pie: Plot | null): void {
  const lg = chart.legend!;
  const entries: Entry[] = [];
  if (pie) {
    const s = pie.series[0];
    s.categories.forEach((c, i) => entries.push({ label: c, color: s.points[i] ?? s.color, kind: 'box', dash: false }));
  } else {
    for (const p of chart.plots) {
      for (const s of p.series) {
        const line = p.type === 'line' || (p.type === 'area' && !s.fill);
        entries.push({ label: s.name, color: line ? (s.line?.color ?? s.color) : (s.fill ?? s.color), kind: line ? 'line' : 'box', dash: !!s.line?.dash, marker: s.marker });
      }
    }
  }
  if (!entries.length) return;
  const t = text(lg.size);
  const sw = (e: Entry): number => (e.kind === 'line' ? 20 : t.px * 0.62);
  const ew = (e: Entry): number => sw(e) + 4 + width(ctx, t, e.label);
  const rowH = t.px * 1.35;
  const swatch = (e: Entry, x: number, y: number): void => {
    if (e.kind === 'line') {
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 2;
      ctx.setLineDash(e.dash ? [4, 2] : []);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 20, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (e.marker) marker(ctx, e.marker, x + 10, y);
    } else {
      const s = t.px * 0.62;
      ctx.fillStyle = e.color;
      ctx.fillRect(x, y - s / 2, s, s);
    }
  };
  if (lg.pos === 'b' || lg.pos === 't') {
    const rows: Entry[][] = [[]];
    let rowW = 0;
    for (const e of entries) {
      const w = ew(e) + 14;
      if (rowW + w > inner.w && rows[rows.length - 1].length) {
        rows.push([]);
        rowW = 0;
      }
      rows[rows.length - 1].push(e);
      rowW += w;
    }
    const h = rows.length * rowH + 4;
    const top = lg.pos === 'b' ? inner.y + inner.h - h + 4 : inner.y;
    rows.forEach((row, ri) => {
      const total = row.reduce((s, e) => s + ew(e) + 14, -14);
      let x = inner.x + (inner.w - total) / 2;
      const y = top + ri * rowH + rowH / 2;
      for (const e of row) {
        swatch(e, x, y);
        put(ctx, t, e.label, x + sw(e) + 4, y, 'left', lg.color);
        x += ew(e) + 14;
      }
    });
    if (lg.pos === 't') inner.y += h;
    inner.h -= h;
  } else {
    const colW = Math.min(inner.w * 0.42, Math.max(...entries.map(ew)) + 8);
    const total = entries.length * rowH;
    const x = lg.pos === 'l' ? inner.x : inner.x + inner.w - colW;
    let y = lg.pos === 'tr' ? inner.y + rowH / 2 : inner.y + Math.max(0, (inner.h - total) / 2) + rowH / 2;
    for (const e of entries) {
      swatch(e, x + 4, y);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y - rowH / 2, colW, rowH);
      ctx.clip();
      put(ctx, t, e.label, x + 4 + sw(e) + 4, y, 'left', lg.color);
      ctx.restore();
      y += rowH;
    }
    if (lg.pos === 'l') inner.x += colW + 6;
    inner.w -= colW + 6;
  }
}

function marker(ctx: Ctx, m: NonNullable<Series['marker']>, x: number, y: number): void {
  const r = Math.max(2, (m.size * PT) / 2);
  ctx.beginPath();
  switch (m.symbol) {
    case 'square':
      ctx.rect(x - r, y - r, r * 2, r * 2);
      break;
    case 'diamond':
      ctx.moveTo(x, y - r * 1.2);
      ctx.lineTo(x + r * 1.2, y);
      ctx.lineTo(x, y + r * 1.2);
      ctx.lineTo(x - r * 1.2, y);
      ctx.closePath();
      break;
    case 'triangle':
      ctx.moveTo(x, y - r * 1.2);
      ctx.lineTo(x + r * 1.1, y + r * 0.8);
      ctx.lineTo(x - r * 1.1, y + r * 0.8);
      ctx.closePath();
      break;
    default:
      ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fillStyle = m.fill;
  ctx.fill();
  ctx.strokeStyle = m.line;
  ctx.lineWidth = 1;
  ctx.stroke();
}

// ------------------------------------------------------------------ pie and doughnut

function contrast(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return '#FFFFFF';
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? '#404040' : '#FFFFFF';
}

function drawPie(ctx: Ctx, chart: ChartModel, plot: Plot, area: Rect): void {
  const s = plot.series[0];
  const values = s.values.map((v) => Math.abs(v ?? 0));
  const total = values.reduce((a, b) => a + b, 0);
  if (!total) return;
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  const r = Math.max(4, (Math.min(area.w, area.h) / 2) * 0.9);
  const hole = plot.type === 'doughnut' ? (r * Math.max(10, Math.min(90, plot.holeSize))) / 100 : 0;
  let a = -Math.PI / 2 + (plot.firstSliceAngle * Math.PI) / 180;
  const t = text(s.labels ? chart.textSize : 10, s.labels?.bold ?? false);
  const labels: { x: number; y: number; text: string; color: string }[] = [];
  values.forEach((v, i) => {
    const sweep = (v / total) * Math.PI * 2;
    const fill = s.points[i] ?? s.color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, a, a + sweep);
    if (hole) ctx.arc(cx, cy, hole, a + sweep, a, true);
    else ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    if (s.labels && v > 0) {
      const parts: string[] = [];
      if (s.labels.category) parts.push(s.categories[i] ?? '');
      if (s.labels.value) parts.push(formatValue(s.labels.format ?? s.valueFormat, s.values[i] ?? 0));
      if (s.labels.percent) parts.push(formatValue('0%', v / total));
      const mid = a + sweep / 2;
      const inside = hole > 0 || v / total > 0.06;
      const rr = hole > 0 ? (r + hole) / 2 : inside ? r * 0.64 : r * 1.12;
      labels.push({ x: cx + Math.cos(mid) * rr, y: cy + Math.sin(mid) * rr, text: parts.join('; '), color: s.labels.color ?? (inside ? contrast(fill) : chart.textColor) });
    }
    a += sweep;
  });
  for (const l of labels) put(ctx, t, l.text, l.x, l.y, 'center', l.color);
}

// ------------------------------------------------------------------ columns, bars, lines, areas

interface Scale {
  lo: number;
  hi: number;
  unit: number;
  format: string;
}

/** "Nice" steps of 1, 2 or 5 times a power of ten. */
function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

export function scaleFor(dataMin: number, dataMax: number, axis: Axis | undefined, lengthPx: number, format: string): Scale {
  if (!Number.isFinite(dataMin) || !Number.isFinite(dataMax)) {
    dataMin = 0;
    dataMax = 1;
  }
  let lo = dataMin;
  let hi = dataMax;
  // like Excel: start at zero unless the numbers are bunched far from it
  if (axis?.min === undefined && lo >= 0 && lo <= hi * (5 / 6)) lo = 0;
  if (axis?.max === undefined && hi <= 0 && hi >= lo * (5 / 6)) hi = 0;
  if (axis?.min !== undefined) lo = axis.min;
  if (axis?.max !== undefined) hi = axis.max;
  if (hi <= lo) hi = lo + (Math.abs(lo) || 1);
  const ticks = Math.max(2, Math.min(10, Math.round(lengthPx / 42)));
  const unit = axis?.majorUnit ?? niceStep((hi - lo) / ticks);
  if (axis?.min === undefined) lo = Math.floor(lo / unit + 1e-9) * unit;
  if (axis?.max === undefined) hi = Math.ceil(hi / unit - 1e-9) * unit;
  if (hi <= lo) hi = lo + unit;
  return { lo, hi, unit, format };
}

function tickValues(s: Scale): number[] {
  const out: number[] = [];
  const n = Math.round((s.hi - s.lo) / s.unit);
  for (let i = 0; i <= Math.min(n, 60); i++) out.push(s.lo + i * s.unit);
  return out;
}

function drawCartesian(ctx: Ctx, chart: ChartModel, area: Rect): void {
  const plots = chart.plots.filter((p) => p.type !== 'pie' && p.type !== 'doughnut');
  const axisById = new Map(chart.axes.map((a) => [a.id, a]));
  const horizontal = plots.some((p) => p.type === 'bar' && p.dir === 'bar');
  const catAxis = axisById.get(plots[0].catAx ?? '') ?? chart.axes.find((a) => a.kind !== 'val' && !a.deleted) ?? chart.axes.find((a) => a.kind !== 'val');
  const valAxes = chart.axes.filter((a) => a.kind === 'val');
  const primary = axisById.get(plots[0].valAx ?? '') ?? valAxes.find((a) => (horizontal ? a.pos === 'b' || a.pos === 't' : a.pos === 'l')) ?? valAxes[0];
  const axisOf = (p: Plot): Axis | undefined => {
    const a = axisById.get(p.valAx ?? '');
    return a && a.kind === 'val' ? a : primary;
  };
  const secondary = plots.map(axisOf).find((a) => a && a !== primary);
  const cats = plots[0].series.reduce((best, s) => (s.categories.length > best.length ? s.categories : best), [] as string[]);
  const n = Math.max(1, cats.length, ...plots.flatMap((p) => p.series.map((s) => s.values.length)));
  const midCat = !plots.some((p) => p.type === 'bar') && (primary?.crossBetween === 'midCat' || (primary?.crossBetween === undefined && plots.every((p) => p.type === 'area')));

  // the range of numbers on each value axis, with stacking
  const ranges = new Map<Axis | undefined, { min: number; max: number; format: string; percent: boolean }>();
  for (const p of plots) {
    const ax = axisOf(p);
    const r = ranges.get(ax) ?? { min: Infinity, max: -Infinity, format: '', percent: false };
    const stacked = p.grouping === 'stacked' || p.grouping === 'percentStacked';
    if (stacked) {
      for (let i = 0; i < n; i++) {
        let pos = 0;
        let neg = 0;
        const total = p.series.reduce((s, x) => s + Math.abs(x.values[i] ?? 0), 0) || 1;
        for (const s of p.series) {
          const v = (s.values[i] ?? 0) / (p.grouping === 'percentStacked' ? total : 1);
          if (v >= 0) pos += v;
          else neg += v;
        }
        r.min = Math.min(r.min, neg, pos);
        r.max = Math.max(r.max, pos, neg);
      }
    } else {
      for (const s of p.series) for (const v of s.values) if (v !== null) {
        r.min = Math.min(r.min, v);
        r.max = Math.max(r.max, v);
      }
    }
    if (p.grouping === 'percentStacked') r.percent = true;
    if (!r.format) r.format = p.series.find((s) => s.valueFormat && s.valueFormat !== 'General')?.valueFormat ?? '';
    ranges.set(ax, r);
  }
  const fmtOf = (ax: Axis | undefined): string => {
    const r = ranges.get(ax);
    return ax?.format ?? (r?.percent ? '0%' : r?.format || 'General');
  };

  const labT = text(primary?.labelSize ?? 9);
  const catT = text(catAxis?.labelSize ?? 9);
  const lineH = Math.max(labT.px, catT.px) * 1.3;

  // first guess at the plot area, to pick tick counts; then the label widths
  const valLen = horizontal ? area.w * 0.75 : area.h * 0.8;
  const scales = new Map<Axis | undefined, Scale>();
  for (const [ax, r] of ranges) scales.set(ax, scaleFor(r.min, r.max, ax, valLen, fmtOf(ax)));
  // a step so small that two ticks read the same ("$1M", "$1M") is widened until they differ
  for (const [ax, sc] of scales) {
    for (let guard = 0; guard < 6 && ax?.majorUnit === undefined; guard++) {
      const labels = tickValues(sc).map((v) => formatValue(sc.format, v));
      if (new Set(labels).size === labels.length) break;
      const r = ranges.get(ax)!;
      scales.set(ax, (Object.assign(sc, scaleFor(r.min, r.max, { ...(ax ?? ({} as Axis)), majorUnit: niceStep(sc.unit * 1.5) }, valLen, sc.format))));
    }
  }
  const pScale = scales.get(primary) ?? scaleFor(0, 1, undefined, valLen, 'General');
  const sScale = secondary ? scales.get(secondary) : undefined;
  const labelsOf = (s: Scale): string[] => tickValues(s).map((v) => formatValue(s.format, Math.abs(v) < s.unit * 1e-9 ? 0 : v));
  const pLabels = labelsOf(pScale);
  const sLabels = sScale ? labelsOf(sScale) : [];
  const showP = !!primary && !primary.deleted;
  const showS = !!secondary && !secondary.deleted && !!sScale;
  const showCat = !!catAxis && !catAxis.deleted;

  const plot: Rect = { ...area };
  if (!horizontal) {
    const lw = showP ? Math.max(...pLabels.map((l) => width(ctx, labT, l))) + 7 : 3;
    const rw = showS ? Math.max(...sLabels.map((l) => width(ctx, labT, l))) + 7 : 6;
    const edge = midCat && showCat && cats.length ? Math.max(width(ctx, catT, cats[0]), width(ctx, catT, cats[cats.length - 1])) / 2 : 0;
    plot.x = area.x + Math.max(lw, edge);
    plot.w = area.w - Math.max(lw, edge) - Math.max(rw, edge);
    plot.y = area.y + labT.px * 0.6;
    plot.h = area.h - labT.px * 0.6 - (showCat ? lineH + 4 : 4);
  } else {
    const cw = showCat ? Math.min(area.w * 0.4, Math.max(...cats.map((c) => width(ctx, catT, c))) + 8) : 4;
    const top = showP && primary!.pos === 't';
    plot.x = area.x + cw;
    const endLabels = plots.flatMap((p) => (p.type === 'bar' && p.grouping === 'clustered' ? p.series : [])).filter((s) => s.labels?.value && !['ctr', 'inEnd', 'inBase'].includes(s.labels.pos ?? ''));
    const labelRoom = endLabels.length ? Math.max(...endLabels.flatMap((s) => s.values.map((v) => (v === null ? 0 : width(ctx, text(chart.textSize), formatValue(s.labels!.format ?? s.valueFormat, v)))))) + 8 : 0;
    plot.w = area.w - cw - Math.max(10, labelRoom, width(ctx, labT, pLabels[pLabels.length - 1] ?? '') / 2);
    plot.y = area.y + (top ? lineH + 2 : 4);
    plot.h = area.h - (top ? lineH + 2 : 4) - (showP && !top ? lineH + 2 : 4);
  }
  if (plot.w < 10 || plot.h < 10) return;

  const len = horizontal ? plot.w : plot.h;
  const at = (s: Scale, ax: Axis | undefined, v: number): number => {
    let u = (v - s.lo) / (s.hi - s.lo);
    if (ax?.reversed) u = 1 - u;
    return horizontal ? plot.x + u * len : plot.y + plot.h - u * len;
  };
  const catReversed = !!catAxis?.reversed;
  const band = (horizontal ? plot.h : plot.w) / n;
  const catCenter = (i: number): number => {
    const k = catReversed ? n - 1 - i : i;
    if (midCat) {
      const u = n > 1 ? k / (n - 1) : 0.5;
      return horizontal ? plot.y + plot.h - u * plot.h : plot.x + u * plot.w;
    }
    return horizontal ? plot.y + plot.h - (k + 0.5) * band : plot.x + (k + 0.5) * band;
  };

  // gridlines and value labels
  const drawValueAxis = (s: Scale, ax: Axis | undefined, labels: string[], side: 'l' | 'r' | 't' | 'b', grid: boolean, show: boolean): void => {
    tickValues(s).forEach((v, i) => {
      const p = at(s, ax, v);
      if (grid) {
        ctx.strokeStyle = ax?.gridColor ?? '#D9D9D9';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (horizontal) {
          ctx.moveTo(Math.round(p) + 0.5, plot.y);
          ctx.lineTo(Math.round(p) + 0.5, plot.y + plot.h);
        } else {
          ctx.moveTo(plot.x, Math.round(p) + 0.5);
          ctx.lineTo(plot.x + plot.w, Math.round(p) + 0.5);
        }
        ctx.stroke();
      }
      if (!show) return;
      const color = ax?.labelColor ?? chart.textColor;
      if (side === 'l') put(ctx, labT, labels[i], plot.x - 5, p, 'right', color);
      else if (side === 'r') put(ctx, labT, labels[i], plot.x + plot.w + 5, p, 'left', color);
      else if (side === 't') put(ctx, labT, labels[i], p, plot.y - lineH / 2 - 1, 'center', color);
      else put(ctx, labT, labels[i], p, plot.y + plot.h + lineH / 2 + 1, 'center', color);
    });
  };
  drawValueAxis(pScale, primary, pLabels, horizontal ? (primary?.pos === 't' ? 't' : 'b') : 'l', !!primary?.gridLines, showP);
  if (sScale) drawValueAxis(sScale, secondary, sLabels, horizontal ? 't' : 'r', !!secondary?.gridLines, showS);

  // the category axis line, where the value axis crosses zero (or its end)
  const zero = Math.max(pScale.lo, Math.min(pScale.hi, 0));
  if (catAxis?.lineColor) {
    ctx.strokeStyle = catAxis.lineColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const z = Math.round(at(pScale, primary, zero)) + 0.5;
    if (horizontal) {
      ctx.moveTo(z, plot.y);
      ctx.lineTo(z, plot.y + plot.h);
    } else {
      ctx.moveTo(plot.x, z);
      ctx.lineTo(plot.x + plot.w, z);
    }
    ctx.stroke();
  }

  // category labels, skipping some when they would overlap
  if (showCat) {
    const color = catAxis!.labelColor ?? chart.textColor;
    if (!horizontal) {
      const widest = Math.max(1, ...cats.map((c) => width(ctx, catT, c)));
      const step = Math.max(1, Math.ceil((widest + 6) / (midCat && n > 1 ? plot.w / (n - 1) : band)));
      cats.forEach((c, i) => {
        if (i % step) return;
        put(ctx, catT, c, catCenter(i), plot.y + plot.h + lineH / 2 + 2, 'center', color);
      });
    } else {
      const step = Math.max(1, Math.ceil((catT.px * 1.2) / band));
      const room = plot.x - area.x - 6;
      cats.forEach((c, i) => {
        if (i % step) return;
        let s = c;
        while (s.length > 1 && width(ctx, catT, s) > room) s = s.slice(0, -2) + '…';
        put(ctx, catT, s, plot.x - 6, catCenter(i), 'right', color);
      });
    }
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x - 6, plot.y - 6, plot.w + 12, plot.h + 12);
  ctx.clip();
  // areas first, then bars, then lines on top, as Excel layers them
  const order = [...plots].sort((a, b) => rank(a) - rank(b));
  const labelQueue: { x: number; y: number; text: string; color: string; align: CanvasTextAlign }[] = [];
  for (const p of order) {
    const ax = axisOf(p);
    const s = scales.get(ax) ?? pScale;
    const val = (v: number): number => at(s, ax, v);
    const base = val(Math.max(s.lo, Math.min(s.hi, 0)));
    const stacked = p.grouping === 'stacked' || p.grouping === 'percentStacked';
    const totals = Array.from({ length: n }, (_, i) => p.series.reduce((t, x) => t + Math.abs(x.values[i] ?? 0), 0) || 1);
    const norm = (v: number, i: number): number => (p.grouping === 'percentStacked' ? v / totals[i] : v);
    const lt = text(chart.textSize);

    if (p.type === 'bar') {
      const k = stacked ? 1 : p.series.length;
      const ov = stacked ? 1 : Math.max(-1, Math.min(1, p.overlap / 100));
      const gap = Math.max(0, p.gapWidth / 100);
      const bw = band / (k - (k - 1) * ov + gap);
      const groupW = k * bw - (k - 1) * ov * bw;
      const posAcc = new Array(n).fill(0);
      const negAcc = new Array(n).fill(0);
      p.series.forEach((ser, j) => {
        for (let i = 0; i < n; i++) {
          const raw = ser.values[i];
          if (raw === null || raw === undefined) continue;
          const v = norm(raw, i);
          let from = 0;
          let to = v;
          if (stacked) {
            from = v >= 0 ? posAcc[i] : negAcc[i];
            to = from + v;
            if (v >= 0) posAcc[i] = to;
            else negAcc[i] = to;
          }
          const startBand = catCenter(i) - groupW / 2 + (stacked ? 0 : j * bw * (1 - ov));
          const a = stacked ? val(from) : base;
          const b = val(to);
          ctx.fillStyle = ser.points[i] ?? ser.fill ?? ser.color;
          let r: Rect;
          if (horizontal) {
            // bars lie down: the first series is at the bottom of its group, as in Excel
            const y = catCenter(i) + groupW / 2 - (stacked ? 0 : j * bw * (1 - ov)) - bw;
            r = { x: Math.min(a, b), y, w: Math.abs(b - a), h: bw };
          } else {
            r = { x: startBand, y: Math.min(a, b), w: bw, h: Math.abs(b - a) };
          }
          ctx.fillRect(r.x, r.y, r.w, r.h);
          if (ser.line && !ser.line.none) {
            ctx.strokeStyle = ser.line.color;
            ctx.lineWidth = Math.max(0.5, ser.line.width * PT);
            ctx.strokeRect(r.x, r.y, r.w, r.h);
          }
          if (ser.labels && (ser.labels.value || ser.labels.percent || ser.labels.category)) {
            const textValue = ser.labels.percent && p.grouping === 'percentStacked' ? formatValue('0%', v) : formatValue(ser.labels.format ?? ser.valueFormat, raw);
            const label = ser.labels.category ? `${ser.categories[i] ?? ''}${ser.labels.value ? '; ' + textValue : ''}` : textValue;
            const inside = stacked || ser.labels.pos === 'ctr' || ser.labels.pos === 'inEnd' || ser.labels.pos === 'inBase';
            const color = ser.labels.color ?? (inside ? contrast(ser.points[i] ?? ser.fill ?? ser.color) : chart.textColor);
            if (horizontal) {
              const end = raw >= 0 ? r.x + r.w : r.x;
              if (inside) labelQueue.push({ x: r.x + r.w / 2, y: r.y + r.h / 2, text: label, color, align: 'center' });
              else labelQueue.push({ x: end + (raw >= 0 ? 4 : -4), y: r.y + r.h / 2, text: label, color, align: raw >= 0 ? 'left' : 'right' });
            } else {
              const end = raw >= 0 ? r.y : r.y + r.h;
              if (inside) labelQueue.push({ x: r.x + r.w / 2, y: r.y + r.h / 2, text: label, color, align: 'center' });
              else labelQueue.push({ x: r.x + r.w / 2, y: end + (raw >= 0 ? -lt.px * 0.7 : lt.px * 0.7), text: label, color, align: 'center' });
            }
          }
        }
      });
    } else {
      // lines and areas
      const acc = new Array(n).fill(0);
      p.series.forEach((ser) => {
        const pts: ({ x: number; y: number; y0: number } | null)[] = [];
        for (let i = 0; i < n; i++) {
          const raw = ser.values[i];
          if (raw === null || raw === undefined) {
            pts.push(p.type === 'area' ? { x: catCenter(i), y: stacked ? val(acc[i]) : base, y0: stacked ? val(acc[i]) : base } : null);
            continue;
          }
          const v = norm(raw, i);
          const from = stacked ? acc[i] : 0;
          const to = from + v;
          if (stacked) acc[i] = to;
          const c = catCenter(i);
          pts.push(horizontal ? { x: val(to), y: c, y0: stacked ? val(from) : base } : { x: c, y: val(to), y0: stacked ? val(from) : base });
        }
        if (p.type === 'area') {
          const valid = pts.filter((q): q is { x: number; y: number; y0: number } => !!q);
          if (valid.length < 2) return;
          ctx.beginPath();
          valid.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
          for (let i = valid.length - 1; i >= 0; i--) ctx.lineTo(horizontal ? valid[i].y0 : valid[i].x, horizontal ? valid[i].y : valid[i].y0);
          ctx.closePath();
          if (ser.fill) {
            ctx.fillStyle = ser.fill;
            ctx.fill();
          }
          if (ser.line && !ser.line.none) {
            ctx.strokeStyle = ser.line.color;
            ctx.lineWidth = Math.max(0.75, ser.line.width * PT);
            ctx.setLineDash(ser.line.dash ? [6, 4] : []);
            ctx.beginPath();
            valid.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
            ctx.stroke();
            ctx.setLineDash([]);
          }
          return;
        }
        if (ser.line && !ser.line.none) {
          ctx.strokeStyle = ser.line.color;
          ctx.lineWidth = Math.max(0.75, ser.line.width * PT);
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.setLineDash(ser.line.dash ? [ser.line.width * PT * 3, ser.line.width * PT * 2] : []);
          ctx.beginPath();
          let open = false;
          pts.forEach((q, i) => {
            if (!q) {
              open = false;
              return;
            }
            if (!open) {
              ctx.moveTo(q.x, q.y);
              open = true;
            } else if (ser.smooth) {
              const p0 = pts[i - 2] ?? pts[i - 1]!;
              const p1 = pts[i - 1]!;
              const p2 = q;
              const p3 = pts[i + 1] ?? q;
              ctx.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
            } else {
              ctx.lineTo(q.x, q.y);
            }
          });
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (ser.marker) for (const q of pts) if (q) marker(ctx, ser.marker, q.x, q.y);
        if (ser.labels?.value) {
          pts.forEach((q, i) => {
            if (!q || ser.values[i] === null) return;
            labelQueue.push({ x: q.x, y: q.y - lt.px * 0.9, text: formatValue(ser.labels!.format ?? ser.valueFormat, ser.values[i]!), color: ser.labels!.color ?? chart.textColor, align: 'center' });
          });
        }
      });
    }
  }
  ctx.restore();
  const lt = text(chart.textSize);
  for (const l of labelQueue) put(ctx, lt, l.text, l.x, l.y, l.align, l.color);
}

function rank(p: Plot): number {
  return p.type === 'area' ? 0 : p.type === 'bar' ? 1 : 2;
}
