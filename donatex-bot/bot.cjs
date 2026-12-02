require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { Rcon } = require("rcon-client");

const TOKEN = process.env.DONATEX_TOKEN || "";
const API = "https://donatex.gg/api";
const INTERVAL = Number(process.env.POLL_INTERVAL || 15000);
const DRY_RUN = process.env.DRY_RUN !== "0";
const ALLOW_TEST = process.env.ALLOW_TEST === "1";
const STATE_FILE = path.resolve(process.env.STATE_FILE || "state.json");
const RCON_HOST = process.env.RCON_HOST || "";
const RCON_PORT = Number(process.env.RCON_PORT || 25575);
const RCON_PASSWORD = process.env.RCON_PASSWORD || "";
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK || "";

if (!TOKEN) {
  console.error("DONATEX_TOKEN не задан");
  process.exit(1);
}

let state = { lastTimestamp: null, processed: [] };
try {
  state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
} catch {}

function saveState() {
  if (state.processed.length > 500) state.processed = state.processed.slice(-500);
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

function log(...args) {
  console.log(new Date().toISOString(), ...args);
}

async function apiGet(endpoint, query = {}) {
  const url = new URL(API + endpoint);
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  const res = await fetch(url, {
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error(`DonateX ${res.status}: ${text.slice(0, 200)}`);
  return data;
}

async function notify(text) {
  if (!DISCORD_WEBHOOK) return;
  try {
    await fetch(DISCORD_WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text.slice(0, 1900) }),
    });
  } catch (e) {
    log("discord notify error", e.message);
  }
}

function parseDonation(d) {
  const amount = Number(d.amountInRub ?? d.amount ?? 0);
  const message = String(d.message || "");
  const lower = message.toLowerCase();

  let service = null;
  if (/разбан|разблок|unban/.test(lower)) service = "unban";
  else if (/спонсор|sponsor/.test(lower)) service = "sponsor";
  else if (amount >= 400) service = "unban";
  else if (amount >= 250) service = "sponsor";

  let nick = null;
  const explicit = message.match(/(?:ник|nick)\s*[:=]?\s*([A-Za-z0-9_]{3,16})/i);
  if (explicit) {
    nick = explicit[1];
  } else {
    const words = message.match(/[A-Za-z0-9_]{3,16}/g) || [];
    const blocked = /^(sponsor|unban|разбан|спонсор|на|мне|ник|nick)$/i;
    const candidates = words.filter((w) => !blocked.test(w));
    if (candidates.length) nick = candidates[0];
  }

  return { amount, message, service, nick };
}

async function grant(service, nick, amount) {
  const months = service === "sponsor" ? Math.max(1, Math.floor(amount / 250)) : 0;
  let command;
  if (service === "unban") command = `pardon ${nick}`;
  else command = `lp user ${nick} parent addtemp sponsor ${months * 30}d`;

  if (DRY_RUN || !RCON_HOST) {
    log("[dry-run]", command);
    return { command, dry: true };
  }

  const rcon = await Rcon.connect({
    host: RCON_HOST,
    port: RCON_PORT,
    password: RCON_PASSWORD,
  });
  try {
    const reply = await rcon.send(command);
    log("[rcon]", command, "->", String(reply).slice(0, 200));
  } finally {
    await rcon.end();
  }
  return { command, dry: false };
}

async function poll() {
  const donations = await apiGet("/v1/donations", { skip: 0, take: 25 });
  if (!Array.isArray(donations)) return;

  if (!state.lastTimestamp) {
    const newest = donations[0];
    if (newest) {
      state.lastTimestamp = newest.timestamp;
      for (const d of donations) state.processed.push(d.id);
      saveState();
      log("baseline set, existing donations skipped:", donations.length);
    }
    return;
  }

  const fresh = donations
    .filter((d) => d.timestamp && d.timestamp > state.lastTimestamp)
    .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));

  for (const d of fresh) {
    if (state.processed.includes(d.id)) continue;
    state.processed.push(d.id);
    if (d.isTest && !ALLOW_TEST) {
      log("skip test donation", d.id);
      continue;
    }

    const parsed = parseDonation(d);
    const who = d.username || "?";
    log("donation", who, parsed.amount, "₽", JSON.stringify(parsed.message), "=>", parsed.service, parsed.nick);

    if (!parsed.service || !parsed.nick || parsed.amount < 250) {
      await notify(`Донат ${parsed.amount} ₽ от ${who}: не удалось определить услугу/ник. Сообщение: ${parsed.message}`);
      continue;
    }

    try {
      const result = await grant(parsed.service, parsed.nick, parsed.amount);
      await notify(`Выдано: ${parsed.service} для ${parsed.nick} (${parsed.amount} ₽, донат от ${who})${result.dry ? " [dry-run]" : ""}`);
    } catch (e) {
      log("grant error", e.message);
      await notify(`Ошибка выдачи для ${parsed.nick}: ${e.message}`);
    }
  }

  const newestTs = donations[0] && donations[0].timestamp;
  if (newestTs && newestTs > state.lastTimestamp) state.lastTimestamp = newestTs;
  saveState();
}

async function main() {
  log("DonateX bot started", { dryRun: DRY_RUN, interval: INTERVAL, allowTest: ALLOW_TEST });
  await poll().catch((e) => log("poll error", e.message));
  setInterval(() => poll().catch((e) => log("poll error", e.message)), INTERVAL);
}

if (process.env.ONCE === "1") {
  poll()
    .then(() => { log("once done"); process.exit(0); })
    .catch((e) => { log("poll error", e.message); process.exit(1); });
} else {
  main();
}
