import { lineChart, series } from "../assets/chart.js";

const run = await (await fetch("pendularm-run.json")).json();
const canvas = document.getElementById("arm-canvas");
const context = canvas.getContext("2d");
const chartHost = document.getElementById("arm-chart");
const tabs = [...document.querySelectorAll("[data-run]")];
const note = document.getElementById("arm-note");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const lengths = run.params.lengths;

const notes = {
  freeSwing: "No control. The arm starts level and falls under gravity, and the two links whip around each other.",
  pdOnly: `PD control, no integral term. The arm stops short of the target and stays there: ${run.pdOnly.at(-1)[1][0].toFixed(3)} rad instead of ${run.target[0]} rad.`,
  pid: `PID control. The integral term builds up until it cancels gravity, and the arm settles at ${run.pid.at(-1)[1][0].toFixed(3)} rad.`,
};

let current = "freeSwing";
let chart = null;
let cursor = null;
let started = performance.now();

function resize() {
  const ratio = devicePixelRatio || 1;
  const size = canvas.clientWidth;
  canvas.width = Math.round(size * ratio);
  canvas.height = Math.round(size * ratio);
  canvas.style.height = `${size}px`;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function sampleAt(samples, t) {
  let low = 0;
  let high = samples.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (samples[mid][0] <= t) low = mid;
    else high = mid;
  }
  return samples[low];
}

function joints(q) {
  const points = [[0, 0]];
  let angle = 0;
  q.forEach((qi, i) => {
    angle += qi;
    const [x, y] = points[points.length - 1];
    points.push([x + lengths[i] * Math.cos(angle), y + lengths[i] * Math.sin(angle)]);
  });
  return points;
}

function drawArm(q, target) {
  const size = canvas.clientWidth;
  const reach = lengths.reduce((a, b) => a + b, 0);
  const scale = (size * 0.45) / reach;
  const toScreen = ([x, y]) => [size / 2 + x * scale, size / 2 - y * scale];
  context.clearRect(0, 0, size, size);
  context.strokeStyle = "#e4dfd8";
  context.lineWidth = 1;
  context.beginPath();
  context.arc(size / 2, size / 2, reach * scale, 0, Math.PI * 2);
  context.stroke();
  if (target) {
    context.setLineDash([6, 6]);
    context.strokeStyle = "#6b655d";
    context.lineWidth = 2;
    context.beginPath();
    joints(target).map(toScreen).forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
    context.stroke();
    context.setLineDash([]);
  }
  context.fillStyle = "#1c1a17";
  context.fillRect(size / 2 - 22, size / 2 - 2, 44, 4);
  const points = joints(q).map(toScreen);
  context.strokeStyle = "#1c1a17";
  context.lineWidth = Math.max(6, size * 0.022);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.stroke();
  points.forEach(([x, y], i) => {
    context.fillStyle = i === points.length - 1 ? "#f26b1d" : "#ffffff";
    context.strokeStyle = "#1c1a17";
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(x, y, i === 0 ? 9 : 7, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  });
}

function buildChart() {
  const samples = run[current];
  const target = current === "freeSwing" ? null : run.target;
  chart = lineChart(chartHost, {
    label: "Joint angles over time for the selected run",
    width: 520,
    height: 420,
    labelRoom: 104,
    x: { min: 0, max: 6, label: "Time (s)", format: (v) => v.toFixed(2) },
    y: current === "freeSwing" ? { min: -4, max: 4, label: "Angle (rad)" } : { min: -1, max: 1.6, label: "Angle (rad)" },
    references: target ? [{ y: target[0] }, { y: target[1] }] : [],
    series: [0, 1].map((j) => ({
      name: `joint ${j + 1}`,
      color: series[j],
      points: samples.map((s) => [s[0], s[1][j]]),
    })),
  });
  cursor = document.createElementNS("http://www.w3.org/2000/svg", "line");
  cursor.setAttribute("stroke", "#b5470b");
  cursor.setAttribute("stroke-width", "1.5");
  cursor.setAttribute("y1", "16");
  cursor.setAttribute("y2", "376");
  chart.svg.appendChild(cursor);
}

function frame(now) {
  const samples = run[current];
  const duration = samples.at(-1)[0];
  const t = reduceMotion ? duration : ((now - started) / 1000) % (duration + 1.5);
  const sample = sampleAt(samples, Math.min(t, duration));
  drawArm(sample[1], current === "freeSwing" ? null : run.target);
  const x = chart.toX(Math.min(t, duration));
  cursor.setAttribute("x1", x);
  cursor.setAttribute("x2", x);
  if (!reduceMotion) requestAnimationFrame(frame);
}

function select(name) {
  current = name;
  tabs.forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.run === name)));
  note.textContent = notes[name];
  buildChart();
  started = performance.now();
  if (reduceMotion) frame(performance.now());
}

tabs.forEach((tab) => tab.addEventListener("click", () => select(tab.dataset.run)));
new ResizeObserver(() => {
  resize();
  if (reduceMotion) frame(performance.now());
}).observe(canvas);
resize();
select("freeSwing");
if (!reduceMotion) requestAnimationFrame(frame);

const setup = run.integratorSetup;
const order = [["rk4", "RK4"], ["verlet", "Velocity Verlet"], ["midpoint", "Midpoint"], ["euler", "Euler"]];
lineChart(document.getElementById("integrator-chart"), {
  label: "Error of each integrator against the exact solution sin(t), on a log scale",
  width: 720,
  height: 320,
  labelRoom: 130,
  x: { min: 0, max: setup.dt * setup.steps, label: "Time (s)", format: (v) => v.toFixed(1) },
  y: { min: 1e-5, max: 10, log: true, label: "Error (m)", format: (v) => v.toExponential(2) },
  series: order.map(([key, name], i) => ({
    name,
    color: series[i],
    points: run.integrators[key].map((x, k) => [k * setup.dt, Math.abs(x - Math.sin(k * setup.dt))]),
  })),
});

const body = document.getElementById("integrator-table");
for (let k = 0; k <= setup.steps; k += 10) {
  const row = document.createElement("tr");
  const t = k * setup.dt;
  const cells = [t.toFixed(1), Math.sin(t).toFixed(4), ...order.map(([key]) => run.integrators[key][k].toFixed(4))];
  cells.forEach((value, i) => {
    const cell = document.createElement("td");
    cell.className = i ? "num" : "";
    cell.textContent = value;
    row.appendChild(cell);
  });
  body.appendChild(row);
}
