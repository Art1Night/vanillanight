/* ================================================================
   VanillaNight · поведение сайта
   Переключение разделов, копирование IP, статус сервера, звёзды.
   Без зависимостей.
   ================================================================ */

(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const forceMotion = document.documentElement.classList.contains("force-motion");
  const reduceMotion = prefersReduced && !forceMotion;

  const motionToggle = $("#motionToggle");
  if (motionToggle && prefersReduced) {
    motionToggle.hidden = false;
    motionToggle.textContent = forceMotion ? "Выключить анимацию" : "Включить анимацию";
    motionToggle.addEventListener("click", () => {
      try {
        localStorage.setItem("vn-motion", forceMotion ? "0" : "1");
      } catch (e) {
        /* ignore */
      }
      window.location.reload();
    });
  }

  /* ------------------------------ Разделы ------------------------------ */

  const panels = $$("[data-panel]");
  const tabs = $$("[data-tab]");
  const known = new Set(panels.map((p) => p.dataset.panel));

  function currentId() {
    const id = (location.hash || "#home").slice(1);
    return known.has(id) ? id : "home";
  }

  function show(id, opts = {}) {
    if (!known.has(id)) id = "home";

    panels.forEach((p) => {
      p.hidden = p.dataset.panel !== id;
    });

    tabs.forEach((t) => {
      const on = t.dataset.tab === id;
      t.classList.toggle("is-active", on);
      if (t.getAttribute("role") === "tab") t.setAttribute("aria-selected", String(on));
    });

    document.body.dataset.view = id;

    if (opts.scroll !== false) {
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    }
    if (opts.focus) {
      const panel = panels.find((p) => p.dataset.panel === id);
      if (panel) {
        panel.setAttribute("tabindex", "-1");
        panel.focus({ preventScroll: true });
      }
    }
  }

  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-tab]");
    if (!trigger) return;
    e.preventDefault();
    const id = trigger.dataset.tab;
    if (location.hash !== "#" + id) {
      location.hash = id;
    } else {
      show(id);
    }
  });

  window.addEventListener("hashchange", () => show(currentId()));

  /* ---------------------------- Копирование ---------------------------- */

  const toast = $("#toast");
  let toastTimer = 0;

  function notify(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1900);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.cssText = "position:fixed;top:-1000px;opacity:0";
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (e) {
        ok = false;
      }
      area.remove();
      return ok;
    }
  }

  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-copy]");
    if (!btn) return;
    const text = btn.dataset.copy || "";
    const ok = await copyText(text);
    notify(ok ? "Скопировано: " + text : "Не удалось скопировать — выделите вручную");
    if (ok) {
      btn.classList.add("is-copied");
      setTimeout(() => btn.classList.remove("is-copied"), 900);
    }
  });

  /* ------------------------------- Статус ------------------------------ */

  const ADDRESS = "135.125.188.210:40029";
  const API = "https://api.mcsrvstat.us/3/";
  const pill = $("#statusPill");
  const pillText = $("#statusText");
  const heroStatus = $("#heroStatus");
  const heroOnline = $("#heroOnline");

  function paint(state, text, title) {
    [pill, heroStatus].forEach((el) => {
      if (!el) return;
      el.classList.toggle("is-on", state === "on");
      el.classList.toggle("is-off", state === "off");
    });
    if (pillText) pillText.textContent = text;
    if (heroOnline) heroOnline.textContent = text;
    if (title) {
      if (pill) pill.title = title;
      if (heroStatus) heroStatus.title = title;
    }
  }

  async function refreshStatus() {
    try {
      const res = await fetch(API + ADDRESS, {
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      });
      const data = await res.json();
      if (data && data.online) {
        const online = data.players && data.players.online != null ? data.players.online : 0;
        const max = data.players && data.players.max != null ? data.players.max : 0;
        const version = data.version ? data.version : "";
        paint("on", online + " / " + max, "Онлайн: " + online + " из " + max + (version ? " · " + version : ""));
      } else {
        paint("off", "оффлайн", "Сервер сейчас недоступен");
      }
    } catch (err) {
      paint("unknown", "статус н/д", "Не удалось получить статус сервера");
    }
  }

  /* ------------------------------- Звёзды ------------------------------ */

  (function stars() {
    const canvas = $("#stars");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let points = [];
    const meteors = [];
    const sparks = [];

    /* Метеор: яркая головка, огненный хвост из нескольких слоёв, искры и вспышка. */
    function spawnMeteor() {
      const fromLeft = Math.random() < 0.5;
      const sx = fromLeft ? width * (0.05 + Math.random() * 0.35) : width * (0.6 + Math.random() * 0.35);
      const sy = height * (0.0 + Math.random() * 0.25);
      const speed = 9 + Math.random() * 7;                 // px за кадр
      const angle = fromLeft
        ? (0.55 + Math.random() * 0.35)                   // вниз-вправо
        : (Math.PI - 0.55 - Math.random() * 0.35);        // вниз-влево
      meteors.push({
        x: sx,
        y: sy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        hit: false,
        size: 2.2 + Math.random() * 1.6,
      });
    }

    function burst(x, y) {
      // вспышка + разлёт искр в точке входа в атмосферу
      sparks.push({ x, y, r: 6, grow: 3.2, life: 1, kind: "flash" });
      const n = 14 + Math.floor(Math.random() * 8);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.5 + Math.random() * 5;
        sparks.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp + 1.2,
          r: 0.8 + Math.random() * 1.6,
          life: 1,
          kind: "spark",
        });
      }
    }

    function build() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.min(200, Math.round((width * height) / 11000));
      points = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.05 + 0.25,
        phase: Math.random() * Math.PI * 2,
        speed: 0.35 + Math.random() * 0.9,
      }));
    }

    function draw(time) {
      ctx.clearRect(0, 0, width, height);

      /* звёзды */
      ctx.fillStyle = "#cfd8ff";
      for (const p of points) {
        const twinkle = 0.5 + 0.5 * Math.sin((time / 2400) * p.speed + p.phase);
        ctx.globalAlpha = 0.18 + 0.55 * twinkle;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      /* спавн: примерно раз в 3–5 секунд */
      if (!reduceMotion && Math.random() < 0.002 && meteors.length < 3) spawnMeteor();

      /* метеоры */
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.x += m.vx;
        m.y += m.vy;
        m.life -= 0.006;

        /* при входе в атмосферу — вспышка и искры */
        if (!m.hit && m.y > height * 0.32) {
          m.hit = true;
          burst(m.x, m.y);
        }

        if (m.life <= 0 || m.x < -300 || m.x > width + 300 || m.y > height + 260) {
          meteors.splice(i, 1);
          continue;
        }

        const dirx = -m.vx;
        const diry = -m.vy;
        const len = Math.hypot(dirx, diry) || 1;
        const tailLen = 150 + 90 * m.life;
        const tx = m.x + (dirx / len) * tailLen;
        const ty = m.y + (diry / len) * tailLen;

        /* длинный огненный хвост: три слоя */
        const layers = [
          { w: m.size * 7.5, a: 0.10, c: "180, 220, 255" },   // широкое свечение
          { w: m.size * 3.0, a: 0.22, c: "205, 235, 255" },   // средний слой
          { w: m.size * 1.2, a: 0.75, c: "245, 252, 255" },   // ядро
        ];
        for (const L of layers) {
          const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
          g.addColorStop(0, "rgba(" + L.c + ", " + (L.a * m.life).toFixed(3) + ")");
          g.addColorStop(0.55, "rgba(" + L.c + ", " + (L.a * m.life * 0.45).toFixed(3) + ")");
          g.addColorStop(1, "rgba(" + L.c + ", 0)");
          ctx.strokeStyle = g;
          ctx.lineWidth = L.w;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }

        /* головка метеора: яркий шар + ореол */
        const headGrad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.size * 9);
        headGrad.addColorStop(0, "rgba(255, 255, 255, " + (0.95 * m.life).toFixed(3) + ")");
        headGrad.addColorStop(0.25, "rgba(190, 230, 255, " + (0.55 * m.life).toFixed(3) + ")");
        headGrad.addColorStop(1, "rgba(140, 200, 255, 0)");
        ctx.fillStyle = headGrad;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size * 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255, 255, 255, " + (0.95 * m.life).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();

        /* маленькие искры-крошки вдоль хвоста */
        for (let k = 1; k <= 3; k++) {
          const t = k / 4;
          const sx = m.x + (dirx / len) * tailLen * t + (Math.random() - 0.5) * 10;
          const sy = m.y + (diry / len) * tailLen * t + (Math.random() - 0.5) * 10;
          ctx.fillStyle = "rgba(220, 240, 255, " + (0.5 * m.life).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(sx, sy, 1 + Math.random() * 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      /* искры и вспышки */
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        if (p.kind === "flash") {
          p.r += p.grow;
          p.life -= 0.055;
          ctx.fillStyle = "rgba(230, 245, 255, " + (0.28 * p.life).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.06;
          p.life -= 0.016;
          ctx.fillStyle = "rgba(220, 240, 255, " + (0.8 * p.life).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        if (p.life <= 0) sparks.splice(i, 1);
      }
    }

    function loop(time) {
      draw(time);
      if (!reduceMotion) window.requestAnimationFrame(loop);
    }

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        build();
        draw(0);
      }, 160);
    });

    build();
    loop(0);
  })();

  /* --------------------------- Звёзды в hero --------------------------- */

  (function heroStars() {
    const canvas = $("#hero-stars");
    if (!canvas) return;
    const hero = canvas.closest(".hero");
    const ctx = canvas.getContext("2d");
    if (!ctx || !hero) return;

    let width = 0;
    let height = 0;
    let stars = [];
    const meteors = [];
    const sparks = [];
    let mx = 0;
    let my = 0;
    let tx = 0;
    let ty = 0;
    let last = 0;

    function build() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = hero.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.min(230, Math.round((width * height) / 9000));
      const tints = ["#e8f4ff", "#bfe4ff", "#a5f3fc", "#ddd6fe"];
      stars = Array.from({ length: count }, () => {
        const big = Math.random() < 0.14;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          r: big ? 1.7 + Math.random() * 1.1 : 0.5 + Math.random() * 1.2,
          z: 0.2 + Math.random() * 0.8,
          vx: (Math.random() - 0.5) * 1.6,
          vy: (Math.random() - 0.5) * 1.1,
          a: 0.45 + Math.random() * 0.5,
          p: Math.random() * Math.PI * 2,
          big,
          tint: tints[(Math.random() * tints.length) | 0],
        };
      });
    }

    /* «Жёсткий» метеор: летит по диагонали сверху, яркая головка, огненный хвост, вспышка и искры. */
    function spawnMeteor() {
      const fromLeft = Math.random() < 0.5;
      const sx = fromLeft ? width * (0.02 + Math.random() * 0.3) : width * (0.68 + Math.random() * 0.3);
      const sy = height * (0.02 + Math.random() * 0.22);
      const speed = 9 + Math.random() * 8;
      const angle = fromLeft
        ? (0.5 + Math.random() * 0.4)
        : (Math.PI - 0.5 - Math.random() * 0.4);
      meteors.push({
        x: sx,
        y: sy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        hit: false,
        size: 2.4 + Math.random() * 1.8,
      });
    }

    function burst(x, y) {
      sparks.push({ x, y, r: 5, grow: 3.4, life: 1, kind: "flash" });
      const n = 16 + Math.floor(Math.random() * 10);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.5 + Math.random() * 5;
        sparks.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp + 1.2,
          r: 0.8 + Math.random() * 1.6,
          life: 1,
          kind: "spark",
        });
      }
    }

    function draw(time) {
      ctx.clearRect(0, 0, width, height);
      for (const s of stars) {
        if (!reduceMotion) {
          s.x += s.vx;
          s.y += s.vy;
          if (s.x < -4) s.x = width + 4;
          else if (s.x > width + 4) s.x = -4;
          if (s.y < -4) s.y = height + 4;
          else if (s.y > height + 4) s.y = -4;
        }
        const twinkle = reduceMotion ? 1 : 0.55 + 0.45 * Math.sin(time / 900 + s.p);
        const alpha = Math.min(1, s.a * twinkle);
        const x = s.x + mx * s.z;
        const y = s.y + my * s.z;

        if (s.big) {
          ctx.globalAlpha = 1;
          const glow = ctx.createRadialGradient(x, y, 0, x, y, s.r * 6);
          glow.addColorStop(0, "rgba(198, 224, 255, " + (0.3 * alpha).toFixed(3) + ")");
          glow.addColorStop(1, "rgba(198, 224, 255, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, y, s.r * 6, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = alpha * 0.4;
          ctx.strokeStyle = s.tint;
          ctx.lineWidth = Math.max(1, s.r * 0.7);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - s.vx * 14, y - s.vy * 14);
          ctx.stroke();
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.tint;
        ctx.beginPath();
        ctx.arc(x, y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!reduceMotion && Math.random() < 0.003 && meteors.length < 3) spawnMeteor();

      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.x += m.vx;
        m.y += m.vy;
        m.life -= 0.007;

        if (!m.hit && m.y > height * 0.35) {
          m.hit = true;
          burst(m.x, m.y);
        }

        if (m.life <= 0 || m.y > height + 80 || m.x < -260 || m.x > width + 260) {
          meteors.splice(i, 1);
          continue;
        }

        const dirx = -m.vx;
        const diry = -m.vy;
        const len = Math.hypot(dirx, diry) || 1;
        const tailLen = 170 + 100 * m.life;
        const tx2 = m.x + (dirx / len) * tailLen;
        const ty2 = m.y + (diry / len) * tailLen;

        /* огненный хвост — три слоя */
        const layers = [
          { w: m.size * 8.0, a: 0.10, c: "170, 215, 255" },
          { w: m.size * 3.2, a: 0.22, c: "200, 232, 255" },
          { w: m.size * 1.25, a: 0.8, c: "245, 252, 255" },
        ];
        for (const L of layers) {
          const grad = ctx.createLinearGradient(m.x, m.y, tx2, ty2);
          grad.addColorStop(0, "rgba(" + L.c + ", " + (L.a * m.life).toFixed(3) + ")");
          grad.addColorStop(0.55, "rgba(" + L.c + ", " + (L.a * m.life * 0.45).toFixed(3) + ")");
          grad.addColorStop(1, "rgba(" + L.c + ", 0)");
          ctx.strokeStyle = grad;
          ctx.lineWidth = L.w;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(tx2, ty2);
          ctx.stroke();
        }

        /* головка: яркий шар + ореол */
        const headGrad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.size * 10);
        headGrad.addColorStop(0, "rgba(255, 255, 255, " + (0.97 * m.life).toFixed(3) + ")");
        headGrad.addColorStop(0.25, "rgba(190, 230, 255, " + (0.6 * m.life).toFixed(3) + ")");
        headGrad.addColorStop(1, "rgba(140, 200, 255, 0)");
        ctx.fillStyle = headGrad;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size * 10, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255, 255, 255, " + (0.97 * m.life).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();

        /* искры-крошки вдоль хвоста */
        for (let k = 1; k <= 4; k++) {
          const t = k / 5;
          const sx2 = m.x + (dirx / len) * tailLen * t + (Math.random() - 0.5) * 12;
          const sy2 = m.y + (diry / len) * tailLen * t + (Math.random() - 0.5) * 12;
          ctx.fillStyle = "rgba(220, 240, 255, " + (0.55 * m.life).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(sx2, sy2, 1 + Math.random() * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      /* искры и вспышки */
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        if (p.kind === "flash") {
          p.r += p.grow;
          p.life -= 0.055;
          ctx.fillStyle = "rgba(230, 245, 255, " + (0.3 * p.life).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.06;
          p.life -= 0.016;
          ctx.fillStyle = "rgba(220, 240, 255, " + (0.8 * p.life).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        if (p.life <= 0) sparks.splice(i, 1);
      }
    }

    function frame(time) {
      window.requestAnimationFrame(frame);
      if (time - last < 33) return;
      last = time;
      mx += (tx - mx) * 0.05;
      my += (ty - my) * 0.05;
      draw(time);
    }

    hero.addEventListener("pointermove", (e) => {
      const rect = hero.getBoundingClientRect();
      tx = ((e.clientX - rect.left) / rect.width - 0.5) * 64;
      ty = ((e.clientY - rect.top) / rect.height - 0.5) * 42;
    });
    hero.addEventListener("pointerleave", () => {
      tx = 0;
      ty = 0;
    });

    build();
    if (reduceMotion) {
      draw(0);
    } else {
      window.requestAnimationFrame(frame);
    }

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        build();
        if (reduceMotion) draw(0);
      }, 160);
    });
  })();

  /* ------------------------------- Старт ------------------------------- */

  /* --------------------------- Анимация курсора --------------------------- */

  (function cursorTrail() {
    if (reduceMotion) return;
    if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) return;

    const glow = document.createElement("div");
    glow.className = "cursor-glow";
    const ring = document.createElement("div");
    ring.className = "cursor-ring";
    const dot = document.createElement("div");
    dot.className = "cursor-dot";
    document.body.appendChild(glow);
    document.body.appendChild(ring);
    document.body.appendChild(dot);

    const trail = [];
    for (let i = 0; i < 6; i++) {
      const el = document.createElement("div");
      el.className = "cursor-trail";
      const size = 6 - i * 0.7;
      el.style.width = size + "px";
      el.style.height = size + "px";
      el.style.opacity = String(Math.max(0.08, 0.55 - i * 0.08));
      document.body.appendChild(el);
      trail.push({ el, x: -100, y: -100 });
    }

    let x = -100, y = -100, gx = -100, gy = -100, rx = -100, ry = -100, visible = false;

    window.addEventListener("pointermove", (e) => {
      x = e.clientX;
      y = e.clientY;
      if (!visible) {
        visible = true;
        dot.style.opacity = "1";
        glow.style.opacity = "1";
        ring.style.opacity = "1";
        trail.forEach((t) => (t.el.style.opacity = "0.45"));
      }
    }, { passive: true });
    window.addEventListener("pointerleave", () => {
      visible = false;
      dot.style.opacity = "0";
      glow.style.opacity = "0";
      ring.style.opacity = "0";
      trail.forEach((t) => (t.el.style.opacity = "0"));
    });

    window.addEventListener("pointerdown", () => {
      ring.style.width = "44px";
      ring.style.height = "44px";
    });
    window.addEventListener("pointerup", () => {
      ring.style.width = "30px";
      ring.style.height = "30px";
    });

    document.addEventListener("pointerover", (e) => {
      const t = e.target;
      if (t && t.closest && t.closest("a, button, summary, .card, .tab, .chip, .ip")) {
        ring.style.width = "44px";
        ring.style.height = "44px";
        ring.style.borderColor = "rgba(210, 240, 255, 1)";
      }
    });
    document.addEventListener("pointerout", (e) => {
      const t = e.target;
      if (t && t.closest && t.closest("a, button, summary, .card, .tab, .chip, .ip")) {
        ring.style.width = "30px";
        ring.style.height = "30px";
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

  show(currentId(), { scroll: false });
  refreshStatus();
  setInterval(refreshStatus, 60000);
})();
