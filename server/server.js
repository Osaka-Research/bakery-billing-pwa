const fs = require("fs");
const path = require("path");
const https = require("https");
const express = require("express");
const low = require("lowdb");
const FileSync = require("lowdb/adapters/FileSync");
const RAW_ITEMS = require("../items.js");

const adapter = new FileSync(path.join(__dirname, "data", "db.json"));
const db = low(adapter);
db.defaults({
  nextId: 1,
  orders: [],
  settings: { upiVpa: "", upiName: "Bakery" },
  prices: {},
}).write();

/** Placeholder pricing so the customer menu isn't empty out of the box --
 * ported from index.html's assignDefaultPrices(). Every price here is
 * editable afterward from the staff app's Settings sheet. Only fills in
 * items that don't already have a price, so it never overwrites a real one. */
function seedDefaultPrices() {
  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
  const prices = db.get("prices").value();
  for (const item of RAW_ITEMS) {
    if (prices[item.id] > 0) continue;
    const name = item.item_name.toLowerCase();

    const leadingRs = name.match(/^(\d+)\s?rs\b/);
    if (leadingRs) {
      prices[item.id] = Number(leadingRs[1]);
      continue;
    }
    const numberInName = name.match(/\b(bakery|bis|ice cream|choch|lay)\s+(\d+)\b/);
    if (numberInName) {
      prices[item.id] = Number(numberInName[2]);
      continue;
    }

    let price;
    if (item.category === "cake") {
      if (/1 ?kg\b/.test(name)) price = randomInt(400, 750);
      else if (/1\/2 ?kg\b/.test(name)) price = randomInt(200, 400);
      else if (name.includes("photo")) price = randomInt(500, 800);
      else if (name.includes("ice cream")) price = randomInt(500, 900);
      else price = randomInt(30, 90);
    } else if (item.category === "savory") {
      price = randomInt(20, 45);
    } else if (item.category === "bakery") {
      price = name.includes("bread") ? randomInt(30, 50) : randomInt(10, 25);
    } else if (item.category === "drinks") {
      if (name.includes("water bottle")) price = randomInt(10, 20);
      else if (name.includes("2l")) price = randomInt(90, 120);
      else price = randomInt(15, 40);
    } else if (item.category === "chocolate") {
      price = randomInt(20, 60);
    } else if (item.category === "party") {
      price = randomInt(15, 80);
    } else {
      price = randomInt(10, 30);
    }
    prices[item.id] = price;
  }
  db.set("prices", prices).write();
}
seedDefaultPrices();

const app = express();
app.use(express.json());

// Serve the whole project (customer/, staff-orders/, vendor/, items.js, existing billing app)
app.use(express.static(path.join(__dirname, "..")));

function barcodeFor(id) {
  return "BKY" + String(id).padStart(6, "0");
}

// ---- settings (UPI VPA the QR/deep-link pays into) ----

app.get("/api/settings", (req, res) => {
  res.json(db.get("settings").value());
});

app.post("/api/settings", (req, res) => {
  const { upiVpa, upiName } = req.body || {};
  if (typeof upiVpa !== "string" || !upiVpa.trim()) {
    return res.status(400).json({ error: "upiVpa required" });
  }
  db.set("settings", { upiVpa: upiVpa.trim(), upiName: (upiName || "Bakery").trim() }).write();
  res.json(db.get("settings").value());
});

// ---- prices (set by staff; the customer app only shows items with a price > 0) ----

app.get("/api/prices", (req, res) => {
  res.json(db.get("prices").value());
});

app.post("/api/prices", (req, res) => {
  const { id, price } = req.body || {};
  if (id == null || typeof price !== "number" || price < 0) {
    return res.status(400).json({ error: "id and non-negative price required" });
  }
  db.set(`prices.${id}`, price).write();
  res.json(db.get("prices").value());
});

// ---- orders ----

