# 💍 Jawad Wedding Studio — Full-Stack Website (2027 Edition)

A complete, production-shaped wedding photography business website:

- **Backend-first architecture** — 60+ REST endpoints, JWT auth with **public guest
  accounts (signup/login)**, user **profiles**, **review tools with rating stats**,
  **contact-us pipeline**, SQLite database, availability/conflict engine, rate limiting,
  validation, security headers, full test suite (64 tests).
- **2027-trendy frontend** — dark-first editorial design (oklch palette), aurora backdrop,
  glass nav, bento grids, scroll reveals, split-screen **login/signup page** with password
  strength meter, **profile dashboard**, **reviews section with live rating summary**, live
  availability calendar, contact cards, floating WhatsApp bubble, admin dashboard.
- **WhatsApp everywhere** — nav tab, floating bubble, contact cards, per-date "Ask on
  WhatsApp" links, "send enquiry via WhatsApp" composer, and admin reply-by-WhatsApp.
  Number is served from the backend config, so it can be changed without touching code.

**Default WhatsApp number:** `+92 344 2570 601` (wa.me/923442570601) — edit it any time in
*Admin → Settings* or via the `WHATSAPP_NUMBER` env var.

---

## 1. Requirements to install (what you need on your machine)

| Requirement | Version | Why |
|---|---|---|
| **Node.js** | **22.5 or newer** (Node 24 recommended) | The database uses Node's **built-in `node:sqlite`** module — no separate database server and no native addons to compile. Check with `node -v`. |
| **npm** | 10+ (comes with Node) | Installs the handful of pure-JS dependencies. |
| **Visual Studio Code** | any recent | Your editor (optional but recommended). |
| VS Code extensions (optional) | ESLint, Prettier, SQLite Viewer (`qwtel.sqlite-viewer`) | Nice-to-haves for linting and browsing the DB file. |

That's all. There is **no** separate database, no Docker, no compiler toolchain — Express,
JWT, bcrypt, zod and helmet are pure-JavaScript packages.

Get Node.js from <https://nodejs.org> (choose the LTS "22+" or Current line) or:
- Windows: `winget install OpenJS.NodeJS.LTS`
- macOS: `brew install node`
- Linux: `nvm install 24`

---

## 2. Run it locally (VS Code)

```bash
npm install        # 1. install dependencies
npm run dev        # 2. start with auto-reload → http://localhost:3000
# or: npm start    # production-style start
```

The database file is created and seeded automatically on first run
(`data/wedding.db` — SQLite with WAL). No manual migration step needed.

Open <http://localhost:3000> for the website and <http://localhost:3000/admin> for the
studio dashboard.

**Admin login (seeded, change immediately in production):**

```
URL:      http://localhost:3000/admin
Username: jawad
Password: Shalimar2027
```

Override the seed credentials with environment variables before first run
(`ADMIN_USERNAME`, `ADMIN_PASSWORD`) — see `.env.example`.

### Useful scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start with `node --watch` (auto-reload on edits) |
| `npm start` | Plain production start |
| `npm test` | Run the full API test suite (64 tests) |
| `npm run seed` | Re-apply seed rows (safe, idempotent) |
| `npm run reset` | Wipe the DB file and reseed from scratch |

### Run tests

```bash
npm test
```

64 tests cover: **guest signup (validation, duplicates → 409, rate limit)**, **login by
username OR email**, session introspection, guest-vs-admin access control (403),
**profile read/update (email conflict → 409)**, **password change (wrong current → 400)**,
**review tools (submit → hidden while pending → visible in /mine → admin approval → public
+ exact rating stats)**, auth (login/401/tampering), validation errors, rate limiting (429),
contact + enquiry lifecycle, availability engine (lead time, blocked dates, double-booking →
409), booking CRUD + cancel-frees-date, enquiry→booking conversion, gallery/photo CRUD,
testimonial moderation, newsletter lifecycle, admin stats aggregation, config updates,
page tracking and security headers.

---

## 3. What the backend contains

```
server.js                  entry: starts Express on PORT (default 3000)
src/
  config.js                env-driven configuration (secrets, WhatsApp, limits)
  app.js                   app factory — middleware chain + routes + static
  db/
    database.js            node:sqlite connection + migrations (tracked, idempotent)
    seed.js                business data: packages, albums, photos, testimonials…
    reset.js               wipe + reseed helper
  middleware/
    auth.js                JWT issue / authenticate / requireAuth / requireAdmin
    rateLimit.js           sliding-window limiter (per IP + bucket)
    validate.js            zod request validation → field-level 400 errors
    errorHandler.js        JSON errors, 404 catch-all, safe 4xx messages
    logger.js              structured request logger
  routes/                  (all mounted under /api)
    health.routes.js       GET /health — liveness + DB probe + uptime
    auth.routes.js         POST /auth/register (signup), login (username or email), /me, logout
    profile.routes.js      GET/PUT /profile · PUT /profile/password · GET /profile/overview
    reviews.routes.js      GET /reviews (+stats) · POST /reviews · GET /reviews/mine
    config.routes.js       public site config; admin PUT (WhatsApp number…)
    availability.routes.js month calendar, next-free, date check, blocked-dates CRUD
    packages.routes.js     public list + admin CRUD
    gallery.routes.js      albums + photos public read / admin write
    testimonials.routes.js admin moderation endpoints for reviews
    enquiries.routes.js    public POST for contact + booking forms (rate-limited) + admin list/filter/patch/delete
    bookings.routes.js     admin CRUD + conflict-checked create + from-enquiry convert
    newsletter.routes.js   subscribe / unsubscribe / admin list / delete
    stats.routes.js        admin dashboard aggregates + anonymous page tracking
  services/
    availability.js        the date-status engine (booked/blocked/lead-time)
    stats.js               dashboard aggregation queries
public/                    the website (vanilla JS, no build step)
  index.html               public site · login.html (sign in/sign up) · profile.html (dashboard) · admin.html
  css/site.css, css/admin.css · js/app.js, js/auth.js, js/profile.js, js/admin.js · img/
tests/                     6 test files + shared harness (in-memory DB per test)
```

