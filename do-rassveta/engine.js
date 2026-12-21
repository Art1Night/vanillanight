/*
 * VanillaNight: До рассвета — игровой движок.
 * Чистые функции без DOM: игру можно запускать в браузере и проверять в Node.
 */
(function (root) {
  'use strict';

  const COLS = 15;
  const ROWS = 9;
  const TILE = 80;
  const TOTAL_NIGHTS = 8;
  const PREP_TIME = 25;
  const START_EMBERS = 90;
  const START_HEARTS = 3;
  const MAX_HEARTS = 5;
  const HIT_RADIUS = 0.62;
  const WALL_STOP = 0.58;
  const NIMBUS = { cooldown: 34, duration: 2.6, slow: 0.5, damage: 24 };

  /* ------------------------------------------------------------------ */
  /*  Карты                                                              */
  /* ------------------------------------------------------------------ */

  function cellKey(x, y) {
    return x + ',' + y;
  }

  function expandWaypoints(waypoints) {
    const cells = [];
    for (let i = 0; i < waypoints.length - 1; i++) {
      let x = waypoints[i][0];
      let y = waypoints[i][1];
      const tx = waypoints[i + 1][0];
      const ty = waypoints[i + 1][1];
      const dx = Math.sign(tx - x);
      const dy = Math.sign(ty - y);
      if ((dx !== 0 && dy !== 0) || (dx === 0 && dy === 0)) {
        throw new Error('Ломаная тропы должна состоять из горизонтальных и вертикальных отрезков');
      }
      if (i === 0) cells.push({ x: x, y: y });
      while (x !== tx || y !== ty) {
        x += dx;
        y += dy;
        cells.push({ x: x, y: y });
      }
    }
    return cells;
  }

  const RAW_MAPS = [
    {
      id: 'opushka',
      name: 'Тихая опушка',
      blurb: 'Знакомая тропа и много места для огня.',
      hpMul: 0.82,
      heart: { x: 12, y: 4 },
      laneDefs: [
        [[0, 2], [3, 2], [3, 5], [6, 5], [6, 1], [9, 1], [9, 4], [12, 4]],
        [[0, 8], [3, 8], [3, 6], [5, 6], [5, 8], [8, 8], [8, 6], [8, 4], [9, 4], [12, 4]],
      ],
      water: [[12, 7], [13, 7], [12, 8], [13, 8]],
      rocks: [[1, 4], [1, 5], [13, 0], [14, 0], [14, 1]],
    },
    {
      id: 'serdce',
      name: 'Сердце леса',
      blurb: 'Две тропы сходятся у костра с юга.',
      hpMul: 1.15,
      heart: { x: 7, y: 4 },
      laneDefs: [
        [[0, 1], [4, 1], [4, 4], [2, 4], [2, 6], [5, 6], [5, 8], [7, 8], [7, 4]],
        [[14, 1], [10, 1], [10, 4], [12, 4], [12, 6], [9, 6], [9, 8], [7, 8], [7, 4]],
      ],
      water: [[12, 8], [13, 8], [13, 7], [14, 7]],
      rocks: [[0, 6], [0, 7], [1, 7], [13, 3], [14, 3], [14, 4]],
    },
    {
      id: 'rubezh',
      name: 'Ночной рубеж',
      blurb: 'Костёр в центре, а тропы петляют с двух сторон.',
      hpMul: 1.0,
      heart: { x: 7, y: 4 },
      laneDefs: [
        [[0, 0], [5, 0], [5, 3], [1, 3], [1, 6], [4, 6], [4, 7], [7, 7], [7, 4]],
        [[14, 0], [9, 0], [9, 3], [13, 3], [13, 6], [10, 6], [10, 7], [7, 7], [7, 4]],
      ],
      water: [[11, 4], [12, 4], [11, 5], [12, 5]],
      rocks: [[0, 8], [1, 8], [2, 8], [13, 8], [14, 8]],
    },
  ];

  function enrichMap(raw) {
    const lanes = raw.laneDefs.map(expandWaypoints);
    const pathKeys = new Set();
    const startKeys = new Set();
    const laneStarts = [];

    lanes.forEach(function (lane, laneIndex) {
      if (!lane.length) throw new Error('Пустая тропа');
      lane.forEach(function (cell) {
        if (cell.x < 0 || cell.y < 0 || cell.x >= COLS || cell.y >= ROWS) {
          throw new Error('Тропа выходит за карту: ' + JSON.stringify(cell));
        }
        pathKeys.add(cellKey(cell.x, cell.y));
      });
      const first = lane[0];
      const last = lane[lane.length - 1];
      if (last.x !== raw.heart.x || last.y !== raw.heart.y) {
        throw new Error('Тропа ' + laneIndex + ' не доходит до костра');
      }
      startKeys.add(cellKey(first.x, first.y));
      laneStarts.push({ x: first.x, y: first.y });
      lane.forEach(function (cell) {
        if (cell.x === raw.heart.x && cell.y === raw.heart.y) return;
        if (startKeys.has(cellKey(cell.x, cell.y)) && cell !== first) {
          // Старт другой тропы не должен лежать на чужой тропе.
          throw new Error('Старт тропы совпадает с тропой');
        }
      });
    });

    const water = (raw.water || []).map(function (p) { return { x: p[0], y: p[1] }; });
    const rocks = (raw.rocks || []).map(function (p) { return { x: p[0], y: p[1] }; });
    const blockedKeys = new Set();
    water.concat(rocks).forEach(function (cell) {
      const key = cellKey(cell.x, cell.y);
      if (pathKeys.has(key) || (cell.x === raw.heart.x && cell.y === raw.heart.y)) {
        throw new Error('Декорация перекрывает тропу: ' + key);
      }
      blockedKeys.add(key);
    });

    return {
      id: raw.id,
      name: raw.name,
      blurb: raw.blurb,
      hpMul: raw.hpMul || 1,
      heart: raw.heart,
      lanes: lanes,
      laneStarts: laneStarts,
      pathKeys: pathKeys,
      startKeys: startKeys,
      blockedKeys: blockedKeys,
      waterKeys: new Set(water.map(function (c) { return cellKey(c.x, c.y); })),
      rockKeys: new Set(rocks.map(function (c) { return cellKey(c.x, c.y); })),
    };
  }

  const MAPS = RAW_MAPS.map(enrichMap);

  function getMap(run) {
    return MAPS[run.mapIndex] || MAPS[0];
  }

  function cellKind(run, x, y) {
    const map = getMap(run);
    if (x === map.heart.x && y === map.heart.y) return 'heart';
    const key = cellKey(x, y);
    if (map.pathKeys.has(key)) return 'path';
    if (map.blockedKeys.has(key)) return 'blocked';
    return 'grass';
  }

  /* ------------------------------------------------------------------ */
  /*  Постройки и враги                                                  */
  /* ------------------------------------------------------------------ */

  const BUILDING_ORDER = ['torch', 'wolf', 'beacon', 'wall', 'spikes'];

  const BUILDINGS = {
    torch: {
      name: 'Факел',
      role: 'Свет',
      cost: 25,
      place: 'grass',
      desc: 'Обжигает всех врагов рядом. Ставь на поворотах.',
    },
    wolf: {
      name: 'Волк',
      role: 'Одна цель',
      cost: 30,
      place: 'grass',
      desc: 'Быстро кусает одного врага вблизи.',
    },
    beacon: {
      name: 'Маяк',
      role: 'Дальний бой',
      cost: 45,
      place: 'grass',
      desc: 'Бьёт лучом далеко и по-настоящему больно.',
    },
    wall: {
      name: 'Стена',
      role: 'Перекрывает',
      cost: 15,
      place: 'road',
      desc: 'Встаёт поперёк тропы. Враги грызут её, пока ты их бьёшь.',
    },
    spikes: {
      name: 'Шипы',
      role: 'Ловушка',
      cost: 20,
      place: 'road',
      desc: 'Ранит всех врагов на клетке и перезаряжается.',
    },
  };

  const ENEMIES = {
    zombie: {
      name: 'Зомби',
      role: 'Идут напролом',
      hp: 36,
      speed: 0.8,
      reward: 1,
      heartDamage: 1,
      wallDps: 14,
      color: '#7bc96f',
    },
    skeleton: {
      name: 'Скелет',
      role: 'Быстрые и хрупкие',
      hp: 26,
      speed: 1.3,
      reward: 1,
      heartDamage: 1,
      wallDps: 9,
      color: '#d7dce8',
    },
    creeper: {
      name: 'Крипер',
      role: 'Отнимает 2 сердца',
      hp: 66,
      speed: 0.9,
      reward: 2,
      heartDamage: 2,
      wallDps: 30,
      color: '#65d46e',
    },
    ghost: {
      name: 'Призрак',
      role: 'Проходит сквозь стены',
      hp: 32,
      speed: 1.12,
      reward: 2,
      heartDamage: 1,
      wallDps: 0,
      color: '#c4b5fd',
    },
    witch: {
      name: 'Ведьма',
      role: 'Проклинает башни рядом',
      hp: 58,
      speed: 0.78,
      reward: 3,
      heartDamage: 1,
      wallDps: 12,
      color: '#e879f9',
    },
    boss: {
      name: 'Бишкек',
      role: 'Хозяин кровавой луны',
      hp: 760,
      speed: 0.36,
      reward: 10,
      heartDamage: 3,
      wallDps: 65,
      color: '#fb7185',
    },
    lanzri: {
      name: 'Lanzri',
      role: 'Сильный историк из HoI: проклинает башни, зовёт войска и переписывает историю',
      hp: 880,
      speed: 0.34,
      reward: 20,
      heartDamage: 4,
      wallDps: 75,
      color: '#60a5fa',
    },
  };

  const WAVES = [
    {
      hpMul: 1.0,
      speedMul: 1.0,
      tip: 'Факелы бьют по всем врагам рядом — ставь их на поворотах.',
      groups: [
        { type: 'zombie', count: 8, start: 0.5, gap: 1.3 },
        { type: 'skeleton', count: 3, start: 6.5, gap: 1.05 },
      ],
    },
    {
      hpMul: 1.2,
      speedMul: 1.0,
      tip: 'Стена на тропе задерживает врагов под огнём факелов.',
      groups: [
        { type: 'zombie', count: 10, start: 0.5, gap: 1.1 },
        { type: 'skeleton', count: 5, start: 5.2, gap: 0.9 },
        { type: 'creeper', count: 2, start: 10.5, gap: 1.9 },
      ],
    },
    {
      hpMul: 1.45,
      speedMul: 1.0,
      tip: 'Криперы отнимают два сердца, а призраки проходят сквозь стены. Держи тропу под огнём.',
      groups: [
        { type: 'zombie', count: 12, start: 0.5, gap: 1.03 },
        { type: 'skeleton', count: 7, start: 4.3, gap: 0.82 },
        { type: 'creeper', count: 4, start: 10, gap: 1.9 },
        { type: 'ghost', count: 1, start: 13, gap: 2 },
      ],
    },
    {
      hpMul: 1.8,
      speedMul: 1.02,
      tip: 'Волки быстро кусают одиночек. Прикрой ими дальние повороты.',
      groups: [
        { type: 'zombie', count: 14, start: 0.5, gap: 0.94 },
        { type: 'skeleton', count: 9, start: 3.8, gap: 0.78 },
        { type: 'creeper', count: 6, start: 9, gap: 1.55 },
        { type: 'ghost', count: 2, start: 12, gap: 2.1 },
        { type: 'witch', count: 1, start: 13, gap: 2.4 },
      ],
    },
    {
      hpMul: 2.1,
      speedMul: 1.04,
      tip: 'Ведьмы проклинают ближайшие башни — не ставь всё в одну точку.',
      groups: [
        { type: 'zombie', count: 17, start: 0.5, gap: 0.86 },
        { type: 'skeleton', count: 11, start: 3.5, gap: 0.7 },
        { type: 'creeper', count: 8, start: 8.5, gap: 1.42 },
        { type: 'ghost', count: 3, start: 10.5, gap: 1.9 },
        { type: 'witch', count: 2, start: 11.5, gap: 2.3 },
      ],
    },
    {
      hpMul: 2.7,
      speedMul: 1.06,
      tip: 'Последняя перед рассветом. Укрепи самый слабый участок тропы.',
      groups: [
        { type: 'zombie', count: 19, start: 0.5, gap: 0.8 },
        { type: 'skeleton', count: 14, start: 3, gap: 0.64 },
        { type: 'creeper', count: 10, start: 8, gap: 1.28 },
        { type: 'ghost', count: 4, start: 10, gap: 1.8 },
        { type: 'witch', count: 3, start: 9.5, gap: 2.0 },
      ],
    },
    {
      hpMul: 3.25,
      speedMul: 1.05,
      tip: 'Кровавая луна. Бишкек впадает в ярость на половине здоровья и зовёт призраков. Призраки стен не боятся.',
      groups: [
        { type: 'zombie', count: 22, start: 0.5, gap: 0.75 },
        { type: 'skeleton', count: 16, start: 2.5, gap: 0.6 },
        { type: 'creeper', count: 12, start: 7.5, gap: 1.22 },
        { type: 'ghost', count: 5, start: 9, gap: 1.7 },
        { type: 'witch', count: 4, start: 9, gap: 1.9 },
        { type: 'boss', count: 1, start: 12, gap: 3 },
      ],
    },
    {
      hpMul: 3.5,
      speedMul: 1.05,
      tip: 'Lanzri — сильный историк из HoI. Он проклинает башни, на 75/50/25% здоровья зовёт подкрепление, а на 35% — переписывает историю.',
      groups: [
        { type: 'zombie', count: 24, start: 0.5, gap: 0.74 },
        { type: 'skeleton', count: 17, start: 2.5, gap: 0.59 },
        { type: 'creeper', count: 13, start: 7.2, gap: 1.19 },
        { type: 'ghost', count: 6, start: 8.8, gap: 1.65 },
        { type: 'witch', count: 5, start: 8.8, gap: 1.8 },
        { type: 'lanzri', count: 1, start: 12.5, gap: 3 },
      ],
    },
  ];

  const NIGHT_MODS = {
    2: { name: 'Туман', desc: 'Радиус факелов и маяков −10%.', rangeMul: 0.9 },
    3: { name: 'Полнолуние', desc: '+1 искра за каждого убитого врага.', rewardBonus: 1 },
    4: { name: 'Час ведьм', desc: 'В лесу появляются ведьмы — они проклинают ближайшие башни.', speedMul: 1 },
    5: { name: 'Густой туман', desc: 'Радиус факелов и маяков −15%.', rangeMul: 0.85 },
    6: { name: 'Кровавый ветер', desc: 'Скорость врагов +10%.', speedMul: 1.1 },
    7: { name: 'Кровавая луна', desc: 'Скорость врагов +8%. Бишкек в ярости на половине здоровья.', speedMul: 1.08 },
    8: { name: 'Экзамен по истории', desc: 'Скорость врагов +8%. Lanzri проверяет оборону на прочность.', speedMul: 1.08 },
  };

  function getNightModifier(night) {
    const m = NIGHT_MODS[night];
    if (!m) return { name: 'Тихая ночь', desc: 'Без особых примет.', rangeMul: 1, speedMul: 1, rewardBonus: 0 };
    return { name: m.name, desc: m.desc, rangeMul: m.rangeMul || 1, speedMul: m.speedMul || 1, rewardBonus: m.rewardBonus || 0 };
  }

  /* ------------------------------------------------------------------ */
  /*  Улучшения                                                          */
  /* ------------------------------------------------------------------ */

  const CARDS = [
    { id: 'torchDmg', name: 'Жарче пламя', icon: '🔥', text: '+25% урона факелов.', max: 3 },
    { id: 'torchRange', name: 'Дальний свет', icon: '🕯️', text: '+12% радиуса факелов.', max: 2 },
    { id: 'wolfSpeed', name: 'Сытые волки', icon: '🐺', text: '+25% скорости атаки волков.', max: 3 },
    { id: 'wolfSlow', name: 'Волчий оскал', icon: '🌙', text: 'Укусы волков замедляют врага на 20% на 0,9 с.', max: 2 },
    { id: 'beaconDmg', name: 'Ясный луч', icon: '💠', text: '+25% урона маяка.', max: 3 },
    { id: 'wallHp', name: 'Дубовые стены', icon: '🪵', text: '+45% прочности стен.', max: 3 },
    { id: 'spikesDmg', name: 'Острые шипы', icon: '🗡️', text: '+40% урона шипов.', max: 3 },
    { id: 'spikesCd', name: 'Быстрый капкан', icon: '⏳', text: '−20% перезарядки шипов.', max: 2 },
    { id: 'discount', name: 'Бережливый хозяин', icon: '🪙', text: '−12% к цене построек.', max: 2 },
    { id: 'heartMax', name: 'Крепкий очаг', icon: '❤️', text: '+1 сердце костру. Ещё 1 сердце сразу восстанавливается.', max: 2 },
    { id: 'heartWard', name: 'Оберег', icon: '🛡️', text: '+1 удар по костру за ночь, который не отнимает сердце.', max: 2 },
    { id: 'dawnTithe', name: 'Рассветный сбор', icon: '🌅', text: 'Каждый следующий рассвет приносит +8 искр.', max: 2 },
    { id: 'nimbusDmg', name: 'Свет нимба', icon: '🌟', text: '+35% урона нимба.', max: 2 },
    { id: 'nimbusCd', name: 'Золотое кольцо', icon: '💫', text: '−20% перезарядки нимба.', max: 2 },
  ];

  const CARD_BY_ID = {};
  CARDS.forEach(function (card) { CARD_BY_ID[card.id] = card; });

  /* ------------------------------------------------------------------ */
  /*  Вспомогательные функции                                             */
  /* ------------------------------------------------------------------ */

  function hashStr(text) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  const MONTHS_GEN = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
  ];

  function dailyInfo(now) {
    const date = now instanceof Date ? now : new Date(now || Date.now());
    const key = date.getUTCFullYear() + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate());
    const h = hashStr('vn-dawn:' + key);
    return {
      key: key,
      label: date.getUTCDate() + ' ' + MONTHS_GEN[date.getUTCMonth()],
      mapIndex: h % MAPS.length,
      seedShort: (h >>> 8).toString(36).slice(0, 5).toUpperCase(),
    };
  }

  function emptyUpgrades() {
    const up = {};
    CARDS.forEach(function (card) { up[card.id] = 0; });
    return up;
  }

  function costOf(run, type) {
    const def = BUILDINGS[type];
    if (!def) return 0;
    const level = (run.up && run.up.discount) || 0;
    return Math.max(1, Math.round(def.cost * Math.pow(0.88, level)));
  }

  function statsFor(run, type) {
    const up = (run && run.up) || {};
    const mod = getNightModifier(run && run.night);
    if (type === 'torch') {
      return {
        damage: 4.2 * (1 + 0.25 * (up.torchDmg || 0)),
        range: 1.65 * (1 + 0.12 * (up.torchRange || 0)) * mod.rangeMul,
        interval: 0.5,
      };
    }
    if (type === 'wolf') {
      return {
        damage: 7.0,
        range: 2.1,
        interval: 0.55 / (1 + 0.25 * (up.wolfSpeed || 0)),
        slow: 0.2 * (up.wolfSlow || 0),
      };
    }
    if (type === 'beacon') {
      return {
        damage: 16 * (1 + 0.25 * (up.beaconDmg || 0)),
        range: 3.8 * mod.rangeMul,
        interval: 1.05,
      };
    }
    if (type === 'wall') {
      return { hp: 120 * (1 + 0.45 * (up.wallHp || 0)) };
    }
    if (type === 'spikes') {
      return {
        damage: 26 * (1 + 0.4 * (up.spikesDmg || 0)),
        cooldown: 4.8 * Math.pow(0.8, up.spikesCd || 0),
      };
    }
    return {};
  }

  function tileCenter(x, y) {
    return { x: x + 0.5, y: y + 0.5 };
  }

  function nimbusStats(run) {
    const up = (run && run.up) || {};
    return {
      damage: NIMBUS.damage * (1 + 0.35 * (up.nimbusDmg || 0)),
      cooldown: NIMBUS.cooldown * Math.pow(0.8, up.nimbusCd || 0),
      duration: NIMBUS.duration,
      slow: NIMBUS.slow,
    };
  }

  function applySlow(enemy, power, duration) {
    if (!enemy || !(power > 0)) return;
    if (enemy.slowT > 0) {
      enemy.slowPower = Math.max(enemy.slowPower || 0, power);
      enemy.slowT = Math.max(enemy.slowT, duration);
    } else {
      enemy.slowPower = power;
      enemy.slowT = duration;
    }
  }

  function posAt(lane, p) {
    const maxP = lane.length - 1;
    if (p <= 0) return { x: lane[0].x + 0.5, y: lane[0].y + 0.5 };
    if (p >= maxP) {
      const last = lane[maxP];
      return { x: last.x + 0.5, y: last.y + 0.5 };
    }
    const i = Math.floor(p);
    const f = p - i;
    const a = lane[i];
    const b = lane[i + 1];
    return {
      x: a.x + 0.5 + (b.x - a.x) * f,
      y: a.y + 0.5 + (b.y - a.y) * f,
    };
  }

  function findBuilding(run, x, y) {
    for (let i = 0; i < run.buildings.length; i++) {
      const b = run.buildings[i];
      if (b.x === x && b.y === y) return b;
    }
    return null;
  }

  function removeBuilding(run, building) {
    const i = run.buildings.indexOf(building);
    if (i !== -1) run.buildings.splice(i, 1);
  }

  /* ------------------------------------------------------------------ */
  /*  Новая игра                                                         */
  /* ------------------------------------------------------------------ */

  function newRun(options) {
    const opts = options || {};
    const info = dailyInfo(opts.now || new Date());
    const seedKey = opts.seedKey || info.key;
    let mapIndex = opts.mapIndex;
    if (mapIndex === undefined || mapIndex === null) {
      mapIndex = opts.seedKey ? hashStr('vn-dawn:' + seedKey) % MAPS.length : info.mapIndex;
    }
    mapIndex = ((mapIndex % MAPS.length) + MAPS.length) % MAPS.length;
    return {
      version: 1,
      seedKey: seedKey,
      mapIndex: mapIndex,
      phase: 'day',
      night: 1,
      nightsCleared: 0,
      hearts: START_HEARTS,
      maxHearts: START_HEARTS,
      embers: START_EMBERS,
      kills: 0,
      nightKills: 0,
      leaks: 0,
      up: emptyUpgrades(),
      ward: 0,
      nimbusCd: 0,
      buildings: [],
      enemies: [],
      spawnPlan: [],
      spawnIndex: 0,
      prepTime: PREP_TIME,
      nightTime: 0,
      rewardIds: [],
      lastLoot: null,
      fx: [],
      events: ['start'],
      nextId: 1,
      defeatNight: 0,
    };
  }

  /* ------------------------------------------------------------------ */
  /*  Строительство                                                      */
  /* ------------------------------------------------------------------ */

  function canPlace(run, type, x, y) {
    const def = BUILDINGS[type];
    if (!def) return { ok: false, reason: 'Неизвестная постройка' };
    if (run.phase !== 'day') return { ok: false, reason: 'Строить можно только в подготовке' };
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return { ok: false, reason: 'Мимо карты' };
    if (findBuilding(run, x, y)) return { ok: false, reason: 'Клетка уже занята' };

    const map = getMap(run);
    const key = cellKey(x, y);
    const kind = cellKind(run, x, y);

    if (def.place === 'grass') {
      if (kind !== 'grass') {
        return { ok: false, reason: kind === 'path' ? 'На тропе — только стена или шипы' : 'Здесь не построить' };
      }
    } else {
      if (kind !== 'path') {
        return { ok: false, reason: kind === 'grass' ? 'Стена и шипы ставятся только на тропу' : 'Сюда ставить нельзя' };
      }
      if (map.startKeys.has(key)) return { ok: false, reason: 'У самой кромки леса ставить нельзя' };
    }

    const cost = costOf(run, type);
    if (run.embers < cost) {
      return { ok: false, reason: 'Не хватает искр: нужно ' + cost };
    }
    return { ok: true, cost: cost };
  }

  function placeBuilding(run, type, x, y) {
    const check = canPlace(run, type, x, y);
    if (!check.ok) return check;
    const b = { id: run.nextId++, type: type, x: x, y: y, cd: 0, hp: 0 };
    if (type === 'wall') b.hp = statsFor(run, 'wall').hp;
    run.embers -= check.cost;
    run.buildings.push(b);
    run.events.push('build');
    pushFx(run, {
      kind: 'pulse', x: x + 0.5, y: y + 0.5, r0: 0.15, r1: 0.95,
      ttl: 0.35, life: 0.35, color: '190,210,255', width: 2,
    });
    return { ok: true, cost: check.cost, building: b };
  }

  function sellBuilding(run, x, y) {
    if (run.phase !== 'day') return { ok: false, reason: 'Разбирать можно только в подготовке' };
    const b = findBuilding(run, x, y);
    if (!b) return { ok: false, reason: 'Здесь ничего нет' };
    const refund = Math.max(1, Math.floor(costOf(run, b.type) / 2));
    removeBuilding(run, b);
    run.embers += refund;
    run.events.push('sell');
    pushFx(run, {
      kind: 'pulse', x: x + 0.5, y: y + 0.5, r0: 0.15, r1: 0.8,
      ttl: 0.3, life: 0.3, color: '255,209,102', width: 2,
    });
    return { ok: true, refund: refund };
  }

  /* ------------------------------------------------------------------ */
  /*  Эффекты (только для отрисовки)                                     */
  /* ------------------------------------------------------------------ */

  function pushFx(run, fx) {
    if (run.fx.length > 220) run.fx.splice(0, run.fx.length - 219);
    run.fx.push(fx);
    return fx;
  }

  function addText(run, x, y, text, color, size, life) {
    if (run.fx.length > 190) return;
    pushFx(run, {
      kind: 'text', x: x, y: y, vy: -0.7, text: text,
      color: color || '#ffe9bd', size: size || 13, ttl: life || 0.65, life: life || 0.65,
    });
  }

  function addSparks(run, x, y, rgb, count, power, life) {
    const n = count || 5;
    const pow = power || 1.2;
    const ttl = life || 0.4;
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = pow * (0.35 + Math.random() * 0.75);
      if (run.fx.length > 260) break;
      pushFx(run, {
        kind: 'spark', x: x, y: y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.25,
        size: 1.6 + Math.random() * 2.2, color: rgb || '255,190,90',
        ttl: ttl * (0.65 + Math.random() * 0.6), life: ttl * 1.25,
      });
    }
  }

  function addPulse(run, x, y, r0, r1, rgb, life, width) {
    pushFx(run, {
      kind: 'pulse', x: x, y: y, r0: r0, r1: r1,
      ttl: life || 0.35, life: life || 0.35, color: rgb || '255,190,90', width: width || 2.2,
    });
  }

  function stepFx(run, dt) {
    const fx = run.fx;
    if (!fx.length) return;
    let j = 0;
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i];
      f.ttl -= dt;
      if (f.ttl <= 0) continue;
      if (f.kind === 'spark') {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += 0.9 * dt;
        f.vx *= Math.max(0, 1 - 1.2 * dt);
      } else if (f.kind === 'text') {
        f.y += f.vy * dt;
        f.vy *= Math.max(0, 1 - 1.4 * dt);
      }
      fx[j++] = f;
    }
    fx.length = j;
  }

  /* ------------------------------------------------------------------ */
  /*  Волны и ночь                                                       */
  /* ------------------------------------------------------------------ */

  function countWave(night) {
    const result = {};
    const wave = WAVES[night - 1];
    if (!wave) return result;
    wave.groups.forEach(function (g) {
      result[g.type] = (result[g.type] || 0) + g.count;
    });
    return result;
  }

  function getForecast(night) {
    const wave = WAVES[Math.max(0, Math.min(WAVES.length - 1, night - 1))];
    return {
      night: night,
      counts: countWave(night),
      tip: wave.tip,
      isBoss: !!wave.groups.find(function (g) { return g.type === 'boss' || g.type === 'lanzri'; }),
    };
  }

  function buildSpawnPlan(run) {
    const wave = WAVES[run.night - 1];
    const map = getMap(run);
    const laneCount = map.lanes.length;
    const entries = [];
    let laneCounter = hashStr(run.seedKey + ':lanes:' + run.night) % laneCount;

    wave.groups.forEach(function (group, groupIndex) {
      for (let i = 0; i < group.count; i++) {
        let lane;
        if (group.type === 'boss' || group.type === 'lanzri') {
          lane = (laneCounter + groupIndex + i) % laneCount;
        } else {
          lane = (laneCounter + i) % laneCount;
        }
        entries.push({
          t: group.start + i * group.gap,
          type: group.type,
          lane: lane,
        });
      }
      laneCounter = (laneCounter + group.count) % laneCount;
    });

    entries.sort(function (a, b) { return a.t - b.t; });
    return entries;
  }

  function spawnEnemy(run, entry) {
    const wave = WAVES[run.night - 1];
    const def = ENEMIES[entry.type];
    const lane = getMap(run).lanes[entry.lane] || getMap(run).lanes[0];
    const hp = def.hp * wave.hpMul * (getMap(run).hpMul || 1);
    const start = posAt(lane, 0);
    const e = {
      id: run.nextId++,
      type: entry.type,
      lane: entry.lane,
      p: 0,
      hp: hp,
      maxHp: hp,
      speed: def.speed * (wave.speedMul || 1) * getNightModifier(run.night).speedMul,
      reward: def.reward,
      heartDamage: def.heartDamage,
      wallDps: def.wallDps,
      x: start.x,
      y: start.y,
      hitT: 0,
      slowT: 0,
      slowPower: 0,
      hexCd: entry.type === 'witch' ? 1.3 : entry.type === 'lanzri' ? 2 : 0,
      summonStage: 0,
      rewriteUsed: false,
      enraged: false,
      wallFx: 0,
      dead: false,
      escaped: false,
    };
    run.enemies.push(e);
    if (entry.type === 'boss' || entry.type === 'lanzri') {
      const isLanzri = entry.type === 'lanzri';
      run.events.push(isLanzri ? 'lanzriSpawn' : 'bossSpawn');
      const rgb = isLanzri ? '96,165,250' : '251,113,133';
      addPulse(run, e.x, e.y, 0.2, 2.0, rgb, 0.8, 4);
      addSparks(run, e.x, e.y, rgb, 16, 2.0, 0.8);
    }
    return e;
  }

  function startNight(run) {
    if (run.phase !== 'day') return false;
    run.phase = 'night';
    run.nightTime = 0;
    run.nightKills = 0;
    run.prepTime = 0;
    run.ward = run.up.heartWard || 0;
    run.nimbusCd = 0;
    run.spawnIndex = 0;
    run.spawnPlan = buildSpawnPlan(run);
    run.enemies = [];
    run.lastLoot = null;
    run.buildings.forEach(function (b) { b.stun = 0; });
    run.events.push('nightStart');
    return true;
  }

  function damageEnemy(run, enemy, amount, source) {
    if (!enemy || enemy.dead || enemy.escaped) return;
    enemy.hp -= amount;
    enemy.hitT = 0.12;
    if (amount >= 8) {
      addText(run, enemy.x, enemy.y - 0.35, String(Math.round(amount)), '#ffe9bd', 13, 0.55);
    }
    if (enemy.type === 'boss' && enemy.hp > 0 && !enemy.enraged && enemy.hp <= enemy.maxHp * 0.5) {
      enrageBoss(run, enemy);
    }
    if (enemy.type === 'lanzri' && enemy.hp > 0) {
      lanzriThresholds(run, enemy);
    }
    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.dead = true;
      run.kills += 1;
      run.nightKills += 1;
      const gain = (enemy.reward || 0) + (getNightModifier(run.night).rewardBonus || 0);
      run.embers += gain;
      addText(run, enemy.x, enemy.y - 0.3, '+' + gain, '#ffd166', 13, 0.8);
      const isBoss = enemy.type === 'boss';
      const isLanzri = enemy.type === 'lanzri';
      const isBig = isBoss || isLanzri;
      const rgb = isLanzri ? '96,165,250' : '251,113,133';
      addSparks(run, enemy.x, enemy.y, isBig ? rgb : '255,196,110', isBig ? 24 : 6, isBig ? 2.4 : 1.3, isBig ? 0.9 : 0.45);
      if (isBig) {
        addPulse(run, enemy.x, enemy.y, 0.2, 2.4, rgb, 0.7, 4);
        addText(run, enemy.x, enemy.y - 0.8, isLanzri ? 'Lanzri пал!' : 'Бишкек пал!', '#ffe1d6', 18, 1.3);
        run.events.push(isLanzri ? 'lanzriKill' : 'bossKill');
      } else {
        run.events.push('kill');
      }
      if (source === 'spikes') run.events.push('killSpike');
    }
  }

  function enrageBoss(run, boss) {
    if (!boss || boss.enraged) return;
    boss.enraged = true;
    boss.speed *= 1.35;
    addText(run, boss.x, boss.y - 1, 'Бишкек в ярости!', '#fecdd3', 18, 1.4);
    addPulse(run, boss.x, boss.y, 0.3, 2.6, '251,113,133', 0.7, 4);
    addSparks(run, boss.x, boss.y, '251,113,133', 18, 2.2, 0.8);
    const laneCount = getMap(run).lanes.length;
    for (let k = 0; k < 2; k++) {
      spawnEnemy(run, { type: 'ghost', lane: (boss.lane + k) % laneCount });
    }
    run.events.push('bossEnrage');
  }

  function lanzriThresholds(run, e) {
    if (!e || e.dead) return;
    if (!e.rewriteUsed && e.hp <= e.maxHp * 0.35) {
      e.rewriteUsed = true;
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.12);
      e.speed *= 1.18;
      e.enraged = true;
      addText(run, e.x, e.y - 1, 'История переписана!', '#bfdbfe', 18, 1.4);
      addPulse(run, e.x, e.y, 0.3, 2.8, '96,165,250', 0.7, 4);
      addSparks(run, e.x, e.y, '96,165,250', 18, 2.2, 0.8);
      run.events.push('lanzriRewrite');
    }
    while (e.summonStage < 3 && e.hp > 0 && e.hp <= e.maxHp * (1 - 0.25 * (e.summonStage + 1))) {
      e.summonStage += 1;
      const laneCount = getMap(run).lanes.length;
      const squads = [
        ['zombie', 'zombie'],
        ['skeleton', 'skeleton', 'ghost'],
        ['creeper', 'skeleton', 'ghost'],
      ][e.summonStage - 1];
      squads.forEach(function (type, k) {
        spawnEnemy(run, { type: type, lane: (e.lane + k + e.summonStage) % laneCount });
      });
      addText(run, e.x, e.y - 0.7, 'Мобилизация!', '#bfdbfe', 17, 1.2);
      addPulse(run, e.x, e.y, 0.3, 2.2, '96,165,250', 0.6, 3.5);
      run.events.push('lanzriSummon');
    }
  }

  function enemyAbilities(run, dt) {
    const buildings = run.buildings;
    for (let i = 0; i < run.enemies.length; i++) {
      const e = run.enemies[i];
      if (e.dead || e.escaped) continue;
      const isWitch = e.type === 'witch';
      const isLanzri = e.type === 'lanzri';
      if (!isWitch && !isLanzri) continue;
      if (e.hexCd > 0) {
        e.hexCd -= dt;
        if (e.hexCd > 0) continue;
      }
      const radius = isWitch ? 2.5 : 3.6;
      const maxTargets = isWitch ? 1 : 2;
      const stunTime = isWitch ? 1.8 : 2;
      const cooldown = isWitch ? 5.6 : 6.8;
      const rgb = isWitch ? '232,121,249' : '96,165,250';
      const found = [];
      for (let j = 0; j < buildings.length; j++) {
        const b = buildings[j];
        if (b.type === 'wall' || b.type === 'spikes') continue;
        if ((b.stun || 0) > 0) continue;
        const d = Math.hypot(b.x + 0.5 - e.x, b.y + 0.5 - e.y);
        if (d <= radius) found.push({ b: b, d: d });
      }
      found.sort(function (a, b) { return a.d - b.d; });
      const targets = found.slice(0, maxTargets);
      if (targets.length) {
        targets.forEach(function (t, k) {
          t.b.stun = stunTime;
          pushFx(run, {
            kind: 'beam', x1: e.x, y1: e.y, x2: t.b.x + 0.5, y2: t.b.y + 0.5,
            ttl: 0.3, life: 0.3, width: isLanzri ? 4 : 3.5, color: rgb,
          });
          addPulse(run, t.b.x + 0.5, t.b.y + 0.5, 0.15, 0.95, rgb, 0.35, 2.4);
          if (k === 0) addText(run, t.b.x + 0.5, t.b.y + 0.25, isLanzri ? 'Пересмотр!' : 'Проклятие!', isLanzri ? '#bfdbfe' : '#f0abfc', 13, 0.8);
        });
        e.hexCd = cooldown;
        run.events.push(isLanzri ? 'lanzriHex' : 'hex');
      } else {
        e.hexCd = 0.7;
      }
    }
  }

  function pickTarget(run, building, range) {
    const bx = building.x + 0.5;
    const by = building.y + 0.5;
    const r2 = range * range;
    let best = null;
    let bestRemain = Infinity;
    const map = getMap(run);
    for (let i = 0; i < run.enemies.length; i++) {
      const e = run.enemies[i];
      if (e.dead || e.escaped) continue;
      const dx = e.x - bx;
      const dy = e.y - by;
      if (dx * dx + dy * dy > r2) continue;
      const remain = (map.lanes[e.lane].length - 1) - e.p;
      if (remain < bestRemain - 1e-9) {
        best = e;
        bestRemain = remain;
      }
    }
    return best;
  }

  function towersAct(run, dt) {
    const buildings = run.buildings;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.stun > 0) {
        b.stun = Math.max(0, b.stun - dt);
        continue;
      }
      if (b.type === 'wall') continue;
      if (b.cd > 0) b.cd = Math.max(0, b.cd - dt);
      const st = statsFor(run, b.type);
      const bx = b.x + 0.5;
      const by = b.y + 0.5;

      if (b.type === 'torch') {
        if (b.cd > 0) continue;
        const r2 = st.range * st.range;
        let found = false;
        for (let k = 0; k < run.enemies.length; k++) {
          const e = run.enemies[k];
          if (e.dead || e.escaped) continue;
          const dx = e.x - bx;
          const dy = e.y - by;
          if (dx * dx + dy * dy <= r2) {
            if (!found) found = true;
            damageEnemy(run, e, st.damage, 'torch');
          }
        }
        if (found) {
          b.cd = st.interval;
          addPulse(run, bx, by, 0.32, st.range, '255,170,74', 0.36, 2.2);
          run.events.push('torch');
        }
      } else if (b.type === 'wolf') {
        if (b.cd > 0) continue;
        const target = pickTarget(run, b, st.range);
        if (!target) continue;
        b.cd = st.interval;
        damageEnemy(run, target, st.damage, 'wolf');
        applySlow(target, st.slow, 0.9);
        pushFx(run, {
          kind: 'hit', x: target.x, y: target.y, r: 0.34,
          ttl: 0.22, life: 0.22, color: '220,235,255',
        });
        addSparks(run, target.x, target.y, '205,225,255', 2, 0.8, 0.25);
        run.events.push('wolf');
      } else if (b.type === 'beacon') {
        if (b.cd > 0) continue;
        const target = pickTarget(run, b, st.range);
        if (!target) continue;
        b.cd = st.interval;
        damageEnemy(run, target, st.damage, 'beacon');
        pushFx(run, {
          kind: 'beam', x1: bx, y1: by, x2: target.x, y2: target.y,
          ttl: 0.24, life: 0.24, width: 5, color: '121,231,255',
        });
        addPulse(run, target.x, target.y, 0.08, 0.45, '121,231,255', 0.25, 2);
        addSparks(run, target.x, target.y, '121,231,255', 4, 1.3, 0.3);
        run.events.push('beacon');
      } else if (b.type === 'spikes') {
        if (b.cd > 0) continue;
        let found = false;
        for (let k = 0; k < run.enemies.length; k++) {
          const e = run.enemies[k];
          if (e.dead || e.escaped) continue;
          const dx = e.x - bx;
          const dy = e.y - by;
          if (dx * dx + dy * dy <= HIT_RADIUS * HIT_RADIUS) {
            if (!found) found = true;
            damageEnemy(run, e, st.damage, 'spikes');
          }
        }
        if (found) {
          b.cd = st.cooldown;
          addPulse(run, bx, by, 0.18, 0.8, '255,222,150', 0.3, 2.4);
          addSparks(run, bx, by, '255,222,150', 5, 1.1, 0.35);
          run.events.push('spikes');
        }
      }
    }
  }

  function moveEnemies(run, dt) {
    const map = getMap(run);
    const enemies = run.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead || e.escaped) continue;
      if (e.hitT > 0) e.hitT = Math.max(0, e.hitT - dt);
      if (e.slowT > 0) {
        e.slowT = Math.max(0, e.slowT - dt);
        if (e.slowT === 0) e.slowPower = 0;
      }
      if (e.wallFx > 0) e.wallFx = Math.max(0, e.wallFx - dt);

      const lane = map.lanes[e.lane];
      const lastIndex = lane.length - 1;
      const slowed = e.slowT > 0 ? (1 - (e.slowPower || 0)) : 1;
      let nextP = e.p + e.speed * slowed * dt;
      const nextIndex = Math.min(Math.floor(e.p) + 1, lastIndex);
      let wall = null;

      if (nextIndex < lastIndex) {
        const nextCell = lane[nextIndex];
        const b = findBuilding(run, nextCell.x, nextCell.y);
        if (b && b.type === 'wall' && e.type !== 'ghost') wall = b;
      }

      if (wall) {
        const stopP = nextIndex - WALL_STOP;
        if (e.p < stopP) nextP = Math.min(nextP, stopP);
        if (nextP >= stopP - 0.0001) {
          nextP = Math.max(e.p, stopP);
          wall.hp -= e.wallDps * dt;
          if (e.wallFx <= 0) {
            e.wallFx = 0.42;
            addSparks(run, wall.x + 0.5, wall.y + 0.5, '214,170,105', 3, 0.8, 0.3);
            run.events.push('wallHit');
          }
          if (wall.hp <= 0) {
            const wx = wall.x + 0.5;
            const wy = wall.y + 0.5;
            removeBuilding(run, wall);
            addPulse(run, wx, wy, 0.15, 0.85, '214,170,105', 0.35, 2.5);
            addSparks(run, wx, wy, '214,170,105', 10, 1.6, 0.55);
            run.events.push('wallBreak');
          }
        }
      }

      e.p = nextP;

      if (e.p >= lastIndex) {
        const at = posAt(lane, lastIndex);
        e.x = at.x;
        e.y = at.y;
        hitHeart(run, e);
        continue;
      }

      const pos = posAt(lane, e.p);
      e.x = pos.x;
      e.y = pos.y;
    }
  }

  function hitHeart(run, enemy) {
    let damage = enemy.heartDamage;
    const hx = getMap(run).heart.x + 0.5;
    const hy = getMap(run).heart.y + 0.5;
    if (run.ward > 0) {
      run.ward -= 1;
      damage = 0;
      addText(run, hx, hy - 0.8, 'Оберег!', '#c4b5fd', 17, 1.0);
      addPulse(run, hx, hy, 0.3, 1.7, '167,139,250', 0.6, 3);
      run.events.push('ward');
    }
    if (damage > 0) {
      run.hearts = Math.max(0, run.hearts - damage);
      addText(run, hx, hy - 0.8, '−' + damage, '#fb7185', 20, 1.0);
      addPulse(run, hx, hy, 0.3, 2.2, '251,113,133', 0.55, 4);
      addSparks(run, hx, hy, '251,113,133', 14, 2.1, 0.65);
      run.events.push('heart');
    }
    enemy.escaped = true;
    run.leaks += 1;
    addSparks(run, enemy.x, enemy.y, enemy.type === 'boss' ? '251,113,133' : enemy.type === 'lanzri' ? '96,165,250' : enemy.type === 'ghost' ? '196,181,253' : '255,150,90', 8, 1.8, 0.55);
  }

  function useNimbus(run) {
    if (!run || run.phase !== 'night' || run.nimbusCd > 0) return false;
    const st = nimbusStats(run);
    const map = getMap(run);
    const hx = map.heart.x + 0.5;
    const hy = map.heart.y + 0.5;
    run.nimbusCd = st.cooldown;
    const targets = run.enemies.slice();
    for (let i = 0; i < targets.length; i++) {
      const e = targets[i];
      if (e.dead || e.escaped) continue;
      applySlow(e, st.slow, st.duration);
      damageEnemy(run, e, st.damage, 'nimbus');
    }
    addPulse(run, hx, hy, 0.4, 12, '253,224,71', 0.65, 5);
    addPulse(run, hx, hy, 0.2, 8, '255,247,214', 0.45, 3);
    addText(run, hx, hy - 1, 'Нимб!', '#fde68a', 22, 1);
    addSparks(run, hx, hy, '253,224,71', 16, 2.4, 0.8);
    run.enemies = run.enemies.filter(function (e) { return !e.dead && !e.escaped; });
    run.events.push('nimbus');
    return true;
  }

  function rollRewards(run) {
    const sig = CARDS.map(function (c) { return run.up[c.id] || 0; }).join('');
    const rng = mulberry32(hashStr(run.seedKey + ':' + run.night + ':' + sig));
    const pool = CARDS.filter(function (card) {
      const level = run.up[card.id] || 0;
      if (level >= card.max) return false;
      if (card.id === 'heartMax' && run.maxHearts >= MAX_HEARTS) return false;
      return true;
    });
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, 3).map(function (c) { return c.id; });
  }

  function completeNight(run) {
    run.nightsCleared = run.night;
    const bonus = 14 + run.night * 3 + 8 * ((run.up && run.up.dawnTithe) || 0);
    run.embers += bonus;
    run.lastLoot = { bonus: bonus, kills: run.nightKills };
    run.events.push('dawn');
    if (run.night >= TOTAL_NIGHTS) {
      run.phase = 'victory';
      run.events.push('victory');
    } else {
      run.phase = 'reward';
      run.rewardIds = rollRewards(run);
    }
  }

  function chooseUpgrade(run, id) {
    if (run.phase !== 'reward') return false;
    const card = CARD_BY_ID[id];
    if (!card || run.rewardIds.indexOf(id) === -1) return false;
    run.up[id] = (run.up[id] || 0) + 1;
    if (id === 'heartMax') {
      run.maxHearts = Math.min(MAX_HEARTS, run.maxHearts + 1);
      run.hearts = Math.min(run.maxHearts, run.hearts + 1);
    }
    run.rewardIds = [];
    run.night += 1;
    run.phase = 'day';
    run.prepTime = PREP_TIME;
    run.ward = run.up.heartWard || 0;
    run.spawnPlan = [];
    run.spawnIndex = 0;
    run.enemies = [];
    const wallStats = statsFor(run, 'wall');
    run.buildings.forEach(function (b) {
      b.cd = 0;
      b.stun = 0;
      if (b.type === 'wall') b.hp = wallStats.hp;
    });
    run.events.push('choose');
    return true;
  }

  function stepNight(run, dt) {
    run.nightTime += dt;
    if (run.nimbusCd > 0) run.nimbusCd = Math.max(0, run.nimbusCd - dt);
    const plan = run.spawnPlan;
    while (run.spawnIndex < plan.length && plan[run.spawnIndex].t <= run.nightTime) {
      spawnEnemy(run, plan[run.spawnIndex]);
      run.spawnIndex += 1;
    }

    enemyAbilities(run, dt);
    towersAct(run, dt);
    moveEnemies(run, dt);

    const alive = [];
    for (let i = 0; i < run.enemies.length; i++) {
      const e = run.enemies[i];
      if (!e.dead && !e.escaped) alive.push(e);
    }
    run.enemies = alive;

    if (run.hearts <= 0) {
      run.phase = 'defeat';
      run.defeatNight = run.night;
      run.events.push('defeat');
      return;
    }
    if (run.spawnIndex >= plan.length && alive.length === 0) {
      completeNight(run);
    }
  }

  function step(run, dt) {
    if (!run) return;
    let delta = Number(dt);
    if (!isFinite(delta) || delta <= 0) delta = 0;
    if (delta > 0.25) delta = 0.25;

    stepFx(run, delta);

    if (run.phase === 'day') {
      run.prepTime -= delta;
      if (run.prepTime <= 0) {
        run.prepTime = 0;
        startNight(run);
      }
    } else if (run.phase === 'night') {
      stepNight(run, delta);
    }
  }

  function computeScore(run) {
    const victory = run.phase === 'victory';
    return Math.max(0, Math.round(
      run.kills * 10 +
      run.nightsCleared * 250 +
      run.hearts * 100 +
      (victory ? 1000 : 0)
    ));
  }

  function takeEvents(run) {
    const list = run.events || [];
    run.events = [];
    return list;
  }

  /* ------------------------------------------------------------------ */
  /*  Экспорт                                                            */
  /* ------------------------------------------------------------------ */

  const api = {
    COLS: COLS,
    ROWS: ROWS,
    TILE: TILE,
    TOTAL_NIGHTS: TOTAL_NIGHTS,
    PREP_TIME: PREP_TIME,
    START_EMBERS: START_EMBERS,
    START_HEARTS: START_HEARTS,
    MAX_HEARTS: MAX_HEARTS,
    MAPS: MAPS,
    BUILDING_ORDER: BUILDING_ORDER,
    BUILDINGS: BUILDINGS,
    ENEMIES: ENEMIES,
    WAVES: WAVES,
    CARDS: CARDS,
    CARD_BY_ID: CARD_BY_ID,
    cellKey: cellKey,
    getMap: getMap,
    cellKind: cellKind,
    dailyInfo: dailyInfo,
    newRun: newRun,
    costOf: costOf,
    statsFor: statsFor,
    canPlace: canPlace,
    placeBuilding: placeBuilding,
    sellBuilding: sellBuilding,
    startNight: startNight,
    step: step,
    chooseUpgrade: chooseUpgrade,
    computeScore: computeScore,
    getForecast: getForecast,
    countWave: countWave,
    posAt: posAt,
    tileCenter: tileCenter,
    hashStr: hashStr,
    takeEvents: takeEvents,
    nimbusStats: nimbusStats,
    useNimbus: useNimbus,
    getNightModifier: getNightModifier,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DawnEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
