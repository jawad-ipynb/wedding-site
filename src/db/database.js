'use strict';
/**
 * Database layer — uses the Node.js built-in SQLite driver (node:sqlite),
 * so there are NO native addons to compile. Works on Windows, macOS & Linux
 * with Node 22.5+.
 *
 * Schema is created idempotently (CREATE TABLE IF NOT EXISTS ...) and tracked
 * in a `migrations` table so future schema changes can be applied in order.
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');

let db = null;

/** Open (and memoize) the database connection. */
function getDb() {
  if (db) return db;

  if (config.inMemory) {
    db = new DatabaseSync(':memory:');
  } else {
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
    db = new DatabaseSync(config.dbPath);
  }

  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

/** Allow tests to inject an isolated connection. */
function setDb(instance) {
  db = instance;
}

/* ------------------------------------------------------------------------ */
/* Migrations                                                                */
/* ------------------------------------------------------------------------ */

const MIGRATIONS = [
  {
    id: '001-core',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        role          TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin','staff')),
        created_at    TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS packages (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        slug        TEXT NOT NULL UNIQUE,
        name        TEXT NOT NULL,
        price_pkr   INTEGER NOT NULL,
        duration    TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        features    TEXT NOT NULL DEFAULT '[]',   -- JSON array of strings
        active      INTEGER NOT NULL DEFAULT 1,
        sort_order  INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS enquiries (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        name       TEXT NOT NULL,
        email      TEXT NOT NULL,
        phone      TEXT NOT NULL DEFAULT '',
        event_date TEXT,                          -- ISO date or NULL
        venue      TEXT NOT NULL DEFAULT '',
        package_id INTEGER REFERENCES packages(id) ON DELETE SET NULL,
        message    TEXT NOT NULL DEFAULT '',
        source     TEXT NOT NULL DEFAULT 'contact' CHECK (source IN ('contact','booking','whatsapp','newsletter')),
        status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','read','replied','archived')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status);
      CREATE INDEX IF NOT EXISTS idx_enquiries_date  ON enquiries(event_date);

      CREATE TABLE IF NOT EXISTS bookings (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        enquiry_id    INTEGER REFERENCES enquiries(id) ON DELETE SET NULL,
        name          TEXT NOT NULL,
        email         TEXT NOT NULL DEFAULT '',
        phone         TEXT NOT NULL DEFAULT '',
        event_date    TEXT NOT NULL,
        venue         TEXT NOT NULL DEFAULT '',
        package_id    INTEGER REFERENCES packages(id) ON DELETE SET NULL,
        amount_pkr    INTEGER NOT NULL DEFAULT 0,
        status        TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','completed','cancelled')),
        notes         TEXT NOT NULL DEFAULT '',
        created_at    TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_active_date
        ON bookings(event_date) WHERE status IN ('confirmed','completed');

      CREATE TABLE IF NOT EXISTS blocked_dates (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        date       TEXT NOT NULL UNIQUE,          -- ISO date
        reason     TEXT NOT NULL DEFAULT 'Unavailable',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS albums (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        slug        TEXT NOT NULL UNIQUE,
        title       TEXT NOT NULL,
        cover       TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        featured    INTEGER NOT NULL DEFAULT 0,
        sort_order  INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS photos (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        album_id   INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
        path       TEXT NOT NULL,
        caption    TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_photos_album ON photos(album_id);

      CREATE TABLE IF NOT EXISTS testimonials (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        couple     TEXT NOT NULL,
        quote      TEXT NOT NULL,
        avatar     TEXT NOT NULL DEFAULT '',
        rating     INTEGER NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
        approved   INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS newsletter (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        email        TEXT NOT NULL UNIQUE COLLATE NOCASE,
        unsubscribed INTEGER NOT NULL DEFAULT 0,
        created_at   TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS site_config (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS page_views (
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        path    TEXT NOT NULL,
        ts      TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_views_ts ON page_views(ts);
    `
  },
  {
    id: '002-accounts-reviews',
    // Public guest accounts with profile data, and reviews linked to accounts.
    // SQLite cannot ALTER a CHECK constraint in place, so the users table is
    // rebuilt: new schema → copy rows → drop old → rename.
    sql: `
      CREATE TABLE users_v2 (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email         TEXT UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        role          TEXT NOT NULL DEFAULT 'guest' CHECK (role IN ('admin','staff','guest')),
        full_name     TEXT NOT NULL DEFAULT '',
        phone         TEXT NOT NULL DEFAULT '',
        partner_name  TEXT NOT NULL DEFAULT '',
        wedding_date  TEXT,
        bio           TEXT NOT NULL DEFAULT '',
        avatar        TEXT NOT NULL DEFAULT '',
        created_at    TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users_v2 (id, username, password_hash, role, created_at)
        SELECT id, username, password_hash, role, created_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_v2 RENAME TO users;

      ALTER TABLE testimonials ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_testimonials_user ON testimonials(user_id);
    `
  }
];

function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  );`);
  const applied = new Set(db.prepare('SELECT id FROM migrations').all().map(r => r.id));
  for (const m of MIGRATIONS) {
    if (!applied.has(m.id)) {
      db.exec('BEGIN');
      try {
        db.exec(m.sql);
        db.prepare('INSERT INTO migrations (id) VALUES (?)').run(m.id);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }
  }
}

module.exports = { getDb, setDb, migrate };
