import { series } from "../assets/chart.js";

const colors = {
  startTree: series[1],
  goalTree: series[2],
  path: "#f26b1d",
  obstacle: "#e4dfd8",
  obstacleEdge: "#cfc7bc",
  blocked: "#ddd6cc",
  ink: "#1c1a17",
  ember: "#b5470b",
  paper: "#ffffff",
};
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function setupCanvas(canvas, aspect) {
  const context = canvas.getContext("2d");
  const fit = () => {
    const ratio = devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = width * aspect;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.height = `${height}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { width, height };
  };
  return { context, fit };
}

function drawTree(context, vertices, limit, color, toScreen) {
  context.strokeStyle = color;
  context.lineWidth = 1.5;
  context.beginPath();
  for (const v of vertices) {
    if (v.order > limit || v.parent === null) continue;
    const [x0, y0] = toScreen(vertices[v.parent].p);
    const [x1, y1] = toScreen(v.p);
    context.moveTo(x0, y0);
    context.lineTo(x1, y1);
  }
  context.stroke();
  context.fillStyle = color;
  for (const v of vertices) {
    if (v.order > limit) continue;
    const [x, y] = toScreen(v.p);
    context.beginPath();
    context.arc(x, y, 2.5, 0, Math.PI * 2);
    context.fill();
  }
}

function drawPath(context, points, toScreen, width) {
  context.strokeStyle = colors.path;
  context.lineWidth = width;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  points.forEach((p, i) => {
    const [x, y] = toScreen(p);
    if (i) context.lineTo(x, y);
    else context.moveTo(x, y);
  });
  context.stroke();
}

function dot(context, [x, y], color, radius) {
  context.fillStyle = color;
  context.strokeStyle = colors.paper;
  context.lineWidth = 2;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
  context.stroke();
}

function maxOrder(trees) {
  return Math.max(...trees.start.map((v) => v.order), ...trees.goal.map((v) => v.order));
}

async function planar() {
  const run = await (await fetch("rrt_connect_2d.json")).json();
  const canvas = document.getElementById("plane-canvas");
  const scrub = document.getElementById("plane-scrub");
  const counter = document.getElementById("plane-count");
  const world = run.world;
  const spanX = world.boundary.max[0] - world.boundary.min[0];
  const spanY = world.boundary.max[1] - world.boundary.min[1];
  const { context, fit } = setupCanvas(canvas, spanY / spanX);
  const last = maxOrder(run.trees);
  const total = last + 20;
  scrub.max = String(total);
  let shown = 0;
  let size = fit();
  let timer = null;

  function draw() {
    const scale = size.width / spanX;
    const toScreen = ([x, y]) => [(x - world.boundary.min[0]) * scale, size.height - (y - world.boundary.min[1]) * scale];
    context.fillStyle = colors.paper;
    context.fillRect(0, 0, size.width, size.height);
    for (const o of world.obstacles) {
      const [x, y] = toScreen(o.center);
      context.fillStyle = colors.obstacle;
      context.strokeStyle = colors.obstacleEdge;
      context.lineWidth = 1;
      context.beginPath();
      context.arc(x, y, o.radius * scale, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
    drawTree(context, run.trees.start, shown, colors.startTree, toScreen);
    drawTree(context, run.trees.goal, shown, colors.goalTree, toScreen);
    if (shown > last) drawPath(context, run.path, toScreen, 4);
    dot(context, toScreen(world.start), colors.ink, 8);
    dot(context, toScreen(world.goal), colors.ember, 8);
    const grown = run.trees.start.filter((v) => v.order <= shown).length + run.trees.goal.filter((v) => v.order <= shown).length;
    counter.textContent = shown > last
      ? `Trees met after ${run.iterations} iterations. Path: ${run.path.length} points.`
      : `${grown} vertices in the two trees`;
    scrub.value = String(shown);
  }

  function play() {
    clearInterval(timer);
    shown = 0;
    timer = setInterval(() => {
      shown += 1;
      draw();
      if (shown >= total) clearInterval(timer);
    }, 45);
  }

  scrub.addEventListener("input", () => {
    clearInterval(timer);
    shown = Number(scrub.value);
    draw();
  });
  document.getElementById("plane-replay").addEventListener("click", play);
  new ResizeObserver(() => {
    size = fit();
    draw();
  }).observe(canvas);
  if (reduceMotion) {
    shown = total;
    draw();
  } else {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        play();
      }
    }, { threshold: 0.4 });
    observer.observe(canvas);
  }
}

async function arm() {
  const run = await (await fetch("arm_plan.json")).json();
  const workCanvas = document.getElementById("work-canvas");
  const spaceCanvas = document.getElementById("space-canvas");
  const work = setupCanvas(workCanvas, 1);
  const space = setupCanvas(spaceCanvas, 1);
  const grid = run.cspace_grid;
  const bounds = run.scene.boundary;
  let workSize = work.fit();
  let spaceSize = space.fit();
  let started = performance.now();

  function drawWorkspace(k) {
    const { context } = work;
    const { width } = workSize;
    const span = bounds.max[0] - bounds.min[0];
    const scale = width / span;
    const toScreen = ([x, y]) => [(x - bounds.min[0]) * scale, width - (y - bounds.min[1]) * scale];
    context.fillStyle = "#f7f5f2";
    context.fillRect(0, 0, width, width);
    for (const s of run.scene.spheres) {
      const [x, y] = toScreen(s.center);
      context.fillStyle = colors.obstacle;
      context.strokeStyle = colors.obstacleEdge;
      context.beginPath();
      context.arc(x, y, s.radius * scale, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
    const tip = [];
    run.links.forEach((link, i) => {
      const m = run.frames[k][i];
      const corners = [
        [link.box_min[0], link.box_min[1]],
        [link.box_max[0], link.box_min[1]],
        [link.box_max[0], link.box_max[1]],
        [link.box_min[0], link.box_max[1]],
      ].map(([x, y]) => toScreen([m[0] * x + m[4] * y + m[12], m[1] * x + m[5] * y + m[13]]));
      context.fillStyle = i === 0 ? colors.ink : i === run.links.length - 1 ? colors.path : "#3a3631";
      context.beginPath();
      corners.forEach(([x, y], j) => (j ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.closePath();
      context.fill();
      tip.push(toScreen([m[12], m[13]]));
    });
    tip.slice(1).forEach((p) => dot(context, p, colors.paper, 5));
  }

  function drawConfigurationSpace(k) {
    const { context } = space;
    const { width } = spaceSize;
    const n = grid.cells;
    const cell = width / n;
    const toScreen = ([a, b]) => [
      ((a - grid.x_range[0]) / (grid.x_range[1] - grid.x_range[0])) * width,
      width - ((b - grid.y_range[0]) / (grid.y_range[1] - grid.y_range[0])) * width,
    ];
    context.fillStyle = colors.paper;
    context.fillRect(0, 0, width, width);
    context.fillStyle = colors.blocked;
    grid.rows.forEach((row, r) => {
      for (let c = 0; c < n; c += 1) {
        if (row[c] === "1") context.fillRect(c * cell, width - (r + 1) * cell, cell + 0.5, cell + 0.5);
      }
    });
    drawTree(context, run.trees.start, Infinity, colors.startTree, toScreen);
    drawTree(context, run.trees.goal, Infinity, colors.goalTree, toScreen);
    drawPath(context, run.trajectory, toScreen, 3.5);
    dot(context, toScreen(run.start), colors.ink, 7);
    dot(context, toScreen(run.goal), colors.ember, 7);
    context.strokeStyle = colors.ink;
    context.lineWidth = 2.5;
    context.beginPath();
    const [x, y] = toScreen(run.trajectory[k]);
    context.arc(x, y, 9, 0, Math.PI * 2);
    context.stroke();
  }

  function frame(now) {
    const total = run.trajectory.length;
    const k = reduceMotion ? total - 1 : Math.min(total - 1, Math.floor((Math.max(0, now - started) / 1000) * 40) % (total + 40));
    drawWorkspace(k);
    drawConfigurationSpace(k);
    if (!reduceMotion) requestAnimationFrame(frame);
  }

  new ResizeObserver(() => {
    workSize = work.fit();
    spaceSize = space.fit();
    if (reduceMotion) frame(performance.now());
  }).observe(workCanvas);
  document.getElementById("arm-replay").addEventListener("click", () => {
    started = performance.now();
  });
  requestAnimationFrame(frame);
}

planar();
arm();
