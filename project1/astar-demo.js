const colors = {
  paper: "#ffffff",
  rule: "#ece8e2",
  wall: "#3a3631",
  explored: "#fde6d6",
  frontier: "#f7b48a",
  path: "#f26b1d",
  ink: "#1c1a17",
  ember: "#b5470b",
};

const canvas = document.getElementById("astar-canvas");
const scrub = document.getElementById("astar-scrub");
const replay = document.getElementById("astar-replay");
const counter = document.getElementById("astar-count");
const context = canvas.getContext("2d");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const run = await (await fetch("astar-run.json")).json();
const total = run.explored.length + run.path.length;
scrub.max = String(total);

let cell = 1;
let shown = 0;
let playing = false;

function resize() {
  const ratio = devicePixelRatio || 1;
  const width = canvas.clientWidth;
  cell = width / run.width;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(cell * run.height * ratio);
  canvas.style.height = `${cell * run.height}px`;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  draw(shown);
}

function toScreen(x, y) {
  return [x * cell, (run.height - 1 - y) * cell];
}

function fillCell(x, y, color) {
  const [left, top] = toScreen(x, y);
  context.fillStyle = color;
  context.fillRect(left, top, cell, cell);
}

function center(x, y) {
  const [left, top] = toScreen(x, y);
  return [left + cell / 2, top + cell / 2];
}

function draw(step) {
  context.fillStyle = colors.paper;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const expandedCount = Math.min(step, run.explored.length);
  for (let i = 0; i < expandedCount; i += 1) {
    const [x, y] = run.explored[i];
    fillCell(x, y, expandedCount - i <= 12 && step < run.explored.length ? colors.frontier : colors.explored);
  }
  run.walls.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === "1") fillCell(x, y, colors.wall);
    }
  });
  context.strokeStyle = colors.rule;
  context.lineWidth = 1;
  context.beginPath();
  for (let x = 0; x <= run.width; x += 1) {
    context.moveTo(x * cell, 0);
    context.lineTo(x * cell, run.height * cell);
  }
  for (let y = 0; y <= run.height; y += 1) {
    context.moveTo(0, y * cell);
    context.lineTo(run.width * cell, y * cell);
  }
  context.stroke();
  const pathCount = Math.max(0, step - run.explored.length);
  if (pathCount > 1) {
    context.strokeStyle = colors.path;
    context.lineWidth = Math.max(3, cell * 0.38);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    run.path.slice(0, pathCount).forEach(([x, y], i) => {
      const [cx, cy] = center(x, y);
      if (i === 0) context.moveTo(cx, cy);
      else context.lineTo(cx, cy);
    });
    context.stroke();
  }
  marker(run.start, colors.ink);
  marker(run.goal, colors.ember);
  const expanded = Math.min(step, run.explored.length);
  counter.textContent = pathCount > 0
    ? `Expanded ${expanded} cells. Path: ${run.path.length - 1} moves.`
    : `Expanded ${expanded} of ${run.explored.length} cells`;
  scrub.value = String(step);
}

function marker([x, y], color) {
  const [cx, cy] = center(x, y);
  context.fillStyle = color;
  context.beginPath();
  context.arc(cx, cy, cell * 0.55, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = colors.paper;
  context.lineWidth = 2;
  context.stroke();
}

function play() {
  if (playing) return;
  playing = true;
  if (shown >= total) shown = 0;
  const tick = () => {
    if (!playing) return;
    shown = Math.min(total, shown + (shown < run.explored.length ? 3 : 2));
    draw(shown);
    if (shown < total) requestAnimationFrame(tick);
    else playing = false;
  };
  requestAnimationFrame(tick);
}

scrub.addEventListener("input", () => {
  playing = false;
  shown = Number(scrub.value);
  draw(shown);
});

replay.addEventListener("click", () => {
  playing = false;
  shown = 0;
  play();
});

new ResizeObserver(resize).observe(canvas);

if (reduceMotion) {
  shown = total;
  draw(shown);
} else {
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      play();
    }
  }, { threshold: 0.4 });
  observer.observe(canvas);
}
