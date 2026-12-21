/*
 * VanillaNight: До рассвета — интерфейс, звук, хроника и игровой цикл.
 * Движок лежит в engine.js, отрисовка — в render.js.
 */
(function () {
  'use strict';

  const E = window.DawnEngine;
  const R = window.DawnRender;
  const $ = function (id) { return document.getElementById(id); };
  if (!E || !R) {
    document.body.insertAdjacentHTML('beforeend', '<p style="padding:24px;color:#fff">Не удалось загрузить игру: обновите страницу.</p>');
    return;
  }

  const STORAGE_KEY = 'vn-dawn-v1';
  const NIGHT_WORD = ['ночь', 'ночи', 'ночей'];
  const EMBER_WORD = ['искра', 'искры', 'искр'];
  const ENEMY_WORD = ['враг', 'врага', 'врагов'];
  const ICON_BY_TYPE = { torch: 'i-torch', wolf: 'i-wolf', beacon: 'i-beacon', wall: 'i-wall', spikes: 'i-spikes' };
  const ENEMY_ORDER = ['zombie', 'skeleton', 'creeper', 'ghost', 'witch', 'boss', 'lanzri'];
  const TOOL_RGB = { torch: '251,191,36', wolf: '196,214,245', beacon: '103,232,249', wall: '214,165,107', spikes: '196,181,253' };
  const LB_KEY = 'vndawn-lb-09d4a6dfdc4a0fc64cb25e05';
  const LB_READ = 'https://textdb.online/' + LB_KEY;
  const LB_UPDATE = 'https://textdb.online/update';
  const LB_KEEP = 100;
  const OUTBOX_KEY = 'vn-dawn-outbox-v1';

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function plural(n, forms) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }
  function fmtClock(sec) {
    const s = Math.max(0, Math.ceil(sec));
    return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }
  function fmtScore(n) { return Number(n).toLocaleString('ru-RU'); }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function hexToRgba(hex, alpha) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(function (c) { return c + c; }).join('') : h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }
  function cleanName(v) {
    const s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
    return s || 'Путник';
  }
  function makeId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  /* ------------------------------------------------------------------ */
  /*  Профиль (localStorage)                                             */
  /* ------------------------------------------------------------------ */

  let profile = { name: '', sound: true, records: [] };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        if (typeof p.name === 'string') profile.name = p.name.slice(0, 16);
        if (typeof p.sound === 'boolean') profile.sound = p.sound;
        if (Array.isArray(p.records)) {
          profile.records = p.records.filter(function (r) {
            return r && typeof r.score === 'number' && typeof r.nights === 'number' && typeof r.name === 'string';
          });
          profile.records.sort(recordSort);
          profile.records = profile.records.slice(0, 10);
        }
      }
    }
  } catch (e) { /* localStorage может быть недоступен — играем без него */ }

  function recordSort(a, b) {
    return (b.score - a.score) || ((b.victory ? 1 : 0) - (a.victory ? 1 : 0)) || (b.nights - a.nights);
  }
  function saveProfile() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(profile)); } catch (e) { /* ignore */ }
  }
  function addRecord() {
    const rec = {
      id: makeId(),
      name: cleanName(profile.name),
      score: E.computeScore(run),
      nights: run.nightsCleared,
      victory: run.phase === 'victory',
      kills: run.kills,
      hearts: run.hearts,
      seedKey: run.seedKey,
      mapIndex: run.mapIndex,
      at: Date.now(),
    };
    const prevBest = profile.records.length ? profile.records[0].score : -1;
    profile.records.push(rec);
    profile.records.sort(recordSort);
    profile.records = profile.records.slice(0, 10);
    saveProfile();
    return { isRecord: rec.score > 0 && rec.score > prevBest, rank: profile.records.indexOf(rec), rec: rec };
  }
  function dateLabelForKey(seedKey) {
    const d = new Date(seedKey + 'T12:00:00Z');
    if (isNaN(d.getTime())) return seedKey || '';
    return E.dailyInfo(d).label;
  }
  function updateBestLine() {
    const rec = profile.records[0];
    if (!rec) {
      setText($('bestLine'), 'Рекордов пока нет — самое время начать.');
      return;
    }
    setText($('bestLine'), 'Лучший забег: ' + fmtScore(rec.score) + ' очков · ' + rec.nights + ' ' + plural(rec.nights, NIGHT_WORD) + ' · ' + rec.name);
  }

  /* ------------------------------------------------------------------ */
  /*  Общая таблица лидеров (TextDB.online, без сервера)                  */
  /* ------------------------------------------------------------------ */

  function sortBoard(a, b) {
    return (b.score - a.score) || ((b.victory ? 1 : 0) - (a.victory ? 1 : 0)) || (b.nights - a.nights) || (a.at - b.at);
  }

  function sanitizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const score = Number(raw.score);
    if (!isFinite(score) || score < 0 || score > 10000000) return null;
    const name = cleanName(raw.name);
    const nights = clamp(Math.floor(Number(raw.nights) || 0), 0, E.TOTAL_NIGHTS);
    const kills = clamp(Math.floor(Number(raw.kills) || 0), 0, 100000);
    const hearts = clamp(Math.floor(Number(raw.hearts) || 0), 0, 10);
    const victory = !!raw.victory;
    const seedKey = typeof raw.seedKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.seedKey) ? raw.seedKey : '';
    let mapIndex = Number.isInteger(raw.mapIndex) ? raw.mapIndex : 0;
    mapIndex = ((mapIndex % E.MAPS.length) + E.MAPS.length) % E.MAPS.length;
    const at = Number.isFinite(Number(raw.at)) ? Number(raw.at) : 0;
    const id = (typeof raw.id === 'string' && raw.id.length >= 4 && raw.id.length <= 64)
      ? raw.id
      : 'local-' + E.hashStr(name + '|' + score + '|' + seedKey + '|' + at).toString(36);
    return { id: id, name: name, score: score, nights: nights, victory: victory, kills: kills, hearts: hearts, seedKey: seedKey, mapIndex: mapIndex, at: at };
  }

  function mergeBoard(list) {
    const byId = new Map();
    (list || []).forEach(function (raw) {
      const e = sanitizeEntry(raw);
      if (e) byId.set(e.id, e);
    });
    return Array.from(byId.values()).sort(sortBoard).slice(0, LB_KEEP);
  }

  function readOutbox() {
    try {
      const a = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]');
      return Array.isArray(a) ? a.map(sanitizeEntry).filter(Boolean).slice(0, 20) : [];
    } catch (e) { return []; }
  }
  function writeOutbox(list) {
    try { localStorage.setItem(OUTBOX_KEY, JSON.stringify((list || []).slice(0, 20))); } catch (e) { /* ignore */ }
  }

  async function fetchBoard() {
    const r = await fetch(LB_READ + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('board http ' + r.status);
    const text = await r.text();
    if (!text || !text.trim()) return [];
    const obj = JSON.parse(text);
    const arr = Array.isArray(obj) ? obj : (obj && Array.isArray(obj.entries) ? obj.entries : []);
    return mergeBoard(arr);
  }

  async function writeBoard(entries) {
    const payload = JSON.stringify({ v: 1, updatedAt: Date.now(), entries: entries });
    const body = 'key=' + encodeURIComponent(LB_KEY) + '&value=' + encodeURIComponent(payload);
    const r = await fetch(LB_UPDATE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body,
    });
    if (!r.ok) throw new Error('update http ' + r.status);
    let j = null;
    try { j = await r.json(); } catch (e) { /* ignore */ }
    if (!j || j.status !== 1) throw new Error('update rejected');
  }

  async function submitEntry(raw) {
    const entry = sanitizeEntry(raw);
    if (!entry) return true;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const current = await fetchBoard();
        if (current.some(function (e) { return e.id === entry.id; })) return true;
        const merged = mergeBoard(current.concat([entry]));
        await writeBoard(merged);
        await sleep(280 + attempt * 320);
        const stored = await fetchBoard();
        if (stored.some(function (e) { return e.id === entry.id; })) return true;
        if (stored.length >= LB_KEEP) return true;
      } catch (e) { /* сеть недоступна — попробуем ещё раз */ }
      await sleep(420 * (attempt + 1));
    }
    return false;
  }

  function queueOutbox(entry) {
    const clean = sanitizeEntry(entry);
    if (!clean) return;
    const q = readOutbox();
    if (!q.some(function (e) { return e.id === clean.id; })) q.push(clean);
    writeOutbox(q);
  }

  let outboxFlushing = false;
  async function flushOutbox() {
    if (outboxFlushing) return;
    const q = readOutbox();
    if (!q.length) return;
    outboxFlushing = true;
    try {
      const left = q.slice();
      while (left.length) {
        const ok = await submitEntry(left[0]);
        if (!ok) break;
        left.shift();
        writeOutbox(left);
      }
    } finally { outboxFlushing = false; }
  }

  function submitRecord(entry) {
    if (!entry) return;
    submitEntry(entry).then(function (ok) {
      if (ok) {
        writeOutbox(readOutbox().filter(function (e) { return e.id !== entry.id; }));
      } else {
        queueOutbox(entry);
      }
    }).catch(function () { queueOutbox(entry); });
  }

  /* ------------------------------------------------------------------ */
  /*  Звук (Web Audio, без файлов)                                       */
  /* ------------------------------------------------------------------ */

  let audioCtx = null;
  let masterGain = null;
  let noiseBuf = null;

  function getAudio() {
    if (!profile.sound) return null;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.32;
        masterGain.connect(audioCtx.destination);
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }
  function tone(freq, dur, type, vol, delay, endFreq) {
    const c = getAudio();
    if (!c) return;
    try {
      const t = c.currentTime + (delay || 0);
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.07), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(masterGain);
      o.start(t);
      o.stop(t + dur + 0.04);
    } catch (e) { /* ignore */ }
  }
  function noise(dur, vol, freq, q, delay) {
    const c = getAudio();
    if (!c) return;
    try {
      if (!noiseBuf) {
        noiseBuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.5), c.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const t = c.currentTime + (delay || 0);
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const filt = c.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = freq || 800;
      filt.Q.value = q || 0.8;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.05), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(masterGain);
      src.start(t);
      src.stop(t + dur + 0.03);
    } catch (e) { /* ignore */ }
  }

  const lastSoundAt = {};
  const SOUND_THROTTLE = { torch: 100, wolf: 75, beacon: 110, kill: 60, wallHit: 140, spikes: 90, hex: 140 };

  function playSound(name) {
    if (!profile.sound) return;
    const now = performance.now();
    const min = SOUND_THROTTLE[name] || 0;
    if (min && lastSoundAt[name] && now - lastSoundAt[name] < min) return;
    if (min) lastSoundAt[name] = now;
    switch (name) {
      case 'click': tone(660, 0.05, 'triangle', 0.03, 0, 560); break;
      case 'start': tone(261.6, 0.35, 'triangle', 0.1); tone(392, 0.4, 'triangle', 0.07, 0.07); tone(523.3, 0.45, 'sine', 0.04, 0.14); noise(0.35, 0.035, 420, 0.6); break;
      case 'build': noise(0.07, 0.06, 850, 0.8); tone(392, 0.12, 'triangle', 0.1, 0, 587); tone(587, 0.15, 'triangle', 0.07, 0.06, 784); break;
      case 'sell': tone(440, 0.1, 'triangle', 0.08, 0, 260); tone(280, 0.14, 'triangle', 0.06, 0.07, 190); break;
      case 'deny': tone(150, 0.09, 'square', 0.045); tone(118, 0.12, 'square', 0.04, 0.1); break;
      case 'torch': noise(0.14, 0.032, 520, 0.6); break;
      case 'wolf': tone(270, 0.055, 'triangle', 0.03, 0, 340); break;
      case 'beacon': tone(900, 0.09, 'sine', 0.028, 0, 1500); break;
      case 'spikes': noise(0.1, 0.045, 1600, 1.3); break;
      case 'kill': noise(0.1, 0.06, 260, 0.7); tone(130, 0.12, 'triangle', 0.05, 0, 70); break;
      case 'wallHit': noise(0.08, 0.032, 190, 0.7); break;
      case 'wallBreak': noise(0.25, 0.11, 240, 0.6); tone(110, 0.25, 'sawtooth', 0.055, 0, 55); break;
      case 'heart': tone(110, 0.5, 'sine', 0.28, 0, 45); tone(165, 0.35, 'triangle', 0.12, 0, 60); noise(0.3, 0.15, 160, 0.5); break;
      case 'ward': tone(520, 0.12, 'sine', 0.08, 0, 780); tone(780, 0.18, 'sine', 0.06, 0.09, 1040); break;
      case 'night': tone(196, 0.8, 'triangle', 0.11); tone(293.7, 0.8, 'sine', 0.06, 0.02); tone(392, 0.6, 'sine', 0.035, 0.12); noise(0.8, 0.04, 300, 0.4); break;
      case 'bossSpawn': tone(98, 0.9, 'sawtooth', 0.1, 0, 55); tone(146.8, 0.7, 'triangle', 0.08, 0.15, 73); noise(0.5, 0.09, 180, 0.6); break;
      case 'bossKill': tone(392, 0.25, 'triangle', 0.11); tone(523.3, 0.25, 'triangle', 0.1, 0.08); tone(784, 0.4, 'triangle', 0.1, 0.16); noise(0.3, 0.08, 500, 0.7); break;
      case 'nimbus': [523.3, 784, 1046.5, 1318.5].forEach(function (f, i) { tone(f, 0.28, 'sine', 0.065, i * 0.055); }); noise(0.45, 0.045, 1800, 1.2); break;
      case 'hex': tone(330, 0.22, 'sine', 0.045, 0, 170); noise(0.14, 0.03, 1300, 1.2); break;
      case 'bossEnrage': tone(90, 0.8, 'sawtooth', 0.11, 0, 45); tone(180, 0.6, 'square', 0.045, 0.1, 70); noise(0.5, 0.08, 220, 0.5); break;
      case 'summon': tone(146.8, 0.35, 'triangle', 0.08, 0, 130); tone(196, 0.35, 'triangle', 0.07, 0.12); noise(0.3, 0.05, 300, 0.6); break;
      case 'rewrite': [392, 329.6, 261.6, 392].forEach(function (f, i) { tone(f, 0.2, 'sine', 0.06, i * 0.08); }); noise(0.3, 0.04, 900, 1); break;
      case 'dawn': [523.3, 659.3, 784, 1046.5].forEach(function (f, i) { tone(f, 0.24, 'triangle', 0.07, i * 0.095); }); break;
      case 'reward': tone(523.3, 0.16, 'sine', 0.05); tone(784, 0.22, 'sine', 0.045, 0.08); break;
      case 'choose': tone(660, 0.1, 'triangle', 0.075); tone(880, 0.12, 'triangle', 0.06, 0.07); tone(1320, 0.2, 'sine', 0.05, 0.14); break;
      case 'win': [523.3, 659.3, 784, 1046.5, 1318.5].forEach(function (f, i) { tone(f, 0.36, 'triangle', 0.09, i * 0.13); }); tone(392, 1.4, 'sine', 0.055, 0.2); tone(523.3, 1.4, 'sine', 0.045, 0.2); break;
      case 'lose': [220, 174.6, 130.8, 98].forEach(function (f, i) { tone(f, 0.55, 'sawtooth', 0.055, i * 0.22); tone(f / 2, 0.55, 'sine', 0.06, i * 0.22); }); break;
      default: break;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Состояние и ссылки                                                 */
  /* ------------------------------------------------------------------ */

  const board = $('board');
  const boardWrap = $('boardWrap');
  const modalLayer = $('modalLayer');
  const site = $('site');
  const modalEls = {
    menu: $('menuModal'), help: $('helpModal'), pause: $('pauseModal'),
    reward: $('rewardModal'), final: $('finalModal'), records: $('recordsModal'),
  };
  const DISMISSIBLE = { help: true, pause: true, records: true };
  const renderer = R.create(board);

  let daily = E.dailyInfo(new Date());
  let run = E.newRun({ seedKey: daily.key, mapIndex: daily.mapIndex });
  let tool = null;
  let hover = null;
  let gameSpeed = 1;
  let lightMix = 0;
  let shake = 0;
  let animTime = 0;
  let activeModal = null;
  let modalReturnFocus = null;
  let helpBackTo = null;
  let finalized = false;
  let lastFinal = null;
  let lastHeartSig = '';
  let lastForecastKey = '';
  let lastUpgradesSig = '';
  let lastTs = 0;
  let boardToastTimer = 0;
  let announceTimer = 0;
  let toastTimer = 0;
  let shareTimer = 0;
  let shopCards = [];
  const lastShopState = {};

  const els = {
    hudNight: $('hudNight'), hudHearts: $('hudHearts'), hudEmbers: $('hudEmbers'), hudEmbersWord: $('hudEmbersWord'),
    hudPhase: $('hudPhase'), hudPhaseLabel: $('hudPhaseLabel'), hudTimer: $('hudTimer'),
    speedBtn: $('speedBtn'), pauseBtn: $('pauseBtn'), demolishBtn: $('demolishBtn'), startNightBtn: $('startNightBtn'),
    nimbusBtn: $('nimbusBtn'), nimbusState: $('nimbusState'), upgradeList: $('upgradeList'), upgradeEmpty: $('upgradeEmpty'),
    startNightLabel: $('startNightLabel'), hint: $('hint'), bossBar: $('bossBar'), bossFill: $('bossFill'), bossHp: $('bossHp'), bossName: $('bossName'),
    boardToast: $('boardToast'), boardAnnounce: $('boardAnnounce'), toast: $('toast'),
    forecastTitle: $('forecastTitle'), forecastList: $('forecastList'), forecastTip: $('forecastTip'), forecastMod: $('forecastMod'),
    statNights: $('statNights'), statKills: $('statKills'), statBuilds: $('statBuilds'), bestLine: $('bestLine'),
    dayLabel: $('dayLabel'), daySeed: $('daySeed'), soundBtn: $('soundBtn'), soundLabel: $('soundLabel'),
    soundIconUse: $('soundIconUse'), helpBtn: $('helpBtn'), recordsBtn: $('recordsBtn'),
    nameInput: $('nameInput'), startBtn: $('startBtn'), menuBest: $('menuBest'), menuFine: $('menuFine'),
    menuHelpBtn: $('menuHelpBtn'), helpClose: $('helpClose'), recordsClose: $('recordsClose'),
    pauseResume: $('pauseResume'), pauseRestart: $('pauseRestart'),
    rewardTitle: $('rewardTitle'), rewardEyebrow: $('rewardEyebrow'), rewardLead: $('rewardLead'),
    rewardSummary: $('rewardSummary'), rewardCards: $('rewardCards'),
    finalEl: $('finalModal'), finalEmblem: $('finalEmblem'), finalEyebrow: $('finalEyebrow'), finalTitle: $('finalTitle'),
    finalLead: $('finalLead'), finalStats: $('finalStats'), finalRecord: $('finalRecord'), againBtn: $('againBtn'), shareBtn: $('shareBtn'),
    recordsList: $('recordsList'), recordsEmpty: $('recordsEmpty'), leaderboardRefresh: $('leaderboardRefresh'),
    helpTowers: $('helpTowers'), helpEnemies: $('helpEnemies'),
  };

  /* ------------------------------------------------------------------ */
  /*  Сборка магазина и справки                                          */
  /* ------------------------------------------------------------------ */

  function buildShop() {
    const shop = $('shop');
    shop.innerHTML = E.BUILDING_ORDER.map(function (type, i) {
      const b = E.BUILDINGS[type];
      return '<button class="shop-card" type="button" data-type="' + type + '" aria-pressed="false" title="' + b.name + ' — ' + b.desc + '">' +
        '<span class="shop-card__top"><span class="shop-card__icon"><svg class="ico" aria-hidden="true"><use href="#' + ICON_BY_TYPE[type] + '"></use></svg></span>' +
        '<span class="shop-card__cost"><i aria-hidden="true">✦</i><span data-cost>' + b.cost + '</span></span></span>' +
        '<span class="shop-card__name">' + b.name + '</span>' +
        '<span class="shop-card__role">' + b.role + '</span>' +
        '<kbd>' + (i + 1) + '</kbd></button>';
    }).join('');
    shopCards = Array.prototype.slice.call(shop.querySelectorAll('.shop-card'));
  }

  function buildHelp() {
    els.helpTowers.innerHTML = E.BUILDING_ORDER.map(function (type) {
      const b = E.BUILDINGS[type];
      return '<li class="help-item"><span class="help-item__icon"><svg class="ico" aria-hidden="true"><use href="#' + ICON_BY_TYPE[type] + '"></use></svg></span>' +
        '<div><b>' + b.name + '<i>' + b.cost + ' искр</i></b><small>' + b.desc + '</small></div></li>';
    }).join('');
    els.helpEnemies.innerHTML = ENEMY_ORDER.map(function (type) {
      const d = E.ENEMIES[type];
      return '<li class="help-item"><span class="help-item__icon" style="color:' + d.color + ';background:' + hexToRgba(d.color, 0.12) + '">◆</span>' +
        '<div><b>' + d.name + '</b><small>' + d.role + '. Урон костру: ' + d.heartDamage + '.</small></div></li>';
    }).join('');
  }

  /* ------------------------------------------------------------------ */
  /*  Модальные окна                                                     */
  /* ------------------------------------------------------------------ */

  function showModal(name, focusSel, opts) {
    opts = opts || {};
    if (!activeModal) modalReturnFocus = document.activeElement;
    Object.keys(modalEls).forEach(function (k) { modalEls[k].hidden = (k !== name); });
    modalLayer.hidden = false;
    activeModal = name;
    helpBackTo = opts.helpBack || null;
    site.inert = true;
    const modal = modalEls[name];
    let target = focusSel ? modal.querySelector(focusSel) : null;
    if (!target) target = modal.querySelector('button:not([disabled]), a[href], input:not([disabled])');
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    }
  }

  function hideModal(opts) {
    opts = opts || {};
    if (!activeModal) return;
    const closing = activeModal;
    const backTo = helpBackTo;
    helpBackTo = null;
    modalEls[closing].hidden = true;
    modalLayer.hidden = true;
    activeModal = null;
    site.inert = false;
    if (!opts.force && closing === 'help' && backTo) {
      showModal(backTo, backTo === 'menu' ? '#startBtn' : null);
      return;
    }
    if (!opts.noFocus) {
      const target = modalReturnFocus;
      if (target && document.contains(target) && typeof target.focus === 'function') {
        try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
      }
    }
  }

  function openPause() {
    if (activeModal || !run) return;
    if (run.phase !== 'day' && run.phase !== 'night') return;
    showModal('pause', '#pauseResume');
  }

  function openHelp(backTo) {
    showModal('help', '#helpClose', { helpBack: backTo || null });
  }

  /* ------------------------------------------------------------------ */
  /*  Тосты и объявления                                                 */
  /* ------------------------------------------------------------------ */

  function showBoardToast(text, ms) {
    els.boardToast.textContent = text;
    els.boardToast.classList.add('is-show');
    clearTimeout(boardToastTimer);
    boardToastTimer = setTimeout(function () { els.boardToast.classList.remove('is-show'); }, ms || 1700);
  }
  function hideBoardToast() {
    clearTimeout(boardToastTimer);
    els.boardToast.classList.remove('is-show');
  }
  function showToast(text, ms) {
    els.toast.textContent = text;
    els.toast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('is-show'); }, ms || 2300);
  }
  function announce(text, opts) {
    opts = opts || {};
    els.boardAnnounce.textContent = text;
    els.boardAnnounce.classList.toggle('is-boss', !!opts.boss);
    els.boardAnnounce.classList.add('is-show');
    clearTimeout(announceTimer);
    announceTimer = setTimeout(function () { els.boardAnnounce.classList.remove('is-show'); }, opts.ms || 1900);
  }
  function hideAnnounce() {
    clearTimeout(announceTimer);
    els.boardAnnounce.classList.remove('is-show');
  }

  /* ------------------------------------------------------------------ */
  /*  Запуск нового забега, старт и финал                                */
  /* ------------------------------------------------------------------ */

  function updateDailyCard() {
    const map = E.getMap(run);
    els.dayLabel.textContent = daily.label;
    els.daySeed.textContent = 'Лес «' + map.name + '» · сид ' + daily.seedShort;
  }

  function startNewRun(opts) {
    opts = opts || {};
    daily = E.dailyInfo(new Date());
    run = E.newRun({ seedKey: daily.key, mapIndex: daily.mapIndex });
    tool = null; hover = null; gameSpeed = 1; lightMix = 0; shake = 0; finalized = false;
    lastHeartSig = ''; lastForecastKey = ''; lastUpgradesSig = '';
    hideBoardToast(); hideAnnounce();
    els.bossBar.hidden = true;
    els.rewardCards.textContent = '';
    if (activeModal) hideModal({ noFocus: true, force: true });
    updateDailyCard();
    updateBestLine();
    syncSoundUI();
    syncUI(true);
    if (opts.welcome) playSound('start');
  }

  function showMenu() {
    els.nameInput.value = profile.name || '';
    const rec = profile.records[0];
    els.menuBest.hidden = !rec;
    els.menuBest.textContent = rec
      ? 'Лучший забег: ' + fmtScore(rec.score) + ' очков · ' + rec.nights + ' ' + plural(rec.nights, NIGHT_WORD) + ' · ' + rec.name
      : '';
    els.menuFine.textContent = 'Ночь дня · ' + daily.label + ' · лес «' + E.getMap(run).name + '» · сид ' + daily.seedShort + ' · вайтлист не нужен';
    showModal('menu', '#startBtn');
  }

  function chooseTool(type) {
    if (!run || activeModal || run.phase !== 'day') return;
    if (tool === type) {
      tool = null;
      hideBoardToast();
      playSound('click');
      syncUI();
      return;
    }
    if (type !== 'demolish') {
      const cost = E.costOf(run, type);
      if (run.embers < cost) {
        showBoardToast('Не хватает искр: нужно ' + cost, 1600);
        playSound('deny');
        return;
      }
    }
    tool = type;
    hideBoardToast();
    playSound('click');
    syncUI();
  }

  function consumeEvents() {
    const events = E.takeEvents(run);
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev) {
        case 'build': playSound('build'); break;
        case 'sell': playSound('sell'); break;
        case 'nightStart':
          playSound('night');
          hideBoardToast();
          {
            const nmod = E.getNightModifier(run.night);
            announce(run.night >= 7 ? nmod.name : 'Ночь ' + run.night, { boss: run.night >= 7, ms: 1900 });
          }
          break;
        case 'dawn':
          if (run.phase === 'reward') playSound('dawn');
          break;
        case 'choose': playSound('choose'); break;
        case 'heart':
          shake = Math.max(shake, 9);
          playSound('heart');
          break;
        case 'ward': playSound('ward'); break;
        case 'torch': playSound('torch'); break;
        case 'wolf': playSound('wolf'); break;
        case 'beacon': playSound('beacon'); break;
        case 'spikes': playSound('spikes'); break;
        case 'kill': playSound('kill'); break;
        case 'wallHit': playSound('wallHit'); break;
        case 'wallBreak':
          shake = Math.max(shake, 4);
          playSound('wallBreak');
          break;
        case 'bossSpawn':
          shake = Math.max(shake, 5);
          playSound('bossSpawn');
          announce('Бишкек вышел на тропу!', { boss: true, ms: 2100 });
          break;
        case 'bossKill':
          shake = Math.max(shake, 7);
          playSound('bossKill');
          announce('Бишкек пал!', { ms: 1700 });
          break;
        case 'nimbus':
          shake = Math.max(shake, 5);
          playSound('nimbus');
          break;
        case 'hex': playSound('hex'); break;
        case 'bossEnrage':
          shake = Math.max(shake, 8);
          playSound('bossEnrage');
          announce('Бишкек в ярости!', { boss: true, ms: 1700 });
          break;
        case 'lanzriSpawn':
          shake = Math.max(shake, 6);
          playSound('bossSpawn');
          announce('Lanzri вышел на тропу!', { boss: true, ms: 2100 });
          break;
        case 'lanzriSummon':
          shake = Math.max(shake, 4);
          playSound('summon');
          announce('Lanzri зовёт подкрепление!', { boss: true, ms: 1400 });
          break;
        case 'lanzriRewrite':
          shake = Math.max(shake, 6);
          playSound('rewrite');
          announce('Lanzri переписал историю!', { boss: true, ms: 1600 });
          break;
        case 'lanzriKill':
          shake = Math.max(shake, 8);
          playSound('bossKill');
          announce('Lanzri пал!', { ms: 1700 });
          break;
        case 'lanzriHex': playSound('hex'); break;
        default: break;
      }
    }
  }

  function startNightFromButton() {
    if (!run || activeModal || run.phase !== 'day') return;
    tool = null; hover = null;
    hideBoardToast();
    E.startNight(run);
    consumeEvents();
    syncUI(true);
  }

  function activateNimbus() {
    if (!run || activeModal) return;
    if (run.phase !== 'night') {
      showBoardToast('Нимб доступен только ночью', 1300);
      return;
    }
    if (E.useNimbus(run)) {
      consumeEvents();
      syncUI(true);
    } else {
      showBoardToast('Нимб ещё не готов', 1200);
      playSound('deny');
    }
  }

  function showRewardModal() {
    const loot = run.lastLoot || { bonus: 0, kills: run.nightKills };
    els.rewardTitle.textContent = 'Ночь ' + run.night + ' пережита';
    els.rewardEyebrow.textContent = run.night >= E.TOTAL_NIGHTS - 1 ? 'Последний рассвет перед бурей' : 'Рассвет близко';
    els.rewardLead.textContent = 'Тьма отступила. Выбери одну карту — она останется до конца забега.';
    els.rewardSummary.textContent = '';
    const chips = [
      { text: '+' + loot.bonus + ' ' + plural(loot.bonus, EMBER_WORD) + ' за ночь', cls: '' },
      { text: 'убито ' + loot.kills + ' ' + plural(loot.kills, ENEMY_WORD), cls: '' },
      { text: 'сердец осталось: ' + run.hearts + ' из ' + run.maxHearts, cls: 'reward-chip--heart' },
    ];
    chips.forEach(function (c) {
      const s = document.createElement('span');
      s.className = 'reward-chip' + (c.cls ? ' ' + c.cls : '');
      s.textContent = c.text;
      els.rewardSummary.appendChild(s);
    });
    els.rewardCards.textContent = '';
    run.rewardIds.forEach(function (id) {
      const card = E.CARD_BY_ID[id];
      if (!card) return;
      const prev = run.up[id] || 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'reward-card';
      btn.setAttribute('data-card-id', id);
      btn.setAttribute('aria-label', card.name + ' — ' + card.text);
      const icon = document.createElement('span');
      icon.className = 'reward-card__icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = card.icon;
      const name = document.createElement('span');
      name.className = 'reward-card__name';
      name.textContent = card.name;
      const text = document.createElement('span');
      text.className = 'reward-card__text';
      text.textContent = card.text;
      const meta = document.createElement('span');
      meta.className = 'reward-card__meta';
      const pips = document.createElement('span');
      pips.className = 'pips';
      pips.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < card.max; i++) {
        const pip = document.createElement('span');
        pip.className = 'pip' + (i < prev + 1 ? ' is-on' : '');
        pips.appendChild(pip);
      }
      const take = document.createElement('span');
      take.className = 'reward-card__take';
      take.textContent = prev === 0 ? 'Взять' : 'Уровень ' + (prev + 1) + ' / ' + card.max;
      meta.appendChild(pips);
      meta.appendChild(take);
      btn.appendChild(icon);
      btn.appendChild(name);
      btn.appendChild(text);
      btn.appendChild(meta);
      els.rewardCards.appendChild(btn);
    });
    showModal('reward', '.reward-card');
    playSound('reward');
  }

  function chooseReward(id) {
    if (!run || run.phase !== 'reward') return;
    const ok = E.chooseUpgrade(run, id);
    if (!ok) return;
    consumeEvents();
    hideModal({ noFocus: true });
    syncUI(true);
  }

  function shortDateForKey(seedKey) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(seedKey || '');
    return m ? m[3] + '.' + m[2] : '—';
  }

  function shortDateForEntry(rec) {
    if (rec.seedKey) return shortDateForKey(rec.seedKey);
    if (rec.at) {
      const d = new Date(rec.at);
      if (!isNaN(d.getTime())) {
        return ('0' + d.getUTCDate()).slice(-2) + '.' + ('0' + (d.getUTCMonth() + 1)).slice(-2);
      }
    }
    return '—';
  }

  function drawLeaderboard(rows, statusText) {
    els.recordsList.textContent = '';
    const list = (rows || []).slice(0, 10);
    if (!list.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.className = 'lb-empty-cell';
      td.textContent = 'Пока пусто — сыграй забег и займи первое место.';
      tr.appendChild(td);
      els.recordsList.appendChild(tr);
    } else {
      list.forEach(function (rec, i) {
        const tr = document.createElement('tr');
        tr.className = 'lb-row' + (i === 0 ? ' is-first' : '') + (i < 3 ? ' is-top' : '');
        const rank = document.createElement('td');
        rank.className = 'lb-rank';
        rank.textContent = String(i + 1);
        const info = document.createElement('td');
        info.className = 'lb-player';
        const nm = document.createElement('b');
        nm.textContent = rec.name;
        const detail = document.createElement('small');
        detail.textContent = rec.victory ? 'рассвет встречен' : rec.nights + ' ' + plural(rec.nights, NIGHT_WORD) + ' пережито';
        info.appendChild(nm);
        info.appendChild(detail);
        const score = document.createElement('td');
        score.textContent = fmtScore(rec.score);
        const nights = document.createElement('td');
        nights.textContent = rec.nights + ' / ' + E.TOTAL_NIGHTS;
        const kills = document.createElement('td');
        kills.textContent = rec.kills == null ? '—' : String(rec.kills);
        const date = document.createElement('td');
        date.textContent = shortDateForEntry(rec);
        const dl = rec.seedKey ? dateLabelForKey(rec.seedKey) : '';
        const mn = rec.mapIndex != null && E.MAPS[rec.mapIndex] ? E.MAPS[rec.mapIndex].name : '';
        date.title = (dl || mn) ? (dl + (dl && mn ? ' · ' : '') + mn) : '';
        tr.appendChild(rank);
        tr.appendChild(info);
        tr.appendChild(score);
        tr.appendChild(nights);
        tr.appendChild(kills);
        tr.appendChild(date);
        els.recordsList.appendChild(tr);
      });
    }
    els.recordsEmpty.hidden = !statusText;
    els.recordsEmpty.textContent = statusText || '';
  }

  let leaderboardRequest = 0;
  async function refreshLeaderboard() {
    const req = ++leaderboardRequest;
    els.recordsEmpty.hidden = false;
    els.recordsEmpty.textContent = 'Загружаю общую таблицу…';
    try {
      const board = await fetchBoard();
      if (req !== leaderboardRequest || activeModal !== 'records') return;
      const top = board.slice(0, 10);
      const free = 10 - top.length;
      drawLeaderboard(top, top.length
        ? (free > 0 ? 'Общая таблица · свободных мест в топ-10: ' + free : 'Общая таблица · топ-10')
        : 'Пока пусто — стань первым в общей таблице.');
    } catch (e) {
      if (req !== leaderboardRequest || activeModal !== 'records') return;
      drawLeaderboard(mergeBoard(profile.records).slice(0, 10), 'Общая таблица сейчас недоступна — показаны результаты этого устройства.');
    }
  }

  function openLeaderboard() {
    els.recordsList.textContent = '';
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'lb-empty-cell';
    td.textContent = 'Загружаю общую таблицу…';
    tr.appendChild(td);
    els.recordsList.appendChild(tr);
    els.recordsEmpty.hidden = true;
    els.recordsEmpty.textContent = '';
    showModal('records', '#recordsClose');
    refreshLeaderboard();
    flushOutbox().then(function () {
      if (activeModal === 'records') refreshLeaderboard();
    }).catch(function () {});
  }

  function showFinalModal() {
    const win = run.phase === 'victory';
    const score = E.computeScore(run);
    const result = finalized ? { isRecord: false, rank: -1 } : addRecord();
    finalized = true;
    const map = E.getMap(run);
    lastFinal = {
      win: win, score: score, nights: run.nightsCleared, kills: run.kills, hearts: run.hearts,
      maxHearts: run.maxHearts, seedKey: run.seedKey, dateLabel: dateLabelForKey(run.seedKey),
      mapName: map.name, name: cleanName(profile.name),
    };
    els.finalEl.classList.toggle('is-defeat', !win);
    els.finalEmblem.textContent = win ? '☀' : '☾';
    els.finalEyebrow.textContent = win ? 'Рассвет встречен' : 'Ночь оказалась сильнее';
    els.finalTitle.textContent = win ? 'Рассвет встречен!' : 'Костёр погас';
    els.finalLead.textContent = win
      ? 'Кровавая луна растаяла, Бишкек пал, а Lanzri не сдал экзамен. Поселение выстояло восемь ночей — и встретило солнце.'
      : 'Ты продержался ' + run.nightsCleared + ' ' + plural(run.nightsCleared, NIGHT_WORD) + ' из ' + E.TOTAL_NIGHTS + '. В следующий раз факелов будет больше.';
    els.finalStats.textContent = '';
    const stats = [
      [fmtScore(score), 'очков'],
      [run.nightsCleared + ' / ' + E.TOTAL_NIGHTS, 'ночей пережито'],
      [String(run.kills), 'врагов убито'],
      [run.hearts + ' / ' + run.maxHearts, 'сердец осталось'],
    ];
    stats.forEach(function (s) {
      const d = document.createElement('div');
      d.className = 'result-stat';
      const b = document.createElement('b');
      b.textContent = s[0];
      const sp = document.createElement('span');
      sp.textContent = s[1];
      d.appendChild(b);
      d.appendChild(sp);
      els.finalStats.appendChild(d);
    });
    els.finalRecord.hidden = !(result.isRecord || result.rank >= 0);
    els.finalRecord.textContent = result.isRecord
      ? 'Новый рекорд этого устройства!'
      : result.rank >= 0 ? 'В локальном топ-10: #' + (result.rank + 1) : 'Пока не в локальном топ-10';
    if (result.rec && result.rec.score > 0) submitRecord(result.rec);
    updateBestLine();
    els.rewardCards.textContent = '';
    showModal('final', '#againBtn');
    playSound(win ? 'win' : 'lose');
  }

  function checkPhaseModal() {
    if (!run) return false;
    if (run.phase === 'reward') {
      if (activeModal !== 'reward') { showRewardModal(); return true; }
    } else if (run.phase === 'victory' || run.phase === 'defeat') {
      if (activeModal !== 'final') { showFinalModal(); return true; }
    }
    return false;
  }

  function buildShareText() {
    if (!lastFinal) return '';
    const f = lastFinal;
    const head = f.win
      ? 'VanillaNight · До рассвета\nРассвет встречен! ' + E.TOTAL_NIGHTS + ' / ' + E.TOTAL_NIGHTS + ' ночей, Бишкек и Lanzri пали.'
      : 'VanillaNight · До рассвета\nПродержался ' + f.nights + ' ' + plural(f.nights, NIGHT_WORD) + ' из ' + E.TOTAL_NIGHTS + '.';
    const link = location.href.split(/[?#]/)[0];
    return head + '\n' + fmtScore(f.score) + ' очков · ' + f.kills + ' ' + plural(f.kills, ENEMY_WORD) + ' · сердец: ' + f.hearts + '\n' +
      'Ночь дня ' + f.dateLabel + ' · лес «' + f.mapName + '»\n' + link;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fallback ниже */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  async function shareResult() {
    const text = buildShareText();
    if (!text) return;
    const ok = await copyText(text);
    if (ok) {
      showToast('Результат скопирован — отправляй в Discord');
      const old = els.shareBtn.textContent;
      els.shareBtn.textContent = 'Скопировано ✓';
      clearTimeout(shareTimer);
      shareTimer = setTimeout(function () { els.shareBtn.textContent = old; }, 2200);
      playSound('click');
    } else {
      showToast('Не удалось скопировать. Текст результата: ' + text.replace(/\n/g, ' · '), 5000);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Интерфейс                                                          */
  /* ------------------------------------------------------------------ */

  function syncSoundUI() {
    const on = !!profile.sound;
    els.soundBtn.classList.toggle('is-muted', !on);
    els.soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    els.soundBtn.setAttribute('aria-label', on ? 'Выключить звук' : 'Включить звук');
    els.soundIconUse.setAttribute('href', on ? '#i-sound' : '#i-mute');
    setText(els.soundLabel, on ? 'Звук вкл' : 'Звук выкл');
  }

  function rebuildHearts() {
    const wrap = els.hudHearts;
    wrap.textContent = '';
    for (let i = 0; i < run.maxHearts; i++) {
      const s = document.createElement('span');
      s.className = 'heart' + (i >= run.hearts ? ' is-empty' : '');
      s.setAttribute('aria-hidden', 'true');
      s.textContent = '♥';
      wrap.appendChild(s);
    }
    if (run.ward > 0) {
      const w = document.createElement('span');
      w.className = 'ward';
      w.title = 'Оберег: удары по костру, которые не отнимают сердце';
      w.textContent = '🛡 ' + run.ward;
      wrap.appendChild(w);
    }
    wrap.setAttribute('aria-label', 'Костёр: ' + run.hearts + ' из ' + run.maxHearts + ' сердец' + (run.ward > 0 ? '; оберег: ' + run.ward : ''));
  }

  function rebuildForecast() {
    const f = E.getForecast(run.night);
    const mod = E.getNightModifier(run.night);
    els.forecastTitle.textContent = 'Ночь ' + run.night + (mod.name !== 'Тихая ночь' ? ' · ' + mod.name : '');
    els.forecastMod.textContent = 'Особенность ночи: ' + mod.name + ' — ' + mod.desc;
    els.forecastList.textContent = '';
    ENEMY_ORDER.forEach(function (type) {
      const count = f.counts[type] || 0;
      if (!count) return;
      const def = E.ENEMIES[type];
      const li = document.createElement('li');
      li.className = 'forecast-item' + (type === 'boss' ? ' is-boss' : '');
      li.style.setProperty('--c', def.color);
      li.style.setProperty('--glow', hexToRgba(def.color, 0.35));
      const dot = document.createElement('span');
      dot.className = 'forecast-item__dot';
      dot.setAttribute('aria-hidden', 'true');
      const box = document.createElement('div');
      const b = document.createElement('b');
      b.textContent = def.name;
      const cnt = document.createElement('i');
      cnt.textContent = '× ' + count;
      b.appendChild(cnt);
      const small = document.createElement('small');
      small.textContent = def.role;
      box.appendChild(b);
      box.appendChild(small);
      li.appendChild(dot);
      li.appendChild(box);
      els.forecastList.appendChild(li);
    });
    els.forecastTip.textContent = f.tip;
  }

  function getHint() {
    if (!run) return { text: '', warn: false };
    if (run.phase === 'night') {
      const big = run.enemies.find(function (e) { return (e.type === 'boss' || e.type === 'lanzri') && !e.dead && !e.escaped; });
      if (big && big.type === 'lanzri') {
        return {
          text: big.enraged ? 'Lanzri переписал историю и ускорился! Добей его, пока он не дошёл до костра.' : 'Lanzri на тропе! На 75, 50 и 25% здоровья он зовёт подкрепление, на 35% — переписывает историю.',
          warn: false,
        };
      }
      return {
        text: big ? (big.enraged ? 'Бишкек в ярости! Призови нимб и добей его до костра.' : 'Бишкек на тропе! Следи за его полосой здоровья.') : 'Ночь идёт. Башни атакуют сами — следи за сердцами костра.',
        warn: false,
      };
    }
    if (run.phase !== 'day') return { text: '', warn: false };
    if (tool === 'demolish') {
      if (hover) {
        const b = run.buildings.find(function (q) { return q.x === hover.x && q.y === hover.y; });
        if (b) {
          const refund = Math.max(1, Math.floor(E.costOf(run, b.type) / 2));
          return { text: 'Снести ' + E.BUILDINGS[b.type].name + ' и вернуть ' + refund + ' ' + plural(refund, EMBER_WORD) + '? Кликни по постройке.', warn: false };
        }
      }
      return { text: 'Режим сноса: кликни по постройке, чтобы вернуть половину цены. Esc — отмена.', warn: false };
    }
    if (tool) {
      const def = E.BUILDINGS[tool];
      const cost = E.costOf(run, tool);
      if (hover) {
        const res = E.canPlace(run, tool, hover.x, hover.y);
        if (!res.ok) return { text: res.reason, warn: true };
      }
      return {
        text: def.name + ' · ' + cost + ' ' + plural(cost, EMBER_WORD) + '. ' + def.desc + ' ' + (def.place === 'grass' ? 'Кликай по траве.' : 'Кликай по тропе.'),
        warn: false,
      };
    }
    if (hover) {
      const b = run.buildings.find(function (q) { return q.x === hover.x && q.y === hover.y; });
      if (b) {
        if (b.type === 'wall') {
          const mx = E.statsFor(run, 'wall').hp;
          return { text: 'Стена · прочность ' + Math.ceil(b.hp) + ' / ' + Math.ceil(mx) + '. Держит врагов на тропе.', warn: false };
        }
        const def = E.BUILDINGS[b.type];
        return { text: def.name + ' — ' + def.role.toLowerCase() + '. ' + def.desc, warn: false };
      }
    }
    return { text: 'Выбери постройку и кликни по клетке. Башни — на траву, стены и шипы — на тропу.', warn: false };
  }

  function rebuildUpgrades() {
    const acquired = E.CARDS.filter(function (card) { return (run.up[card.id] || 0) > 0; });
    els.upgradeList.textContent = '';
    els.upgradeList.hidden = acquired.length === 0;
    els.upgradeEmpty.hidden = acquired.length > 0;
    acquired.forEach(function (card) {
      const li = document.createElement('li');
      li.className = 'upgrade-item';
      li.title = card.text;
      const icon = document.createElement('span');
      icon.className = 'upgrade-item__icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = card.icon;
      const body = document.createElement('div');
      body.className = 'upgrade-item__body';
      const name = document.createElement('div');
      name.className = 'upgrade-item__name';
      const nm = document.createElement('span');
      nm.textContent = card.name;
      const lvl = document.createElement('i');
      lvl.textContent = 'ур. ' + (run.up[card.id] || 0) + ' / ' + card.max;
      name.appendChild(nm);
      name.appendChild(lvl);
      const text = document.createElement('small');
      text.textContent = card.text;
      body.appendChild(name);
      body.appendChild(text);
      li.appendChild(icon);
      li.appendChild(body);
      els.upgradeList.appendChild(li);
    });
  }

  function syncUI(force) {
    if (!run) return;
    const phase = run.phase;
    const isDay = phase === 'day';
    const isNight = phase === 'night';

    setText(els.hudNight, String(run.night));
    const hs = run.hearts + '|' + run.maxHearts + '|' + run.ward;
    if (force || hs !== lastHeartSig) { lastHeartSig = hs; rebuildHearts(); }
    setText(els.hudEmbers, String(run.embers));
    setText(els.hudEmbersWord, plural(run.embers, EMBER_WORD));
    els.hudPhase.classList.toggle('is-night', isNight);
    setText(els.hudPhaseLabel, isDay ? 'Подготовка' : isNight ? 'Ночь · врагов' : phase === 'reward' ? 'Рассвет' : phase === 'victory' ? 'Рассвет' : 'Тьма');
    const remaining = run.enemies.length + Math.max(0, run.spawnPlan.length - run.spawnIndex);
    setText(els.hudTimer, isDay ? fmtClock(run.prepTime) : isNight ? String(remaining) : '—');

    // Магазин
    for (let i = 0; i < shopCards.length; i++) {
      const card = shopCards[i];
      const type = E.BUILDING_ORDER[i];
      const cost = E.costOf(run, type);
      const poor = run.embers < cost;
      const selected = isDay && tool === type;
      card.disabled = !isDay;
      card.classList.toggle('is-poor', poor);
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-pressed', selected ? 'true' : 'false');
      const costEl = card.querySelector('[data-cost]');
      if (costEl && lastShopState[type + '_cost'] !== cost) {
        lastShopState[type + '_cost'] = cost;
        costEl.textContent = String(cost);
        card.title = E.BUILDINGS[type].name + ' · ' + cost + ' искр · ' + E.BUILDINGS[type].desc + ' (клавиша ' + (i + 1) + ')';
      }
    }

    // Кнопки
    const demolish = tool === 'demolish' && isDay;
    els.demolishBtn.disabled = !isDay;
    els.demolishBtn.classList.toggle('is-active', demolish);
    els.demolishBtn.setAttribute('aria-pressed', demolish ? 'true' : 'false');
    els.startNightBtn.disabled = !isDay;
    els.startNightBtn.classList.toggle('is-night', !isDay);
    setText(els.startNightLabel, isDay ? 'Начать ночь' : 'Ночь идёт…');
    boardWrap.classList.toggle('is-selecting', isDay && !!tool);

    // Нимб
    const nstats = E.nimbusStats(run);
    const nimbusReady = isNight && run.nimbusCd <= 0;
    els.nimbusBtn.disabled = !nimbusReady;
    els.nimbusBtn.classList.toggle('is-ready', nimbusReady);
    els.nimbusBtn.classList.toggle('is-cooling', isNight && run.nimbusCd > 0);
    setText(els.nimbusState, isNight ? (run.nimbusCd > 0 ? Math.ceil(run.nimbusCd) + ' с' : 'готов') : 'ночью');
    const ntitle = 'Нимб: замедляет на ' + Math.round(nstats.slow * 100) + '% и обжигает всех врагов. Урон ' + Math.round(nstats.damage) + ', перезарядка ' + Math.round(nstats.cooldown) + ' с (Q)';
    if (els.nimbusBtn.title !== ntitle) els.nimbusBtn.title = ntitle;

    // Скорость
    setText(els.speedBtn, gameSpeed === 1 ? '1×' : '2×');
    els.speedBtn.classList.toggle('is-on', gameSpeed === 2);
    els.speedBtn.setAttribute('aria-label', 'Скорость игры: ' + gameSpeed + '×');

    // Летопись
    setText(els.statNights, run.nightsCleared + ' / ' + E.TOTAL_NIGHTS);
    setText(els.statKills, String(run.kills));
    setText(els.statBuilds, String(run.buildings.length));

    // Прогноз
    const fk = run.seedKey + '|' + run.night;
    if (force || fk !== lastForecastKey) {
      lastForecastKey = fk;
      rebuildForecast();
    }

    // Собранные улучшения
    const upsSig = E.CARDS.map(function (c) { return run.up[c.id] || 0; }).join('');
    if (force || upsSig !== lastUpgradesSig) {
      lastUpgradesSig = upsSig;
      rebuildUpgrades();
    }

    // Подсказка
    const h = getHint();
    setText(els.hint, h.text);
    els.hint.classList.toggle('is-warn', !!h.warn);

    // Босс
    const boss = run.enemies.find(function (e) { return (e.type === 'boss' || e.type === 'lanzri') && !e.dead && !e.escaped; });
    if (boss) {
      els.bossBar.hidden = false;
      setText(els.bossName, boss.type === 'lanzri' ? 'Lanzri' : 'Бишкек');
      const pct = clamp(boss.hp / boss.maxHp * 100, 0, 100);
      els.bossFill.style.width = pct.toFixed(1) + '%';
      setText(els.bossHp, Math.ceil(pct) + '%');
    } else if (!els.bossBar.hidden) {
      els.bossBar.hidden = true;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Клики по полю                                                      */
  /* ------------------------------------------------------------------ */

  function cellFromEvent(ev) {
    const r = board.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const x = Math.floor(((ev.clientX - r.left) / r.width) * E.COLS);
    const y = Math.floor(((ev.clientY - r.top) / r.height) * E.ROWS);
    if (x < 0 || y < 0 || x >= E.COLS || y >= E.ROWS) return null;
    return { x: x, y: y };
  }

  function handleBoardClick(ev) {
    if (!run || activeModal) return;
    const cell = cellFromEvent(ev);
    if (!cell) return;
    if (run.phase !== 'day') return;
    if (!tool) {
      const b = run.buildings.find(function (q) { return q.x === cell.x && q.y === cell.y; });
      if (b) showBoardToast(E.BUILDINGS[b.type].name + ' — ' + E.BUILDINGS[b.type].role.toLowerCase(), 1400);
      else showBoardToast('Сначала выбери постройку внизу — и кликни по клетке', 1700);
      playSound('click');
      return;
    }
    if (tool === 'demolish') {
      const res = E.sellBuilding(run, cell.x, cell.y);
      if (res.ok) {
        consumeEvents();
        hover = null;
        showBoardToast('Снесено: +' + res.refund + ' ' + plural(res.refund, EMBER_WORD), 1400);
        syncUI();
      } else {
        showBoardToast(res.reason, 1500);
        playSound('deny');
      }
      return;
    }
    const type = tool;
    const res = E.placeBuilding(run, type, cell.x, cell.y);
    if (res.ok) {
      consumeEvents();
      hover = null;
      if (run.embers < E.costOf(run, type)) tool = null;
      syncUI();
    } else {
      showBoardToast(res.reason, 1600);
      playSound('deny');
    }
  }

  /* ------------------------------------------------------------------ */
  /*  События                                                            */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    // Старт из меню
    els.startBtn.addEventListener('click', function () {
      const nm = cleanName(els.nameInput.value);
      profile.name = nm;
      saveProfile();
      startNewRun({ welcome: true });
      if (!activeModal) {
        try { board.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }
    });
    els.nameInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        els.startBtn.click();
      }
    });
    els.menuHelpBtn.addEventListener('click', function () { openHelp('menu'); });
    els.helpBtn.addEventListener('click', function () { openHelp(null); });
    els.helpClose.addEventListener('click', function () { hideModal(); });
    els.recordsClose.addEventListener('click', function () { hideModal(); });
    els.pauseResume.addEventListener('click', function () { hideModal(); playSound('click'); });
    els.pauseRestart.addEventListener('click', function () { playSound('click'); startNewRun(); });
    els.againBtn.addEventListener('click', function () { playSound('click'); startNewRun(); });
    els.shareBtn.addEventListener('click', shareResult);
    els.soundBtn.addEventListener('click', function () {
      profile.sound = !profile.sound;
      saveProfile();
      syncSoundUI();
      if (profile.sound) playSound('click');
    });
    els.speedBtn.addEventListener('click', function () {
      if (!run || activeModal) return;
      gameSpeed = gameSpeed === 1 ? 2 : 1;
      playSound('click');
      syncUI();
    });
    els.pauseBtn.addEventListener('click', openPause);
    els.demolishBtn.addEventListener('click', function () { chooseTool('demolish'); });
    els.nimbusBtn.addEventListener('click', activateNimbus);
    els.startNightBtn.addEventListener('click', startNightFromButton);
    els.recordsBtn.addEventListener('click', openLeaderboard);
    els.leaderboardRefresh.addEventListener('click', function () {
      playSound('click');
      refreshLeaderboard();
    });
    $('shop').addEventListener('click', function (ev) {
      const card = ev.target.closest ? ev.target.closest('.shop-card') : null;
      if (!card || card.disabled) return;
      chooseTool(card.getAttribute('data-type'));
    });
    els.rewardCards.addEventListener('click', function (ev) {
      const card = ev.target.closest ? ev.target.closest('[data-card-id]') : null;
      if (!card) return;
      chooseReward(card.getAttribute('data-card-id'));
    });

    // Поле
    board.addEventListener('pointermove', function (ev) {
      if (ev.pointerType === 'touch') return;
      const cell = cellFromEvent(ev);
      if ((cell && (!hover || hover.x !== cell.x || hover.y !== cell.y)) || (!cell && hover)) {
        hover = cell;
        syncUI();
      }
    });
    board.addEventListener('pointerleave', function () {
      if (hover) { hover = null; syncUI(); }
    });
    board.addEventListener('click', handleBoardClick);
    board.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      if (activeModal) return;
      if (tool) { tool = null; hover = null; playSound('click'); syncUI(); }
    });

    // Клик по подложке закрывает только необязательные окна
    modalLayer.addEventListener('click', function (ev) {
      if (ev.target === modalLayer && activeModal && DISMISSIBLE[activeModal]) hideModal();
    });

    // Фокус внутри модального окна
    modalLayer.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Tab' || !activeModal) return;
      const modal = modalEls[activeModal];
      const list = Array.prototype.slice.call(modal.querySelectorAll('button:not([disabled]), a[href], input:not([disabled])'))
        .filter(function (el) { return el.offsetParent !== null || el === document.activeElement; });
      if (!list.length) { ev.preventDefault(); return; }
      const first = list[0], last = list[list.length - 1];
      if (ev.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        ev.preventDefault(); last.focus();
      } else if (!ev.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        ev.preventDefault(); first.focus();
      }
    });

    // Клавиатура
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && activeModal) {
        if (DISMISSIBLE[activeModal]) { ev.preventDefault(); hideModal(); }
        return;
      }
      if (activeModal || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!run) return;
      const key = ev.key;
      const lower = typeof key === 'string' ? key.toLowerCase() : '';
      if (key === 'Escape') {
        if (tool) { tool = null; hover = null; playSound('click'); syncUI(); }
        else openPause();
        return;
      }
      if (lower === 'p' || lower === 'з') {
        ev.preventDefault();
        openPause();
        return;
      }
      if (lower === 'q' || lower === 'й') {
        ev.preventDefault();
        activateNimbus();
        return;
      }
      if (run.phase !== 'day') return;
      const digit = ['1', '2', '3', '4', '5'].indexOf(key);
      if (digit !== -1) {
        ev.preventDefault();
        chooseTool(E.BUILDING_ORDER[digit]);
        return;
      }
      if (lower === 'x' || lower === 'ч') {
        ev.preventDefault();
        chooseTool('demolish');
      }
    });

    // Автопауза при сворачивании вкладки
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && !activeModal && run && (run.phase === 'day' || run.phase === 'night')) openPause();
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Главный цикл                                                       */
  /* ------------------------------------------------------------------ */

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    let realDt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!isFinite(realDt) || realDt < 0) realDt = 0;
    if (realDt > 0.1) realDt = 0.1;
    animTime = ts / 1000;

    if (run && !activeModal && !document.hidden) {
      let budget = realDt * gameSpeed;
      let guard = 0;
      while (budget > 0 && guard++ < 12 && !activeModal) {
        const dt = Math.min(budget, 1 / 30);
        E.step(run, dt);
        budget -= dt;
        consumeEvents();
        if (checkPhaseModal()) break;
      }
      if (!activeModal) {
        checkPhaseModal();
        consumeEvents();
      }
    }

    const targetLight = run.phase === 'night' ? 1 : run.phase === 'day' ? 0 : run.phase === 'reward' ? 0.5 : run.phase === 'victory' ? 0 : 1;
    lightMix += (targetLight - lightMix) * Math.min(1, realDt * 2.4);
    if (shake > 0) {
      shake = Math.max(0, shake - realDt * 26);
      if (shake < 0.08) shake = 0;
    }

    renderer.draw(run, {
      time: animTime,
      tool: tool,
      hover: hover,
      interactive: !activeModal && run.phase === 'day',
      lightMix: lightMix,
      shake: shake,
    });
    syncUI();
    requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ */
  /*  Инициализация                                                      */
  /* ------------------------------------------------------------------ */

  buildShop();
  buildHelp();
  bindEvents();
  updateDailyCard();
  updateBestLine();
  syncSoundUI();
  syncUI(true);
  showMenu();
  flushOutbox().catch(function () {});
  requestAnimationFrame(frame);

  // Небольшой отладочный доступ: пригодится для проверки и тюнинга.
  window.DawnGame = {
    getState: function () { return run; },
    getProfile: function () { return profile; },
    getActiveModal: function () { return activeModal; },
    engine: E,
  };
})();
