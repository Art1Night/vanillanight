/* Снег для зимнего оформления. Уважает prefers-reduced-motion. */
(function () {
  "use strict";

  const canvas = document.getElementById("snow");
  if (!canvas) return;

  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const forceMotion = document.documentElement.classList.contains("force-motion");
  if (document.documentElement.classList.contains("no-motion")) return;
  if (prefersReduced && !forceMotion) return;

  const ctx = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let flakes = [];
  let raf = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = width < 700 ? 34 : 64;
    flakes = Array.from({ length: count }, () => makeFlake(true));
  }

  function makeFlake(initial) {
    return {
      x: Math.random() * width,
      y: initial ? Math.random() * height : -10,
      r: Math.random() * 1.8 + 0.7,
      speed: Math.random() * 0.45 + 0.18,
      drift: Math.random() * 0.35 - 0.175,
      alpha: Math.random() * 0.5 + 0.25,
      phase: Math.random() * Math.PI * 2,
    };
  }

  function draw(time) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#dff4ff";

    for (const f of flakes) {
      f.y += f.speed;
      f.x += f.drift + Math.sin(time / 1800 + f.phase) * 0.12;
      if (f.y > height + 6) {
        f.y = -8;
        f.x = Math.random() * width;
      }
      if (f.x < -8) f.x = width + 8;
      if (f.x > width + 8) f.x = -8;

      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(draw);
  }

  window.addEventListener("resize", resize, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    } else if (!raf) {
      raf = requestAnimationFrame(draw);
    }
  });

  resize();
  raf = requestAnimationFrame(draw);
})();
