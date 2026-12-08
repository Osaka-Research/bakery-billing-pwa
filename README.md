# Bakery Billing PWA

Offline-first counter POS PWA and self-hosted pickup-order server for bakeries—browser-native billing, stock tracking, UPI QR payments, receipt printing, and CODE128 barcode fulfillment with zero build step.

![Version](https://img.shields.io/github/v/tag/Osaka-Research/bakery-billing-pwa?label=version)
![Stack](https://img.shields.io/badge/stack-Vanilla%20JS%20%7C%20Express-1a1a1a)
![PWA](https://img.shields.io/badge/PWA-Offline--First-FF4D6D)
![GitHub stars](https://img.shields.io/github/stars/Osaka-Research/bakery-billing-pwa?style=social)

```mermaid
flowchart LR
    C["Customer Phone (/customer/)"] -->|"POST /api/orders"| S["Express + lowdb (server.js)"]
    S -->|"upi://pay QR + BKY Barcode"| C
    S -->|"Poll & Lookup /api/orders"| ST["Staff Fulfillment (/staff-orders/)"]
    C -->|"Show CODE128 Barcode"| ST
    POS["Counter POS PWA (/)"] <-->|"Offline Cache & Storage"| SW["Service Worker + localStorage"]
    POS -->|"window.print()"| PR["Thermal / Receipt Printer"]
```

[Quick Start](#quick-start) · [How It Works](#how-it-works) · [Features](#features) · [API & Configuration](#api--configuration)

---

## Why Bakery Billing PWA

Small bakery counters need fast tap-to-bill checkout, instant UPI QR codes, and print-ready receipts without monthly SaaS fees, mandatory cloud logins, or a frontend build pipeline. Bakery Billing runs either as a standalone offline-first PWA in the browser or alongside a lightweight Express + `lowdb` server for customer pickup orders.

| Capability | Bakery Billing PWA | Typical Cloud POS SaaS |
|---|---|---|
| **Offline Counter Billing** | Full Service Worker cache (`sw.js`) + `localStorage` | Requires active internet / degrades offline |
| **Build & Dependencies** | Zero build step for UI; 2 npm deps (`express`, `lowdb`) for server | Heavy bundler / proprietary cloud runtime |
| **UPI Payments** | Direct `upi://pay` QR & app deep links (`0%` platform fee) | Gateway fees or locked merchant processors |
| **Customer Pickup Flow** | Built-in `/customer/` QR checkout + `/staff-orders/` ZXing scanner | Paid add-on or separate KDS subscription |
| **Data Ownership** | Browser `localStorage` + local JSON (`server/data/db.json`) | Vendor-hosted multi-tenant cloud |

---

## Features

- **Tap-to-Bill Counter POS (`/`)**: Ships with 85 categorized items (`items.js`) across cakes, bakery, savory, biscuits, drinks, ice cream, chocolate, snacks, and party supplies, complete with automatic starting prices (`assignDefaultPrices`), inline price editing, and custom item creation (`+ Add Item`).
- **Offline-First PWA with Auto-Update (`sw.js`, `version.js`)**: Caches core assets for offline tablet use while running network-first checks on `version.js` and `index.html`, polling every 60 seconds and reloading automatically when `APP_VERSION` is bumped.
- **Per-Item Stock Enforcement & 7-Day Sales Analytics**: Items default to unlimited (`∞`) until a stock count is set; tracked items show `ok`, `low`, and `out` badges, block overselling, deduct on checkout, and feed a built-in analytics drawer (today's revenue, 7-day daily totals, top-selling items, and revenue by category).
- **UPI QR Payments & Print-Ready Receipts**: Generates full-screen `upi://pay` QR codes from your configured UPI VPA and displays a monospace receipt modal with `@media print` styling for thermal or desktop printers.
- **Customer Self-Order Portal (`/customer/`)**: Mobile-friendly menu showing all items with a configured price (`> 0`), live cart bar, server-validated totals, UPI QR / app deep-link checkout, and a `BKY000001`-format CODE128 pickup barcode rendered via `JsBarcode`.
- **Staff Fulfillment & Camera Barcode Scanner (`/staff-orders/`)**: Polls `Received` and `Fulfilled` queues every 5 seconds, lets staff edit UPI settings and item prices, and supports instant order lookup via manual entry or camera barcode scanning (`ZXing`).

---

## Quick Start

### Option A: Full Stack (Counter POS + Customer Ordering + Staff Fulfillment)

1. **Clone and install server dependencies** (Node.js 18+ recommended):
   ```bash
   git clone https://github.com/Osaka-Research/bakery-billing-pwa.git
   cd bakery-billing-pwa/server
   npm install
   ```

2. **Start the server**:
   ```bash
   npm start
   ```
   Expected output:
   ```text
   Bakery orders server on http://0.0.0.0:3210
   ```

3. **Open the apps and verify the API**:
   - **Counter POS**: `http://localhost:3210/`
   - **Customer Order Portal**: `http://localhost:3210/customer/`
   - **Staff Order Fulfillment**: `http://localhost:3210/staff-orders/`

   ```bash
   curl -s http://localhost:3210/api/settings
   # {"upiVpa":"","upiName":"Bakery"}
   ```

> [!NOTE]
> Camera-based barcode scanning in `/staff-orders/` requires a browser secure context (`https://` or `http://localhost`). To use the camera scanner from another phone or tablet on your LAN, place `cert.pem` and `key.pem` inside `server/certs/`—`server.js` will automatically start an HTTPS listener on port `3443`.

### Option B: Counter POS Only (Static / Offline-First)

To run only the counter billing PWA (`index.html`) without customer online ordering, serve the repository root with any static HTTP server (such as `npx serve .` or GitHub Pages). All prices, stock counts, sales history, custom items, and UPI settings persist locally in the browser.

---

## How It Works

1. **Shared Catalog (`items.js`)**: Defines `RAW_ITEMS` (85 items) and exports them to both browser globals and Node (`server/server.js`).
2. **Counter POS (`index.html`)**: Persists state in browser `localStorage` under `bakery_prices_v1`, `bakery_stock_v1`, `bakery_sales_v1`, `bakery_custom_items_v1`, and `bakery_settings_v1`.
3. **Order Server (`server/server.js`)**: Serves static files for all three UIs and stores `orders`, `prices`, `settings`, and `nextId` in `server/data/db.json` using `lowdb`. Order totals are always calculated server-side from stored prices rather than trusting client-submitted totals.

### Key Files

```text
bakery-billing-pwa/
├── index.html             # Counter POS PWA (billing grid, stock, analytics, UPI QR, print receipt)
├── items.js               # 85-item catalog shared by browser UIs and Node server
├── manifest.json          # PWA web app manifest
├── sw.js                  # Service worker (network-first index/version, cache-first assets)
├── version.js             # APP_VERSION cache-busting timestamp
├── images/                # Local item thumbnails (1.jpg – 85.jpg)
├── vendor/                # Vendored JS libraries (jsbarcode, qrcode, zxing)
├── customer/
│   └── index.html         # Customer self-order portal with UPI QR & CODE128 receipt
├── staff-orders/
│   └── index.html         # Staff queue, camera barcode scanner, UPI & price settings
└── server/
    ├── package.json       # Express + lowdb dependencies
    └── server.js          # Static host, REST API, HTTP (:3210) & optional HTTPS (:3443)
```

---

## API & Configuration

### Environment Variables & TLS

| Variable / Path | Default | Description |
|---|---|---|
| `PORT` | `3210` | HTTP server listen port |
| `HOST` | `0.0.0.0` | Network interface to bind |
| `HTTPS_PORT` | `3443` | HTTPS listen port (enabled when TLS certs exist) |
| `server/certs/cert.pem` | — | TLS certificate path for LAN HTTPS |
| `server/certs/key.pem` | — | TLS private key path for LAN HTTPS |

### REST API Endpoints (`server/server.js`)

| Method & Endpoint | Body / Query | Description |
|---|---|---|
| `GET /api/settings` | — | Returns `{ upiVpa, upiName }` |
| `POST /api/settings` | `{ upiVpa, upiName }` | Updates store UPI VPA and display name |
| `GET /api/prices` | — | Returns `{ [itemId]: price }` map |
| `POST /api/prices` | `{ id, price }` | Sets price (`>= 0`) for an item ID |
| `POST /api/orders` | `{ customerName?, customerPhone?, items: [{ id, qty }] }` | Creates order with `BKY######` barcode and `upiLink` |
| `GET /api/orders` | `?status=received \| fulfilled` | Lists orders sorted newest-first |
| `GET /api/orders/barcode/:code` | — | Looks up an order by barcode (e.g. `BKY000001`) |
| `GET /api/orders/:id` | — | Fetches a single order by numeric ID |
| `POST /api/orders/:id/mark-paid` | — | Marks `paymentStatus` as `"paid"` |
| `POST /api/orders/:id/fulfill` | — | Marks `orderStatus` as `"fulfilled"` with timestamp |

---

## Contributing

Issues and pull requests are welcome. When updating front-end assets for the Counter POS PWA, bump `APP_VERSION` in `version.js` so active service worker clients pick up the update automatically.

If this project saved you time, consider starring the repository so others can find it.
