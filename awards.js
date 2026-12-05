/* VanillaNight Awards · Supabase */
(function () {
  "use strict";

  const SUPABASE_URL = "https://memeennruxbrbmajlaqg.supabase.co";
  const SUPABASE_KEY = "sb_publishable_WlLRBsPKBC9yyn9E3JmL2Q_8TYKp9Qy";

  const $ = (sel) => document.querySelector(sel);
  const listEl = $("#awardsList");
  const statusText = $("#awardsStatusText");
  const statusDot = $("#awardsDot");
  const voteCountEl = $("#awardsVoteCount");
  const nomCountEl = $("#awardsNomCount");
  const candCountEl = $("#awardsCandCount");
  const loginBtn = $("#awardsLogin");
  const logoutBtn = $("#awardsLogout");
  const userEl = $("#awardsUser");
  const toastEl = $("#awardsToast");

  let client = null;
  let toastTimer = null;

  const state = {
    session: null,
    settings: null,
    nominations: [],
    candidates: [],
    votes: new Map(),
    results: new Map(),
  };

  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-show"), 3200);
  }

  function esc(value) {
    return String(value == null ? "" : value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function initials(name) {
    const clean = String(name || "?").trim();
    return clean ? clean.slice(0, 2).toUpperCase() : "?";
  }

  function resultKey(nominationId, candidateId) {
    return nominationId + ":" + candidateId;
  }

  function plural(n, one, few, many) {
    const abs = Math.abs(n) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
  }

  function renderAuth() {
    const session = state.session;
    if (session && session.user) {
      const meta = session.user.user_metadata || {};
      const name = meta.full_name || meta.name || meta.user_name || meta.preferred_username || "Discord";
      const avatar = meta.avatar_url || "";
      userEl.hidden = false;
      userEl.innerHTML = (avatar ? '<img src="' + esc(avatar) + '" alt="">' : "") + "<span>" + esc(name) + "</span>";
      loginBtn.hidden = true;
      logoutBtn.hidden = false;
    } else {
      userEl.hidden = true;
      userEl.innerHTML = "";
      loginBtn.hidden = false;
      logoutBtn.hidden = true;
    }
  }

  function renderStatus() {
    if (!state.settings) {
      statusText.textContent = "База премии не настроена";
      statusDot.classList.add("awards-dot--closed");
      return;
    }
    const open = !!state.settings.voting_open;
    statusText.textContent = open ? "Голосование открыто" : "Голосование закрыто";
    statusDot.classList.toggle("awards-dot--closed", !open);
    voteCountEl.textContent = state.session ? String(state.votes.size) : "—";
    nomCountEl.textContent = String(state.nominations.length);
    candCountEl.textContent = String(state.candidates.length);
  }

  function resultsFor(nominationId, candidateId, total) {
    if (!state.settings || !state.settings.results_visible) return "";
    const count = state.results.get(resultKey(nominationId, candidateId)) || 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return (
      '<span class="cand__result">' +
        '<span class="cand__bar"><span style="width:' + pct + '%"></span></span>' +
        '<span class="cand__pct">' + count + " голосов · " + pct + "%</span>" +
      "</span>"
    );
  }

  function render() {
    renderStatus();
    renderAuth();

    if (!state.nominations.length) {
      listEl.innerHTML = '<div class="award-card"><div class="awards-empty">Номинации пока не добавлены.</div></div>';
      return;
    }

    const open = !!(state.settings && state.settings.voting_open);
    const resultsVisible = !!(state.settings && state.settings.results_visible);
    let html = "";

    state.nominations.forEach((nom, index) => {
      const candidates = state.candidates
        .filter((c) => c.nomination_id === nom.id)
        .sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.name).localeCompare(String(b.name), "ru"));

      const total = candidates.reduce((sum, c) => sum + (state.results.get(resultKey(nom.id, c.id)) || 0), 0);

      html += '<article class="award-card award-card--' + esc(nom.slug || "") + '">';
      html += '<div class="award-card__cover">';
      html += '<span class="award-card__cover-num">0' + (index + 1) + "</span>";
      html += '<span class="award-card__cover-body"><span class="award-card__cover-kicker">Номинация</span><h2>' + esc(nom.title) + "</h2></span>";
      html += '<span class="award-card__cover-count">' + candidates.length + " " + plural(candidates.length, "кандидат", "кандидата", "кандидатов") + "</span>";
      html += "</div>";
      html += '<div class="award-card__body">';
      if (nom.description) html += '<p class="award-card__desc">' + esc(nom.description) + "</p>";

      if (!candidates.length) {
        html += '<p class="award-results-note">Кандидаты пока не добавлены.</p>';
      } else {
        html += '<div class="candidates">';
        candidates.forEach((cand) => {
          const voted = state.votes.get(nom.id) === cand.id;
          const avatar = cand.avatar_url
            ? '<img class="cand__avatar" src="' + esc(cand.avatar_url) + '" alt="" loading="lazy">'
            : '<span class="cand__avatar">' + esc(initials(cand.name)) + "</span>";
          html +=
            '<button class="cand' + (voted ? " is-voted" : "") + '" type="button" data-nom="' + esc(nom.id) + '" data-cand="' + esc(cand.id) + '"' +
              (open ? "" : " disabled") + ">" +
              avatar +
              '<span class="cand__body">' +
                '<span class="cand__name">' + esc(cand.name) + "</span>" +
                (cand.note ? '<span class="cand__note">' + esc(cand.note) + "</span>" : "") +
                resultsFor(nom.id, cand.id, total) +
              "</span>" +
              (voted ? '<span class="cand__check">Ваш голос</span>' : "") +
            "</button>";
        });
        html += "</div>";
      }

      if (open && !resultsVisible) {
        html += '<p class="award-results-note">Итоги откроются после закрытия голосования.</p>';
      }
      html += "</div></article>";
    });

    listEl.innerHTML = html;
  }

  async function loadVotes() {
    if (!state.session) {
      state.votes = new Map();
      state.results = new Map();
      return;
    }
    const { data, error } = await client
      .from("awards_votes")
      .select("nomination_id,candidate_id");
    if (error) {
      console.warn("votes", error.message);
      state.votes = new Map();
      return;
    }
    state.votes = new Map((data || []).map((v) => [v.nomination_id, v.candidate_id]));
  }

  async function loadResults() {
    if (!state.settings || !state.settings.results_visible) {
      state.results = new Map();
      return;
    }
    const { data, error } = await client.rpc("awards_results");
    if (error) {
      console.warn("results", error.message);
      state.results = new Map();
      return;
    }
    state.results = new Map((data || []).map((r) => [resultKey(r.nomination_id, r.candidate_id), Number(r.votes) || 0]));
  }

  async function loadAll() {
    statusText.textContent = "Загружаем голосование…";
    const { data: settings, error: settingsError } = await client
      .from("awards_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (settingsError || !settings) {
      statusText.textContent = "База премии не настроена";
      statusDot.classList.add("awards-dot--closed");
      listEl.innerHTML = '<div class="award-card"><div class="awards-empty">Не удалось загрузить настройки. Проверь, что SQL из awards.sql выполнен.</div></div>';
      console.error(settingsError);
      return;
    }
    state.settings = settings;

    const [{ data: nominations, error: nominationsError }, { data: candidates, error: candidatesError }] = await Promise.all([
      client.from("awards_nominations").select("id,slug,title,description,sort").eq("active", true).order("sort"),
      client.from("awards_candidates").select("id,nomination_id,name,note,avatar_url,sort").eq("active", true).order("sort"),
    ]);

    if (nominationsError || candidatesError) {
      console.error(nominationsError || candidatesError);
      listEl.innerHTML = '<div class="award-card"><div class="awards-empty">Не удалось загрузить номинации.</div></div>';
      return;
    }

    state.nominations = nominations || [];
    state.candidates = candidates || [];
    await loadVotes();
    await loadResults();
    render();
  }

  async function castVote(nominationId, candidateId) {
    if (!state.settings || !state.settings.voting_open) {
      toast("Голосование закрыто.");
      return;
    }
    if (!state.session) {
      toast("Сначала войди через Discord.");
      await login();
      return;
    }

    const current = state.votes.get(nominationId);
    if (current === candidateId) {
      const { error } = await client
        .from("awards_votes")
        .delete()
        .eq("user_id", state.session.user.id)
        .eq("nomination_id", nominationId);
      if (error) {
        toast("Не удалось убрать голос: " + error.message);
        return;
      }
      toast("Голос убран.");
    } else {
      const { error } = await client.from("awards_votes").upsert(
        {
          user_id: state.session.user.id,
          nomination_id: nominationId,
          candidate_id: candidateId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,nomination_id" }
      );
      if (error) {
        toast("Не удалось сохранить голос: " + error.message);
        return;
      }
      toast("Голос сохранён.");
    }

    await loadVotes();
    await loadResults();
    render();
  }

  async function login() {
    if (!client) {
      toast("Supabase не подключён.");
      return;
    }
    const { error } = await client.auth.signInWithOAuth({
      provider: "discord",
      options: { redirectTo: location.origin + location.pathname },
    });
    if (error) toast("Ошибка входа: " + error.message);
  }

  async function logout() {
    if (!client) return;
    await client.auth.signOut();
    state.session = null;
    await loadAll();
  }

  function bind() {
    loginBtn.addEventListener("click", login);
    logoutBtn.addEventListener("click", logout);

    listEl.addEventListener("click", (event) => {
      const button = event.target.closest(".cand");
      if (!button) return;
      castVote(button.dataset.nom, button.dataset.cand);
    });
  }

  async function init() {
    bind();

    if (!window.supabase) {
      statusText.textContent = "Не загрузился клиент Supabase";
      listEl.innerHTML = '<div class="award-card"><div class="awards-empty">Проверь подключение к интернету и обнови страницу.</div></div>';
      return;
    }

    try {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
    } catch (e) {
      statusText.textContent = "Ошибка подключения Supabase";
      console.error(e);
      return;
    }

    const { data: sessionData } = await client.auth.getSession();
    state.session = sessionData.session || null;
    renderAuth();

    client.auth.onAuthStateChange(async (_event, session) => {
      state.session = session || null;
      renderAuth();
      await loadAll();
    });

    await loadAll();
  }

  init();
})();
