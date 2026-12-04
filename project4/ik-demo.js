import { lineChart, series } from "../assets/chart.js";

const run = await (await fetch("ik-run.json")).json();
const canvas = document.getElementById("ik-canvas");
const context = canvas.getContext("2d");
const chartHost = document.getElementById("ik-chart");
const sceneButtons = [...document.querySelectorAll("[data-scene]")];
const methodButtons = [...document.querySelectorAll("[data-method]")];
const note = document.getElementById("ik-note");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const methods = {
  dls: { name: "Damped least squares", color: series[0] },
  transpose: { name: "Jacobian transpose", color: series[1] },
  pinv: { name: "Pseudoinverse", color: series[3] },
};

const notes = {
  reach: {
    dls: "Damping keeps each step short and steady. It ends within 0.3 mm of the target.",
    transpose: "The transpose only needs a matrix product. It closes most of the gap in the first step, then creeps: after 80 steps it is still 3.8 mm away.",
    pinv: "The pseudoinverse heads straight for the target and ends within 0.2 mm.",
  },
  edge: {
    dls: "The target is out of reach. Damping keeps the joints calm while the arm points straight at it.",
    transpose: "The transpose stretches the arm toward the target and settles 0.258 m short, about as close as the arm can get.",
    pinv: "Near the straight-arm singularity the pseudoinverse takes huge steps and the joints thrash, swinging up to 2.48 rad.",
  },
};

let scene = "reach";
let method = "dls";
let started = performance.now();

function resize() {
  const ratio = devicePixelRatio || 1;
  const size = canvas.clientWidth;
  canvas.width = Math.round(size * ratio);
  canvas.height = Math.round(size * ratio);
  canvas.style.height = `${size}px`;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function joints(q) {
  const points = [[0, 0]];
  let angle = 0;
  q.forEach((qi, i) => {
    angle += qi;
    const [x, y] = points[points.length - 1];
    points.push([x + run.lengths[i] * Math.cos(angle), y + run.lengths[i] * Math.sin(angle)]);
  });
  return points;
}

function draw(step) {
  const data = run.scenes[scene];
  const trace = data.runs[method].q;
  const size = canvas.clientWidth;
  const reach = run.lengths.reduce((a, b) => a + b, 0);
  const scale = (size * 0.4) / reach;
  const origin = [size * 0.3, size * 0.62];
  const toScreen = ([x, y]) => [origin[0] + x * scale, origin[1] - y * scale];
  context.clearRect(0, 0, size, size);
  context.strokeStyle = "#e4dfd8";
  context.setLineDash([4, 6]);
  context.lineWidth = 1.5;
  context.beginPath();
  context.arc(origin[0], origin[1], reach * scale, 0, Math.PI * 2);
  context.stroke();
  context.setLineDash([]);
  const path = trace.slice(0, step + 1).map((q) => toScreen(joints(q).at(-1)));
  context.strokeStyle = methods[method].color;
  context.lineWidth = 2;
  context.beginPath();
  path.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.stroke();
  const [tx, ty] = toScreen(data.target);
  context.strokeStyle = "#1c1a17";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(tx - 9, ty);
  context.lineTo(tx + 9, ty);
  context.moveTo(tx, ty - 9);
  context.lineTo(tx, ty + 9);
  context.stroke();
  context.beginPath();
  context.arc(tx, ty, 13, 0, Math.PI * 2);
  context.stroke();
  const points = joints(trace[step]).map(toScreen);
  context.strokeStyle = "#1c1a17";
  context.lineWidth = Math.max(6, size * 0.02);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.stroke();
  points.forEach(([x, y], i) => {
    context.fillStyle = i === points.length - 1 ? "#f26b1d" : "#ffffff";
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(x, y, i === 0 ? 9 : 6.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  });
  context.fillStyle = "#1c1a17";
  context.fillRect(origin[0] - 24, origin[1] + 9, 48, 4);
  context.fillStyle = "#6b655d";
  context.font = "14px 'Source Sans 3', sans-serif";
  context.fillText(`Step ${step} of ${trace.length - 1}`, 14, 24);
}

function buildChart() {
  const data = run.scenes[scene];
  lineChart(chartHost, {
    label: "Distance from the gripper to the target at each step, for all three methods",
    width: 520,
    height: 420,
    labelRoom: 150,
    x: { min: 0, max: 80, label: "Step", format: (v) => String(v) },
    y: scene === "reach"
      ? { min: 1e-4, max: 1, log: true, label: "Distance to target (m)", format: (v) => v.toExponential(2) }
      : { min: 0, max: 1.8, label: "Distance to target (m)", format: (v) => v.toFixed(3) },
    series: Object.entries(methods).map(([key, m]) => ({
      name: m.name,
      color: m.color,
      points: data.runs[key].error.map((e, i) => [i, e]),
    })),
  });
}

function frame(now) {
  const trace = run.scenes[scene].runs[method].q;
  const total = trace.length - 1;
  const step = reduceMotion ? total : Math.min(total, Math.floor((Math.max(0, now - started) / 1000) * 20) % (total + 30));
  draw(Math.min(step, total));
  if (!reduceMotion) requestAnimationFrame(frame);
}

function update() {
  sceneButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.scene === scene)));
  methodButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.method === method)));
  note.textContent = notes[scene][method];
  started = performance.now();
  if (reduceMotion) frame(performance.now());
}

sceneButtons.forEach((b) => b.addEventListener("click", () => {
  scene = b.dataset.scene;
  buildChart();
  update();
}));
methodButtons.forEach((b) => b.addEventListener("click", () => {
  method = b.dataset.method;
  update();
}));

new ResizeObserver(() => {
  resize();
  if (reduceMotion) frame(performance.now());
}).observe(canvas);
resize();
buildChart();
update();
if (!reduceMotion) requestAnimationFrame(frame);