### API surface (summary)

Public: `GET /api/health` · `GET /api/config` · `GET /api/packages` ·
`GET /api/albums` · `GET /api/albums/:slug` · `GET /api/reviews` (approved reviews +
rating summary/stats) · `POST /api/enquiries` (contact + booking forms) ·
`GET /api/availability/next` · `GET /api/availability/:YYYY-MM` ·
`POST /api/availability/check` · `POST /api/newsletter/subscribe|unsubscribe` ·
`POST /api/track` · `POST /api/auth/register` · `POST /api/auth/login` ·
`POST /api/auth/logout`

Guest/user (Bearer JWT): `GET /api/auth/me` · `GET/PUT /api/profile` ·
`PUT /api/profile/password` · `GET /api/profile/overview` (own enquiries + reviews) ·
`POST /api/reviews` (moderated submit) · `GET /api/reviews/mine`

Admin (Bearer JWT): `GET/PATCH/DELETE /api/enquiries[/:id]` ·
`GET/POST/PATCH/DELETE /api/bookings[/:id]` · `POST /api/bookings/from-enquiry/:id` ·
`GET/POST /api/blocked-dates` · `DELETE /api/blocked-dates/:date` ·
`GET/POST/DELETE /api/albums…` · `PATCH/DELETE /api/testimonials/:id` ·
`GET /api/admin/testimonials` (moderation queue incl. pending reviews) ·
`GET /api/admin/stats` · `GET /api/newsletter` · `DELETE /api/newsletter/:id` ·
`PUT /api/config` · package CRUD.

Examples:

```bash
# public: is 20 Feb 2027 free?
curl -X POST http://localhost:3000/api/availability/check \
  -H 'content-type: application/json' -d '{"date":"2027-02-20"}'

# create a couple account (signup)
curl -X POST http://localhost:3000/api/auth/register \
  -H 'content-type: application/json' \
  -d '{"username":"ayesha","email":"ayesha@example.com","password":"Nikah2027","full_name":"Ayesha & Hamza"}'

# login (username OR email works) and read your profile
TOKEN=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"username":"ayesha","password":"Nikah2027"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
curl -s http://localhost:3000/api/profile -H "authorization: Bearer $TOKEN"

# submit a review (held for moderation)
curl -X POST http://localhost:3000/api/reviews -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"quote":"The gallery made my mother cry, twice.","rating":5}'

# admin login and read the dashboard (also approves reviews via /admin)
ADMIN=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"username":"jawad","password":"Shalimar2027"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
curl -s http://localhost:3000/api/admin/stats -H "authorization: Bearer $ADMIN"
```

---

## 4. Configuration (environment variables)

Copy `.env.example` to `.env` (optional — every value has a sensible default):

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | |
| `HOST` | `0.0.0.0` | |
| `NODE_ENV` | `development` | `test` silences request logs |
| `DB_PATH` | `./data/wedding.db` | SQLite file location |
| `JWT_SECRET` | dev default | **must be changed in production** |
| `JWT_EXPIRES_IN` | `12h` | session length for admin and guest tokens |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `jawad` / `Shalimar2027` | seeded on first run only |
| `WHATSAPP_NUMBER` | `923442570601` | wa.me digits (no `+`, no spaces) |
| `RATE_WINDOW_MS` / `RATE_MAX_PUBLIC` / `RATE_MAX_AUTH` | `600000 / 30 / 10` | rate limiter tuning |

`npm run reset` after changing `ADMIN_*` values to reseed with the new credentials.

---

## 5. Deployment notes

- Works on any Node 22.5+ host (Render, Railway, Fly.io, a VPS, shared Node hosting).
  Set `JWT_SECRET` and the admin credentials as env vars; point `DB_PATH` at a
  persistent volume (or swap `node:sqlite` for a hosted Postgres when you outgrow it).
- The public site and API are same-origin (`/api/…`), so no CORS config is needed
  client-side; helmet CSP is already tuned for Google Fonts + self-hosted assets.
- Recommended hardening for production: HTTPS at the proxy, longer `JWT_SECRET`,
  and periodic `sqlite3 data/wedding.db ".backup backup.db"` backups.
