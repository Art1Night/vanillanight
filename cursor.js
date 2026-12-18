/* VanillaNight · курсор: кольцо, ореол, шлейф. Подключается на всех страницах. */
(function () {
  "use strict";
  if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) return;
  if (document.getElementById("vn-cursor-root")) return;

  const wrap = document.createElement("div");
  wrap.id = "vn-cursor-root";
  wrap.setAttribute("aria-hidden", "true");
  document.body.appendChild(wrap);

  const mk = (cls) => {
    const el = document.createElement("div");
    el.className = cls;
    wrap.appendChild(el);
    return el;
  };

  const glow = mk("cursor-glow");
  const ring = mk("cursor-ring");
  const dot = mk("cursor-dot");
  const trail = [];
  for (let i = 0; i < 6; i++) {
    const el = mk("cursor-trail");
    const size = 6 - i * 0.7;
    el.style.width = size + "px";
    el.style.height = size + "px";
    el.style.opacity = String(Math.max(0.08, 0.55 - i * 0.08));
    trail.push({ el, x: -100, y: -100 });
  }

  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  let gx = x, gy = y, rx = x, ry = y;

  window.addEventListener("pointermove", (e) => {
    x = e.clientX;
    y = e.clientY;
  }, { passive: true });

  window.addEventListener("pointerdown", () => {
    ring.style.width = "32px";
    ring.style.height = "32px";
  });
  window.addEventListener("pointerup", () => {
    ring.style.width = "22px";
    ring.style.height = "22px";
  });

  document.addEventListener("pointerover", (e) => {
    const t = e.target;
    if (t && t.closest && t.closest("a, button, summary, .card, .tab, .chip, .ip, .cand, label")) {
      ring.style.width = "32px";
      ring.style.height = "32px";
      ring.style.borderColor = "rgba(210, 240, 255, 1)";
    }
  });
  document.addEventListener("pointerout", (e) => {
    const t = e.target;
    if (t && t.closest && t.closest("a, button, summary, .card, .tab, .chip, .ip, .cand, label")) {
      ring.style.width = "22px";
      ring.style.height = "22px";
      ring.style.borderColor = "rgba(191, 233, 255, .9)";
    }
  });

  function frame() {
    gx += (x - gx) * 0.12;
    gy += (y - gy) * 0.12;
    rx += (x - rx) * 0.22;
    ry += (y - ry) * 0.22;
    dot.style.transform = "translate(" + x + "px, " + y + "px) translate(-50%, -50%)";
    ring.style.transform = "translate(" + rx + "px, " + ry + "px) translate(-50%, -50%)";
    glow.style.transform = "translate(" + gx + "px, " + gy + "px) translate(-50%, -50%)";

    let px = x, py = y;
    for (const t of trail) {
      t.x += (px - t.x) * 0.25;
      t.y += (py - t.y) * 0.25;
      t.el.style.transform = "translate(" + t.x + "px, " + t.y + "px) translate(-50%, -50%)";
      px = t.x;
      py = t.y;
    }
    window.requestAnimationFrame(frame);
  }
  frame();
})();
