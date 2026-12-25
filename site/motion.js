"use strict";

(() => {
  const page = document.documentElement;
  const canvas = document.querySelector("#glass");
  const button = document.querySelector("#motion");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const ctx = canvas.getContext("2d", { alpha: false });
  const texture = document.createElement("canvas");
  texture.width = 960;
  texture.height = 640;
  const paint = texture.getContext("2d", { alpha: false });
  let frame, last, columns, theme, elapsed = 0;
  let visible = false, paused = reduce.matches;
  let pointer = -1, influence = 0, focus = .5;
  const ease = "cubic-bezier(.16,1,.3,1)";

  if (!ctx || !paint) {
    canvas.parentElement.hidden = true;
    return;
  }

  function colors() {
    const style = getComputedStyle(page);
    return Object.fromEntries(["bg", "aqua", "blue", "haze", "glint", "ice"].map(key =>
      [key, style.getPropertyValue("--" + key).trim()]));
  }

  // The light source is static. Each glass facet refracts a different slice of it.
  function makeTexture() {
    const c = colors();
    theme = c.bg;
    const bands = [
      [0, c.bg], [.10, c.bg], [.16, c.bg], [.27, c.blue], [.32, c.haze], [.405, c.ice],
      [.43, c.aqua], [.49, c.blue], [.6, c.bg], [.68, c.blue], [.84, c.bg], [1, c.bg]
    ];
    const light = paint.createLinearGradient(0, 0, 0, texture.height);
    bands.forEach(([stop, color]) => light.addColorStop(stop, color));
    paint.fillStyle = light;
    paint.fillRect(0, 0, texture.width, texture.height);
    paint.globalCompositeOperation = "source-atop";
    const radiance = [
      [70, 180, 200, c.aqua], [300, 312, 210, c.blue], [480, 270, 192, c.glint],
      [710, 195, 248, c.haze], [904, 360, 160, c.aqua]
    ];
    for (const [x, y, r, color] of radiance) {
      const glow = paint.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, color);
      glow.addColorStop(1, color + "00");
      paint.fillStyle = glow;
      paint.fillRect(0, 0, texture.width, texture.height);
    }
    const gleam = paint.createLinearGradient(0, 0, 0, texture.height);
    const dark = page.dataset.theme === "dark";
    const dull = dark ? c.bg : c.blue;
    const opacity = dark ? "d4" : "9e";
    const profile = [
      [0, c.bg], [.157, c.bg], [.22, c.bg + "ed"], [.295, c.bg + "40"],
      [.324, c.ice + "ce"], [.33, c.haze + "10"], [.355, dull + opacity], [.368, c.glint + "7a"], [.372, c.bg + "d2"],
      [.382, c.blue + "10"], [.4, c.ice], [.41, c.ice + "09"],
      [.442, c.bg + "00"], [.49, dull + opacity], [.545, c.bg + "31"],
      [.585, c.bg + "61"], [.6, c.aqua + "29"], [.64, c.blue + "29"], [.734, c.bg + "e8"], [.82, c.bg]
    ];
    profile.forEach(([stop, color]) => gleam.addColorStop(stop, color));
    paint.fillStyle = gleam;
    paint.fillRect(0, 0, texture.width, texture.height);
  }

  function size() {
    const bounds = canvas.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio, 1.6, 1920 / bounds.width);
    canvas.width = Math.max(1, Math.round(bounds.width * ratio));
    canvas.height = Math.max(1, Math.round(bounds.height * ratio));
    columns = Math.min(18, Math.max(7, Math.round(bounds.width / 104)));
    render();
  }

  function render() {
    const w = canvas.width, h = canvas.height;
    const t = elapsed * .00079;
    const sin = Math.sin, cos = Math.cos;
    const wave = sin(t * .58);
    const depth = cos(t * .48);
    const scroll = paused ? 0 : Math.min(1, scrollY / innerHeight);
    const shift = .24 * sin(t * .9);
    const span = 8.6;
    ctx.fillStyle = theme;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < columns; i++) {
      const l = Math.round(i * w / columns), r = Math.round((i + 1) * w / columns);
      const x = (i + .5) / columns;
      const phase = x * span - t;
      const point = influence * Math.exp(-((x - focus) ** 2) * 44);
      const level = .44 + .20 * sin(phase + wave * .42) + .085 * cos(phase * 1.63 + t * 2)
        + .16 * sin(x * 4.8 + t * 1.43) - .17 * point;
      const flood = (.5 + .5 * sin(t * 1.67 - x * 5.8)) ** 3;
      const length = .92 + .36 * sin(phase * .64 + t * 1.48) + 2.7 * flood + .23 * point;
      const flex = .34 * sin(phase * 1.1 + t * 1.7) + .12 * depth;
      const bend = sin(phase * .62 - t * .35);
      for (let px = l; px < r; px++) {
        const u = (px - l + .5) / (r - l);
        const curve = 2 * u - 1;
        const edge = curve * curve;
        const lens = .5 * Math.sin(curve * 2.7) + .5 * curve;
        const s = x + shift + (lens * .12 + bend * .06) / (1 + edge * 2);
        const ray = Math.min(958, Math.abs(s > 1 ? 2 - s : s) * 958);
        const height = h * length * (1.18 + .26 * cos(u * 5 + phase + t * .7) + .2 * edge);
        const center = h * (level + .068 * flex * (1 - 3 * edge) + .045 * Math.pow(edge, 4) * bend
          + .037 * curve * bend + .038 * sin(phase + t * 1.8 + u * 4.1) + scroll * .15 * bend);
        const top = center - (.402 + .092 * flood) * height;
        ctx.drawImage(texture, ray, 0, 1, texture.height, px, top, 1, height);
      }
    }
    const dissolve = ctx.createLinearGradient(0, 0, 0, h);
    dissolve.addColorStop(0, theme);
    dissolve.addColorStop(.16, theme + "00");
    dissolve.addColorStop(.85, theme + "00");
    dissolve.addColorStop(1, theme);
    ctx.fillStyle = dissolve;
    ctx.fillRect(0, 0, w, h);
  }

  function draw(now) {
    if (!last) last = now;
    const dt = now - last;
    if (dt >= 1000 / 48) {
      elapsed += Math.min(55, dt);
      last = now;
      influence += ((pointer < 0 ? 0 : 1) - influence) * .12;
      if (pointer >= 0) focus += (pointer - focus) * .12;
      render();
    }
    frame = requestAnimationFrame(draw);
  }

  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    if (!paused && visible && !document.hidden) frame = requestAnimationFrame(draw);
    const ar = page.lang === "ar";
    const name = paused ? (ar ? "تشغيل الحركة" : "Play animation") : (ar ? "إيقاف الحركة" : "Pause animation");
    button.title = name;
    button.setAttribute("aria-label", name);
    button.classList.toggle("still", paused);
  }

  function sequence() {
    if (paused || !canvas.animate) return;
    const parts = document.querySelectorAll("h1 span, .pitch");
    parts.forEach((part, i) => {
      part.animate([{ transform: "translateY(.25em)", opacity: .48 }, { transform: "none", opacity: 1 }],
        { duration: 680, easing: ease, delay: i * 65, fill: "backwards" });
    });
  }

  function bars() {
    if (reduce.matches || paused || !canvas.animate) return;
    document.querySelectorAll("#columns div").forEach((bar, i) => {
      bar.animate([{ transform: "scaleY(.08)" }, { transform: "scaleY(1)" }],
        { duration: 380, easing: ease, delay: i * 38, fill: "backwards" });
    });
    document.querySelectorAll(".track span").forEach(bar => {
      bar.animate([{ transform: "scaleX(.12)" }, { transform: "scaleX(1)" }], { duration: 380, easing: ease });
    });
  }

  button.addEventListener("click", () => {
    paused = !paused;
    sync();
  });
  canvas.addEventListener("pointermove", e => {
    if (e.pointerType === "mouse") pointer = e.offsetX / canvas.clientWidth;
  });
  canvas.addEventListener("pointerleave", () => { pointer = -1; });
  reduce.addEventListener("change", () => { paused = reduce.matches; sync(); });
  document.addEventListener("visibilitychange", sync);
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    sync();
  }).observe(canvas);
  new ResizeObserver(size).observe(canvas);
  page.addEventListener("orders", bars);
  page.addEventListener("palette", () => { makeTexture(); size(); sync(); });
  makeTexture();
  size();
  sequence();
  sync();
  button.hidden = false;
})();
