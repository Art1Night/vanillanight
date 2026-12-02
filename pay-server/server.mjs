import "dotenv/config";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import QRCode from "qrcode";
import { Rcon } from "rcon-client";

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const SHOP_ID = process.env.YOOKASSA_SHOP_ID || "";
const SECRET_KEY = process.env.YOOKASSA_SECRET_KEY || "";
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGIN || "https://art1night.fun,https://www.art1night.fun,http://127.0.0.1:4173")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const MOCK = process.env.MOCK === "1";
const PAYMENT_MODE = process.env.PAYMENT_MODE || "auto";
const DRY_RUN = process.env.DRY_RUN === "1" || !process.env.RCON_HOST;
const DATA_FILE = path.resolve(process.env.DATA_FILE || "orders.json");

const SERVICES = {
  sponsor: {
    amount: "250.00",
    title: "Спонсорка VanillaNight на 1 месяц",
    grant: "lp user %nick% parent addtemp sponsor 30d",
  },
  unban: {
    amount: "400.00",
    title: "Разблокировка аккаунта VanillaNight",
    grant: "pardon %nick%",
  },
};

let orders = {};
try {
  orders = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
} catch {
  orders = {};
}

function saveOrders() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(orders, null, 2), "utf8");
}

function log(...args) {
  console.log(new Date().toISOString(), ...args);
}

