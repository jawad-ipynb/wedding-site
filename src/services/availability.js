'use strict';
/**
 * Availability engine.
 *
 * A date's status is decided by three sources, in priority order:
 *   1. blocked_dates      -> 'blocked'   (photographer unavailable / holiday)
 *   2. active bookings    -> 'booked'    (confirmed or completed booking)
 *   3. default            -> 'available'
 * Past dates additionally carry a 'past' flag so the UI can grey them out.
 *
 * New bookings also respect `booking_lead_days` from site_config — clients
 * cannot book inside the notice window.
 */
const { getDb } = require('../db/database');

const ACTIVE_STATUSES = ['confirmed', 'completed'];

function pad(n) { return String(n).padStart(2, '0'); }
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getLeadDays() {
  const db = getDb();
  const row = db.prepare(`SELECT value FROM site_config WHERE key='booking_lead_days'`).get();
  const n = row ? Number(row.value) : 14;
  return Number.isFinite(n) && n >= 0 ? n : 14;
}

/** Full month calendar: each entry = { date, weekday, status, note } */
function monthCalendar(ym) {
  const db = getDb();
  const [year, month] = ym.split('-').map(Number);
  if (!year || !month || month < 1 || month > 12) {
    const err = new Error('month must look like YYYY-MM'); err.status = 400; throw err;
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const first = `${ym}-01`, last = `${ym}-${pad(daysInMonth)}`;

  const blocked = new Map(
    db.prepare('SELECT date, reason FROM blocked_dates WHERE date BETWEEN ? AND ?').all(first, last)
      .map(r => [r.date, r.reason])
  );
  const booked = new Map(
    db.prepare(`SELECT event_date, name, venue FROM bookings
                WHERE status IN ('confirmed','completed') AND event_date BETWEEN ? AND ?`)
      .all(first, last).map(r => [r.event_date, r])
  );

  const today = todayISO();
  const calendar = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${ym}-${pad(d)}`;
    let status = 'available', note = null;
    if (blocked.has(iso)) { status = 'blocked'; note = blocked.get(iso); }
    else if (booked.has(iso)) {
      const b = booked.get(iso);
      status = 'booked'; note = `Booked — ${b.name}${b.venue ? ' @ ' + b.venue : ''}`;
    }
    calendar.push({
      date: iso,
      weekday: new Date(iso + 'T00:00:00Z').getUTCDay(),
      past: iso < today,
      status,
      note
    });
  }
  return { month: ym, today, leadDays: getLeadDays(), days: calendar };
}

/** Validate that a date can accept a new booking. Returns {ok, reason}. */
function checkDate(dateISO, { today = todayISO(), lead = getLeadDays() } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return { ok: false, reason: 'Invalid date format (YYYY-MM-DD)' };
  if (dateISO < today) return { ok: false, reason: 'Date is in the past' };
  const cutoff = new Date(today + 'T00:00:00Z');
  cutoff.setUTCDate(cutoff.getUTCDate() + lead);
  const cutoffISO = cutoff.toISOString().slice(0, 10);
  if (dateISO < cutoffISO) {
    return { ok: false, reason: `Too soon — bookings need at least ${lead} days notice` };
  }
  const db = getDb();
  const block = db.prepare('SELECT reason FROM blocked_dates WHERE date = ?').get(dateISO);
  if (block) return { ok: false, reason: `Unavailable: ${block.reason}` };
  const booking = db.prepare(`SELECT id, name FROM bookings WHERE event_date = ? AND status IN ('confirmed','completed')`).get(dateISO);
  if (booking) return { ok: false, reason: `Already booked (${booking.name})` };
  return { ok: true, reason: 'Available' };
}

/** Next N dates that are actually bookable (for the homepage widget). */
function nextAvailable(limit = 5, { today = todayISO() } = {}) {
  const db = getDb();
  const start = new Date(today + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() + getLeadDays());
  const fromISO = start.toISOString().slice(0, 10);
  const rows = db.prepare(`
    WITH RECURSIVE dates(d) AS (
      SELECT ?
      UNION ALL
      SELECT date(d, '+1 day') FROM dates WHERE d < date(?, '+90 day')
    )
    SELECT d AS date FROM dates d
    WHERE d NOT IN (SELECT date FROM blocked_dates)
      AND d NOT IN (SELECT event_date FROM bookings WHERE status IN ('confirmed','completed'))
    LIMIT ?`).all(fromISO, fromISO, limit);
  return { today, leadDays: getLeadDays(), dates: rows.map(r => r.date) };
}

module.exports = { monthCalendar, checkDate, nextAvailable, todayISO };