app.post("/api/orders", (req, res) => {
  const { customerName, customerPhone, items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "items required" });
  }

  // Prices are looked up server-side from stored prices, never trusted from
  // the client -- otherwise anyone could submit an arbitrary total.
  const prices = db.get("prices").value();
  const itemsByCatalogId = new Map(RAW_ITEMS.map((it) => [it.id, it]));
  let total = 0;
  const resolvedItems = [];
  for (const line of items) {
    const catalogItem = itemsByCatalogId.get(line.id);
    const price = prices[line.id];
    const qty = Number(line.qty) || 0;
    if (!catalogItem || !price || qty <= 0) {
      return res.status(400).json({ error: `invalid item or unpriced item: ${line.id}` });
    }
    total += price * qty;
    resolvedItems.push({ id: line.id, item_name: catalogItem.item_name, qty, price });
  }

  const id = db.get("nextId").value();
  db.set("nextId", id + 1).write();

  const barcode = barcodeFor(id);
  const order = {
    id,
    barcode,
    customerName: (customerName || "").trim(),
    customerPhone: (customerPhone || "").trim(),
    items: resolvedItems,
    total,
    paymentStatus: "unpaid",
    orderStatus: "received",
    createdAt: new Date().toISOString(),
    fulfilledAt: null,
  };
  db.get("orders").push(order).write();

  const settings = db.get("settings").value();
  const upiLink = settings.upiVpa
    ? `upi://pay?pa=${encodeURIComponent(settings.upiVpa)}&pn=${encodeURIComponent(
        settings.upiName
      )}&am=${encodeURIComponent(total.toFixed(2))}&cu=INR&tn=${encodeURIComponent(
        "Order " + barcode
      )}`
    : null;

  res.status(201).json({ ...order, upiLink });
});

app.get("/api/orders", (req, res) => {
  const status = req.query.status;
  let orders = db.get("orders").value();
  if (status) {
    orders = orders.filter((o) => o.orderStatus === status);
  }
  orders = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(orders);
});

app.get("/api/orders/barcode/:code", (req, res) => {
  const order = db.get("orders").find({ barcode: req.params.code }).value();
  if (!order) return res.status(404).json({ error: "not found" });
  res.json(order);
});

app.get("/api/orders/:id", (req, res) => {
  const order = db.get("orders").find({ id: Number(req.params.id) }).value();
  if (!order) return res.status(404).json({ error: "not found" });
  res.json(order);
});

app.post("/api/orders/:id/mark-paid", (req, res) => {
  const order = db.get("orders").find({ id: Number(req.params.id) });
  if (!order.value()) return res.status(404).json({ error: "not found" });
  order.assign({ paymentStatus: "paid" }).write();
  res.json(order.value());
});

app.post("/api/orders/:id/fulfill", (req, res) => {
  const order = db.get("orders").find({ id: Number(req.params.id) });
  if (!order.value()) return res.status(404).json({ error: "not found" });
  order.assign({ orderStatus: "fulfilled", fulfilledAt: new Date().toISOString() }).write();
  res.json(order.value());
});

const PORT = process.env.PORT || 3210;
const HOST = process.env.HOST || "0.0.0.0";
app.listen(PORT, HOST, () => {
  console.log(`Bakery orders server on http://${HOST}:${PORT}`);
});

// HTTPS listener too -- camera-based barcode scanning needs a secure
// context, which plain http://<lan-ip> doesn't qualify as. Self-signed, so
// each device shows a one-time "not private" warning to accept.
const certPath = path.join(__dirname, "certs", "cert.pem");
const keyPath = path.join(__dirname, "certs", "key.pem");
if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
  const HTTPS_PORT = process.env.HTTPS_PORT || 3443;
  https
    .createServer({ cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) }, app)
    .listen(HTTPS_PORT, HOST, () => {
      console.log(`Bakery orders server (HTTPS) on https://${HOST}:${HTTPS_PORT}`);
    });
}
