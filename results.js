/* Итоги премии VanillaNight — переписано с нуля. Данные на 17.12.2026. */
(function () {
  "use strict";

  const RESULTS = [
    {
      slug: "moderator-goda",
      title: "Модератор года",
      subtitle: "Порядок и защита",
      total: 28,
      candidates: [
        { name: "kekmorii", votes: 11, pct: 39.3 },
        { name: "WhiteSoulRR", votes: 9, pct: 32.1 },
        { name: "sasandra", votes: 8, pct: 28.6 },
      ],
    },
    {
      slug: "media-goda",
      title: "Медиа года",
      subtitle: "Голос сервера",
      total: 28,
      candidates: [
        { name: "WhiteSoulRR", votes: 24, pct: 85.7 },
        { name: "L0ki01Player", votes: 3, pct: 10.7 },
        { name: "BigSnake13400", votes: 1, pct: 3.6 },
      ],
    },
    {
      slug: "igrok-goda",
      title: "Игрок года",
      subtitle: "Сердце сезона",
      total: 28,
      candidates: [
        { name: "Ch1nazes26", votes: 8, pct: 28.6 },
        { name: "sasandra", votes: 5, pct: 17.9 },
        { name: "dinozavrikrikkk", votes: 4, pct: 14.3 },
      ],
    },
    {
      slug: "ledi-goda",
      title: "Леди года",
      subtitle: "Стиль и атмосфера",
      total: 29,
      candidates: [
        { name: "sasandra", votes: 14, pct: 48.3 },
        { name: "Kelajna", votes: 6, pct: 20.7 },
        { name: "Waferr_", votes: 5, pct: 17.2 },
      ],
    },
    {
      slug: "cheboksar-goda",
      title: "Чебоксар года",
      subtitle: "Человек-мем сезона",
      total: 25,
      candidates: [
        { name: "BigSnake13400", votes: 14, pct: 56 },
        { name: "Mish_8909", votes: 8, pct: 32 },
        { name: "goj12bb", votes: 3, pct: 12 },
      ],
    },
    {
      slug: "next-gen",
      title: "Next Gen",
      subtitle: "Новое поколение",
      total: 27,
      candidates: [
        { name: "sasandra", votes: 11, pct: 40.7 },
        { name: "L0ki01Player", votes: 6, pct: 22.2 },
        { name: "3_BOBER_3", votes: 5, pct: 18.5 },
      ],
    },
    {
      slug: "old-gen",
      title: "Old Gen",
      subtitle: "Первопроходцы",
      total: 27,
      candidates: [
        { name: "Lanzri", votes: 10, pct: 37 },
        { name: "vova_11643", votes: 8, pct: 29.6 },
        { name: "_Malutka_", votes: 5, pct: 18.5 },
      ],
    },
  ];

  const CERT_DIR = "certificates/";
  const VOTES_TOTAL = 192;

  const $ = (s) => document.querySelector(s);
  const slidesEl = $("#slides");
  const detailsEl = $("#details");
  const counterEl = $("#counter");
  const prevBtn = $("#prev");
  const nextBtn = $("#next");

  let index = 0;

  function esc(v) {
    return String(v == null ? "" : v)
      .replaceAll("&", "&amp;").replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  }

  function slug(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function certFile(nom, winner) {
    return CERT_DIR + "winner-" + nom.slug + "-" + slug(winner) + ".html";
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function renderSlides() {
    slidesEl.innerHTML = RESULTS.map((nom, i) =>
      '<article class="slide" data-slide="' + i + '">' +
        '<button class="slide__btn" type="button" data-open="' + i + '">' +
          '<span class="slide__num">0' + (i + 1) + "</span>" +
          '<h2 class="slide__title">' + esc(nom.title) + "</h2>" +
          '<span class="slide__sub">' + esc(nom.subtitle) + "</span>" +
          '<span class="slide__hint">Нажми, чтобы открыть итоги</span>' +
        "</button>" +
      "</article>"
    ).join("");
  }

  function renderDetails(nom) {
    const top = nom.candidates.slice(0, 3);
    const winner = top[0];
    const cert = certFile(nom, winner.name);

    let html = '<div class="details__head"><h3 class="details__title">' + esc(nom.title) +
      '</h3><button class="details__close" type="button" data-close>Скрыть</button></div>';
    html += '<div class="winner"><span class="winner__crown">✦</span><div class="winner__body">' +
      '<span class="winner__tag">Победитель</span>' +
      '<span class="winner__name">' + esc(winner.name) + "</span>" +
      '<span class="winner__pct">' + winner.pct + "%</span></div></div>";

    top.forEach((c, i) => {
      const isWin = i === 0;
      html += '<div class="row' + (isWin ? " row--win" : "") + '">' +
        '<span class="row__place">' + (i + 1) + "</span>" +
        '<div><div class="row__name">' + esc(c.name) + "</div>" +
        '<div class="row__bar"><span style="width:' + c.pct + '%"></span></div></div>' +
        '<span class="row__pct">' + c.pct + "%</span></div>";
    });

    html += '<div class="cert"><a class="btn btn--primary" href="' + cert + '" target="_blank" rel="noopener">Скачать сертификат</a>' +
      '<span class="cert__note">Именной сертификат победителя с подписью Art1Night</span></div>';

    detailsEl.innerHTML = html;
  }

  function show(next) {
    index = Math.max(0, Math.min(RESULTS.length - 1, next));
    slidesEl.querySelectorAll(".slide").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.slide) === index);
    });
    counterEl.textContent = pad(index + 1) + " / " + pad(RESULTS.length);
    prevBtn.disabled = index === 0;
    nextBtn.disabled = index === RESULTS.length - 1;
    detailsEl.classList.remove("is-open");
    detailsEl.innerHTML = "";
  }

  function openDetails(i) {
    renderDetails(RESULTS[i]);
    detailsEl.classList.add("is-open");
    detailsEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function bind() {
    prevBtn.addEventListener("click", () => show(index - 1));
    nextBtn.addEventListener("click", () => show(index + 1));

    slidesEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-open]");
      if (btn) openDetails(Number(btn.dataset.open));
    });

    detailsEl.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) {
        detailsEl.classList.remove("is-open");
        detailsEl.innerHTML = "";
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") show(index - 1);
      if (e.key === "ArrowRight") show(index + 1);
    });

    let sx = 0;
    const stage = $("#stage");
    stage.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 40) show(index + (dx < 0 ? 1 : -1));
    }, { passive: true });
  }

  $("#statVotes").textContent = String(VOTES_TOTAL);
  renderSlides();
  bind();
  show(0);
})();
