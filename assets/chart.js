const svgNs = "http://www.w3.org/2000/svg";

export const series = ["#e8620f", "#1f68b0", "#2e8a4a", "#9b4a8f"];

function el(name, attributes = {}, parent = null) {
  const node = document.createElementNS(svgNs, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (parent) parent.appendChild(node);
  return node;
}

function niceTicks(min, max, count) {
  const span = max - min;
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => span / s <= count) ?? 10 * power;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

function formatTick(value, log) {
  if (log) return value >= 1 ? String(value) : value.toExponential(0).replace("e-", "e−");
  return String(Number(value.toFixed(3))).replace("-", "−");
}

export function lineChart(host, options) {
  host.replaceChildren();
  const width = options.width ?? 720;
  const height = options.height ?? 300;
  const margin = { top: 16, right: options.labelRoom ?? 92, bottom: 44, left: 56 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const log = Boolean(options.y.log);
  const yMin = log ? Math.log10(options.y.min) : options.y.min;
  const yMax = log ? Math.log10(options.y.max) : options.y.max;
  const toX = (x) => margin.left + ((x - options.x.min) / (options.x.max - options.x.min)) * plotWidth;
  const toY = (y) => {
    const v = log ? Math.log10(Math.max(y, options.y.min)) : y;
    const clamped = Math.min(yMax, Math.max(yMin, v));
    return margin.top + (1 - (clamped - yMin) / (yMax - yMin)) * plotHeight;
  };

  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": options.label }, host);
  const grid = el("g", {}, svg);
  const yTicks = log
    ? Array.from({ length: Math.round(yMax - yMin) + 1 }, (_, i) => 10 ** (yMin + i))
    : niceTicks(options.y.min, options.y.max, 5);
  for (const tick of yTicks) {
    const y = toY(tick);
    el("line", { x1: margin.left, x2: margin.left + plotWidth, y1: y, y2: y, stroke: "#ece8e2", "stroke-width": 1 }, grid);
    const text = el("text", { x: margin.left - 8, y, "text-anchor": "end", "dominant-baseline": "central", "font-size": 12, fill: "#6b655d" }, grid);
    text.textContent = formatTick(tick, log);
  }
  for (const tick of niceTicks(options.x.min, options.x.max, 6)) {
    const x = toX(tick);
    const text = el("text", { x, y: margin.top + plotHeight + 18, "text-anchor": "middle", "font-size": 12, fill: "#6b655d" }, grid);
    text.textContent = formatTick(tick, false);
  }
  el("line", { x1: margin.left, x2: margin.left + plotWidth, y1: margin.top + plotHeight, y2: margin.top + plotHeight, stroke: "#6b655d", "stroke-width": 1 }, grid);
  const xLabel = el("text", { x: margin.left + plotWidth / 2, y: height - 6, "text-anchor": "middle", "font-size": 13, fill: "#6b655d" }, grid);
  xLabel.textContent = options.x.label;
  const yLabel = el("text", { x: 14, y: margin.top + plotHeight / 2, "text-anchor": "middle", "font-size": 13, fill: "#6b655d", transform: `rotate(-90 14 ${margin.top + plotHeight / 2})` }, grid);
  yLabel.textContent = options.y.label;

  for (const ref of options.references ?? []) {
    const y = toY(ref.y);
    el("line", { x1: margin.left, x2: margin.left + plotWidth, y1: y, y2: y, stroke: ref.color ?? "#1c1a17", "stroke-width": 1.5, "stroke-dasharray": "5 5" }, svg);
    if (ref.label) {
      const text = el("text", { x: margin.left + plotWidth + 8, y, "dominant-baseline": "central", "font-size": 12, fill: "#6b655d" }, svg);
      text.textContent = ref.label;
    }
  }

  const lines = el("g", { fill: "none", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
  const labels = options.series.map((s) => {
    const d = s.points.map(([x, y], i) => `${i ? "L" : "M"}${toX(x).toFixed(1)} ${toY(y).toFixed(1)}`).join("");
    el("path", { d, stroke: s.color, "stroke-dasharray": s.dash ?? "none" }, lines);
    const [lastX, lastY] = s.points[s.points.length - 1];
    return { name: s.name, x: Math.min(toX(lastX), margin.left + plotWidth) + 8, y: toY(lastY) };
  });
  const gap = 16;
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i += 1) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + gap);
  const overflow = labels.length ? labels[labels.length - 1].y - (margin.top + plotHeight) : 0;
  if (overflow > 0) {
    labels[labels.length - 1].y -= overflow;
    for (let i = labels.length - 2; i >= 0; i -= 1) labels[i].y = Math.min(labels[i].y, labels[i + 1].y - gap);
  }
  for (const label of labels) {
    const tag = el("text", { x: label.x, y: label.y, "dominant-baseline": "central", "font-size": 13, fill: "#1c1a17" }, svg);
    tag.textContent = label.name;
  }

  const cross = el("line", { y1: margin.top, y2: margin.top + plotHeight, stroke: "#1c1a17", "stroke-width": 1, opacity: 0 }, svg);
  const dots = options.series.map((s) => el("circle", { r: 4.5, fill: s.color, stroke: "#ffffff", "stroke-width": 2, opacity: 0 }, svg));
  const tip = document.createElement("div");
  tip.className = "chart-tip";
  tip.hidden = true;
  host.appendChild(tip);
  const hit = el("rect", { x: margin.left, y: margin.top, width: plotWidth, height: plotHeight, fill: "transparent" }, svg);

  function show(event) {
    const box = svg.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * width;
    const xValue = options.x.min + ((px - margin.left) / plotWidth) * (options.x.max - options.x.min);
    const rows = [];
    options.series.forEach((s, i) => {
      let best = s.points[0];
      for (const p of s.points) if (Math.abs(p[0] - xValue) < Math.abs(best[0] - xValue)) best = p;
      dots[i].setAttribute("cx", toX(best[0]));
      dots[i].setAttribute("cy", toY(best[1]));
      dots[i].setAttribute("opacity", 1);
      rows.push([s, best]);
    });
    const x = toX(rows[0][1][0]);
    cross.setAttribute("x1", x);
    cross.setAttribute("x2", x);
    cross.setAttribute("opacity", 0.35);
    tip.replaceChildren();
    const head = document.createElement("div");
    head.className = "chart-tip-head";
    head.textContent = `${options.x.label}: ${options.x.format ? options.x.format(rows[0][1][0]) : rows[0][1][0]}`;
    tip.appendChild(head);
    for (const [s, p] of rows) {
      const row = document.createElement("div");
      const swatch = document.createElement("span");
      swatch.className = "line-swatch";
      swatch.style.background = s.color;
      const name = document.createElement("span");
      name.textContent = s.name;
      const value = document.createElement("strong");
      value.textContent = options.y.format ? options.y.format(p[1]) : p[1].toFixed(3);
      row.append(swatch, name, value);
      tip.appendChild(row);
    }
    tip.hidden = false;
    const hostBox = host.getBoundingClientRect();
    const left = (x / width) * box.width + (box.left - hostBox.left);
    tip.style.left = `${Math.min(left + 14, hostBox.width - tip.offsetWidth - 4)}px`;
    tip.style.top = `${(margin.top / height) * box.height + (box.top - hostBox.top)}px`;
  }

  function hide() {
    cross.setAttribute("opacity", 0);
    dots.forEach((dot) => dot.setAttribute("opacity", 0));
    tip.hidden = true;
  }

  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerleave", hide);
  return { svg, toX, toY };
}
