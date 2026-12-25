"use strict";

(() => {
  const page = document.documentElement;
  const canvas = document.querySelector("#terrain");
  const ctx = canvas.getContext("2d");
  const scene = canvas.closest(".scene");
  const control = document.querySelector("#motion");
  const points = document.querySelector("#points");
  const reading = document.querySelector("#reading");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const field = document.createElement("canvas");
  const dots = field.getContext("2d");
  if (!ctx || !dots) return;

  // Both surfaces are bounded at 1680 × 1080, including on high-DPI displays.
  const width = 840, height = 540;
  field.width = canvas.width;
  field.height = canvas.height;
  const tau = 2 * Math.PI;
  const clamp = v => Math.min(1, Math.max(0, v));
  const bell = v => Math.exp(-v * v);
  let colors, leader, origin, target, current;
  let frame, last, elapsed = 0, travel = 0;
  let paused = reduced.matches, visible = false;

  // Depth increases towards the viewer. Rows tighten on the distant ridgeline.
  function terrain(x, z) {
    const horizon = 365 - 121 * bell((x - 46) / 148)
      - 165 * bell((x - 420) / 173) - 60 * bell((x - 748) / 109);
    const fold = 69 * Math.sin(x / 98 - 2.35 * z + 1) - 32 * Math.cos(x / 135 + 3 * z);
    return horizon + (593 - horizon) * Math.pow(z, 1.31) + fold * Math.sin(z * Math.PI);
  }

  // A day's position is fixed so the same record stays on its ridge through filtering.
  const stops = [[148, .13], [267, .28], [417, .16], [650, .19]].map(([x, z]) =>
    ({ x, y: terrain(x, z) }));

  function paintField() {
    const style = getComputedStyle(page);
    colors = Object.fromEntries(["bg", "ink", "blue", "sky", "aqua", "ice", "mark"].map(key =>
      [key, style.getPropertyValue("--" + key).trim()]));
    dots.setTransform(2, 0, 0, 2, 0, 0);
    dots.clearRect(0, 0, width, height);
    const hue = dots.createRadialGradient(358, 170, 30, 358, 170, 390);
    hue.addColorStop(0, colors.ice);
    hue.addColorStop(.23, colors.aqua);
    hue.addColorStop(.58, colors.sky);
    hue.addColorStop(1, colors.blue);
    dots.fillStyle = hue;
    const step = canvas.clientWidth < 540 ? 8.5 : 6.2;
    const wide = clamp((canvas.clientWidth - 815) / 90);
    for (let z = 0; z <= 1; z += step * (.0022 + .00145 * z)) {
      const spacing = step * (.83 + 1.12 * z);
      const shift = 150 - z * 180 + 94 * Math.cos(z * 4.2);
      for (let col = -116; col <= 116; col++) {
        const u = col * spacing + shift;
        const x = 355 + u + (46 * Math.sin(u / 92 + z * 4) + 11 * Math.sin(u / 41)) * z;
        if (x < -5 || x > width) continue;
        const y = terrain(x, z);
        if (y > height) continue;
        const crest = bell((x - 400) / 255) * bell(z * 2);
        const fade = clamp((width - x) / 180) * clamp((height - y) / 160);
        dots.globalAlpha = fade * (1 - wide * clamp(1 - x / 138)) * (.74 + .26 * crest);
        dots.beginPath();
        dots.arc(x, y, (1.01 + z * 1.96 + crest * .42) * step / 6.6, 0, tau);
        dots.fill();
      }
    }
  }

  function arc(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
  }

  function rim(r) {
    const edge = ctx.createLinearGradient(-r, -r, r, r);
    for (const [stop, color] of [[0, "ink"], [.22, "ice"], [.44, "sky"], [.65, "bg"], [.92, "aqua"], [1, "ink"]]) {
      edge.addColorStop(stop, colors[color]);
    }
    ctx.strokeStyle = edge;
    ctx.lineWidth = 4;
    arc(0, 0, r + 2);
    ctx.stroke();
    ctx.strokeStyle = colors.ink;
    ctx.globalAlpha = .75;
    ctx.lineWidth = 1.25;
    arc(0, 0, r);
    ctx.stroke();
    for (let i = 0; i < 100; i++) {
      const axis = i % 25 === 0;
      ctx.lineWidth = axis ? 2.5 : 1;
      ctx.globalAlpha = axis ? 1 : .65;
      ctx.beginPath();
      ctx.moveTo(r + (axis ? 13 : -5), 0);
      ctx.lineTo(r - (axis ? 14 : i % 5 ? 9 : 14), 0);
      ctx.stroke();
      ctx.rotate(tau / 100);
    }
    ctx.globalAlpha = 1;
  }

  function magnify(x, y, progress) {
    const acquire = paused ? 1 : 1 - (1 - clamp(elapsed / 780)) ** 3;
    const radius = 86 + 32 * acquire + 7 * Math.sin(progress * Math.PI);
    ctx.save();
    ctx.translate(x, y);
    ctx.save();
    arc(0, 0, radius);
    ctx.clip();
    ctx.fillStyle = colors.bg;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    const tint = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    tint.addColorStop(0, colors.aqua + "25");
    tint.addColorStop(.9, colors.sky + "0c");
    tint.addColorStop(1, colors.sky + "23");
    ctx.fillStyle = tint;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    const zoom = 1 + .58 * acquire;
    ctx.drawImage(field, -x * zoom, -y * zoom, width * zoom, height * zoom);
    ctx.restore();
    rim(radius);
    ctx.restore();
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(target.x, target.y);
    ctx.lineTo(leader.x, leader.y);
    ctx.stroke();
  }

  function draw(time) {
    const dt = last ? Math.min(64, time - last) : 0;
    last = time;
    elapsed += dt;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(field, 0, 0, width, height);
    // Only the moving light and the lens change. The point mesh is rasterized once.
    const beam = (elapsed % 6800) / 6800 * 1450 - 345;
    const light = ctx.createLinearGradient(beam - 170, 270, beam + 180, 195);
    light.addColorStop(0, colors.aqua + "00");
    light.addColorStop(.52, colors.ice + "92");
    light.addColorStop(1, colors.aqua + "00");
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
    if (!target || !leader) return;
    travel = paused || !visible ? 1 : clamp(travel + dt / 470);
    const p = 1 - (1 - travel) ** 3;
    current = { x: origin.x + (target.x - origin.x) * p,
      y: origin.y + (target.y - origin.y) * p - 24 * Math.sin(p * Math.PI) };
    magnify(current.x, current.y, p);
  }

  function run(time) {
    if (!last || travel < 1 || elapsed < 780 || time - last >= 1000 / 40) draw(time);
    frame = requestAnimationFrame(run);
  }

  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    if (paused) elapsed = Math.max(elapsed, 780);
    draw(0);
    if (!paused && visible && !document.hidden) frame = requestAnimationFrame(run);
    const ar = page.lang === "ar";
    const name = paused ? (ar ? "تشغيل الحركة" : "Play animation") : (ar ? "إيقاف الحركة" : "Pause animation");
    control.title = name;
    control.setAttribute("aria-label", name);
    control.classList.toggle("still", paused);
  }

  function measure() {
    const bounds = canvas.getBoundingClientRect();
    const label = reading.getBoundingClientRect();
    if (!bounds.width || reading.hidden) return;
    const offset = page.dir === "rtl" ? label.left - bounds.left : bounds.right - label.right;
    leader = { x: width * offset / bounds.width, y: height * (label.bottom - bounds.top - .5) / bounds.height };
  }

  function focus(event) {
    for (const point of points.children) {
      const pos = stops[Number(point.dataset.day) - 1];
      point.style.insetInlineEnd = pos.x / width * 100 + "%";
      point.style.insetBlockStart = pos.y / height * 100 + "%";
    }
    const next = stops[event.detail - 1];
    if (target === next) return;
    target = next;
    origin = current || target;
    travel = current ? 0 : 1;
    measure();
    sync();
  }

  function resize() {
    measure();
    paintField();
    sync();
  }

  function choose(point, keyboard) {
    if (!point) return;
    if (keyboard) point.focus({ preventScroll: true });
    if (point.getAttribute("aria-pressed") !== "true") point.click();
  }

  // The field is mirrored in English. Use the same visual order for touch and arrows.
  function ordered() {
    const nodes = Array.from(points.children);
    return page.dir === "rtl" ? nodes : nodes.reverse();
  }

  let gesture;
  points.addEventListener("pointerdown", event => {
    if (event.isPrimary && event.button === 0 && points.childElementCount > 1) {
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
  });
  points.addEventListener("pointermove", event => {
    if (gesture?.id !== event.pointerId) return;
    if (!gesture.dragging) {
      const dx = Math.abs(gesture.x - event.clientX);
      if (dx < 6 || dx < Math.abs(gesture.y - event.clientY)) return;
      points.setPointerCapture(event.pointerId);
      gesture.dragging = true;
    }
    const bounds = points.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const probe = width * (page.dir === "rtl" ? x : 1 - x);
    const distance = point => Math.abs(stops[Number(point.dataset.day) - 1].x - probe);
    if (points.childElementCount) choose(ordered().reduce((a, b) => distance(a) <= distance(b) ? a : b), false);
  });
  function release(event) {
    if (event.type === "lostpointercapture" && event.target !== points) return;
    if (event.pointerId === gesture?.id) gesture = undefined;
  }
  for (const name of ["pointerup", "pointercancel", "lostpointercapture", "pointerleave"]) {
    points.addEventListener(name, release);
  }
  points.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    const nodes = ordered();
    const index = nodes.indexOf(event.target);
    event.preventDefault();
    choose(nodes[index + (event.key === "ArrowLeft" ? -1 : 1)], true);
  });

  ctx.setTransform(2, 0, 0, 2, 0, 0);
  page.addEventListener("focus-order", focus);
  page.addEventListener("palette", resize);
  control.addEventListener("click", () => { paused = !paused; sync(); });
  reduced.addEventListener("change", () => { paused = reduced.matches; sync(); });
  document.addEventListener("visibilitychange", sync);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);
  scene.hidden = false;
  control.hidden = false;
  new ResizeObserver(resize).observe(scene);
  new ResizeObserver(() => { measure(); sync(); }).observe(reading);
})();