function cors(req, res) {
  const origin = req.headers.origin || "";
  if (ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function yookassaAuth() {
  return "Basic " + Buffer.from(`${SHOP_ID}:${SECRET_KEY}`).toString("base64");
}

async function yk(method, url, body) {
  const res = await fetch("https://api.yookassa.ru/v3" + url, {
    method,
    headers: {
      Authorization: yookassaAuth(),
      "Content-Type": "application/json",
      "Idempotence-Key": crypto.randomUUID(),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    log("YooKassa error", res.status, text.slice(0, 500));
    const err = new Error("YooKassa " + res.status);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function makeQr(text) {
  return QRCode.toDataURL(text, {
    width: 360,
    margin: 1,
    color: { dark: "#0b1020", light: "#ffffff" },
  });
}

async function grant(order) {
  if (order.granted) return;
  const svc = SERVICES[order.service];
  if (!svc) return;
  const command = svc.grant.replaceAll("%nick%", order.nick);
  if (DRY_RUN) {
    log("[grant dry-run]", command, "for", order.nick);
  } else {
    const rcon = await Rcon.connect({
      host: process.env.RCON_HOST,
      port: Number(process.env.RCON_PORT || 25575),
      password: process.env.RCON_PASSWORD || "",
    });
    try {
      const reply = await rcon.send(command);
      log("[grant rcon]", command, "->", String(reply).slice(0, 200));
    } finally {
      await rcon.end();
    }
  }
  order.granted = true;
  order.grantedAt = new Date().toISOString();
  order.status = "succeeded";
  saveOrders();
}

async function markPaid(payment) {
  const id = payment.id;
  const meta = payment.metadata || {};
  let order = orders[id];
  if (!order && meta.nick && SERVICES[meta.service]) {
    order = {
      id,
      orderId: meta.order_id || id,
      service: meta.service,
      nick: meta.nick,
      discord: meta.discord || "",
      amount: payment.amount ? payment.amount.value : SERVICES[meta.service].amount,
      status: "pending",
      createdAt: new Date().toISOString(),
      granted: false,
    };
    orders[id] = order;
  }
  if (!order) return null;
  order.status = payment.status;
  if (payment.status === "succeeded") await grant(order);
  saveOrders();
  return order;
}

async function createPayment({ service, nick, discord }) {
  const svc = SERVICES[service];
  if (!svc) {
    const e = new Error("unknown service");
    e.status = 400;
    throw e;
  }
  if (!/^[A-Za-z0-9_]{3,16}$/.test(String(nick || ""))) {
    const e = new Error("bad nick");
    e.status = 400;
    throw e;
  }

  if (MOCK) {
    const id = "mock_" + crypto.randomUUID();
    const qr = await makeQr("https://example.com/mock-pay/" + id);
    orders[id] = {
      id,
      orderId: id,
      service,
      nick,
      discord: discord || "",
      amount: svc.amount,
      status: "pending",
      createdAt: new Date().toISOString(),
      granted: false,
      mock: true,
      mockCreated: Date.now(),
    };
    saveOrders();
    return { id, status: "pending", mode: "qr", qrImage: qr, amount: svc.amount, service };
  }

  const orderId = crypto.randomUUID();
  const meta = { order_id: orderId, service, nick, discord: discord || "" };
  const base = {
    amount: { value: svc.amount, currency: "RUB" },
    capture: true,
    description: svc.title,
    metadata: meta,
  };

  let payment;
  let mode;

  if (PAYMENT_MODE === "embedded") {
    payment = await yk("POST", "/payments", { ...base, confirmation: { type: "embedded" } });
    mode = "embedded";
  } else {
    try {
      payment = await yk("POST", "/payments", {
        ...base,
        confirmation: { type: "qr" },
        payment_method_data: { type: "sbp" },
      });
      mode = "qr";
    } catch (err) {
      // В тестовом магазине СБП может быть недоступно — тогда встроенный виджет.
      if (err.status !== 400 || PAYMENT_MODE === "qr") throw err;
      log("SBP QR unavailable, fallback to embedded widget");
      payment = await yk("POST", "/payments", { ...base, confirmation: { type: "embedded" } });
      mode = "embedded";
    }
  }

  const confirmation = payment.confirmation || {};
  const qrImage = mode === "qr" && confirmation.confirmation_data
    ? await makeQr(confirmation.confirmation_data)
    : null;
  const confirmationToken = mode === "embedded" ? confirmation.confirmation_token : null;

  if (mode === "qr" && !qrImage) throw new Error("no QR data");
  if (mode === "embedded" && !confirmationToken) throw new Error("no embedded token");

  orders[payment.id] = {
    id: payment.id,
    orderId,
    service,
    nick,
    discord: discord || "",
    amount: svc.amount,
    status: payment.status,
    createdAt: new Date().toISOString(),
    granted: false,
    mode,
  };
  saveOrders();
  return { id: payment.id, status: payment.status, mode, qrImage, confirmationToken, amount: svc.amount, service };
}

async function getPayment(id) {
  if (MOCK) {
    const order = orders[id];
    if (!order) return null;
    if (Date.now() - order.mockCreated > 12000) {
      order.status = "succeeded";
      await grant(order);
    }
    saveOrders();
    return order;
  }
  const payment = await yk("GET", "/payments/" + encodeURIComponent(id));
  return await markPaid(payment);
}

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    const url = new URL(req.url, "http://localhost");
    const pathname = url.pathname;

    if (req.method === "POST" && pathname === "/api/pay") {
      const body = await readBody(req);
      const result = await createPayment({
        service: String(body.service || ""),
        nick: String(body.nick || "").trim(),
        discord: String(body.discord || "").trim().slice(0, 64),
      });
      json(res, 200, { ok: true, ...result });
      return;
    }

    if (req.method === "GET" && pathname.startsWith("/api/pay/")) {
      const id = decodeURIComponent(pathname.slice("/api/pay/".length));
      const order = await getPayment(id);
      if (!order) {
        json(res, 404, { ok: false, error: "not_found" });
        return;
      }
      json(res, 200, {
        ok: true,
        id: order.id,
        status: order.status,
        service: order.service,
        nick: order.nick,
        granted: order.granted,
      });
      return;
    }

    if (req.method === "POST" && pathname === "/api/yookassa/webhook") {
      const body = await readBody(req);
      if (body && body.event === "payment.succeeded" && body.object && body.object.id) {
        const payment = await yk("GET", "/payments/" + encodeURIComponent(body.object.id));
        await markPaid(payment);
      }
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ok");
      return;
    }

    if (req.method === "GET" && pathname === "/health") {
      json(res, 200, { ok: true, mock: MOCK, dryRun: DRY_RUN });
      return;
    }

    json(res, 404, { ok: false, error: "not_found" });
  } catch (err) {
    log("request error", err && err.stack ? err.stack : err);
    json(res, err.status || 500, { ok: false, error: err.status === 400 ? "bad_request" : "server_error" });
  }
});

server.listen(PORT, HOST, () => {
  log("VanillaNight pay server on http://" + HOST + ":" + PORT);
  log("mock:", MOCK, "| dryRun:", DRY_RUN);
  if (!MOCK && (!SHOP_ID || !SECRET_KEY)) log("WARNING: YOOKASSA_SHOP_ID / SECRET_KEY not set");
});
