'use strict';
/**
 * Bookings management (admin) — the confirmed jobs diary.
 *   GET    /api/bookings           admin list
 *   POST   /api/bookings           create (conflict-checked by the availability engine)
 *   GET    /api/bookings/:id       single
 *   PATCH  /api/bookings/:id       update status/notes/details
 *   DELETE /api/bookings/:id       remove
 *   POST   /api/bookings/from-enquiry/:id   one-click convert
 */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const availability = require('../services/availability');

const router = Router();

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.union([z.literal(''), z.string().trim().email('Invalid email').max(160)]).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'event_date must be YYYY-MM-DD'),
  venue: z.string().trim().max(160).optional().default(''),
  package_id: z.coerce.number().int().positive().optional().nullable(),
  amount_pkr: z.coerce.number().int().min(0).max(100000000).optional().default(0),
  notes: z.string().max(2000).optional().default(''),
  enquiry_id: z.coerce.number().int().positive().optional().nullable()
});

const patchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().email().max(160).optional(),
  phone: z.string().max(30).optional(),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  venue: z.string().max(160).optional(),
  package_id: z.coerce.number().int().positive().optional().nullable(),
  amount_pkr: z.coerce.number().int().min(0).max(100000000).optional(),
  status: z.enum(['confirmed', 'completed', 'cancelled']).optional(),
  notes: z.string().max(2000).optional()
});

function row(id) {
  return getDb().prepare(`
    SELECT b.*, p.name AS package_name FROM bookings b
    LEFT JOIN packages p ON p.id = b.package_id WHERE b.id = ?`).get(id);
}

router.get('/bookings', requireAdmin, (req, res) => {
  const { status, from, to, limit = 100, offset = 0 } = req.query;
  const where = []; const params = [];
  if (status) { where.push('b.status = ?'); params.push(status); }
  if (from) { where.push('b.event_date >= ?'); params.push(from); }
  if (to) { where.push('b.event_date <= ?'); params.push(to); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const db = getDb();
  const rows = db.prepare(`
    SELECT b.*, p.name AS package_name FROM bookings b
    LEFT JOIN packages p ON p.id = b.package_id
    ${whereSql} ORDER BY b.event_date DESC LIMIT ? OFFSET ?`)
    .all(...params, Math.min(Number(limit) || 100, 500), Number(offset) || 0);
  const total = db.prepare(`SELECT COUNT(*) c FROM bookings b ${whereSql}`).get(...params).c;
  res.json({ bookings: rows, total });
});

router.post('/bookings', requireAdmin, validate(createSchema), (req, res) => {
  const b = req.body;

  // Conflict detection through the availability engine
  const check = availability.checkDate(b.event_date);
  if (!check.ok) {
    const err = new Error(check.reason); err.status = 409; throw err;
  }

  const db = getDb();
  const info = db.prepare(`
    INSERT INTO bookings (enquiry_id,name,email,phone,event_date,venue,package_id,amount_pkr,notes)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
    b.enquiry_id || null, b.name, b.email || '', b.phone || '', b.event_date,
    b.venue || '', b.package_id || null, b.amount_pkr || 0, b.notes || ''
  );
  // Link the source enquiry as replied
  if (b.enquiry_id) {
    db.prepare(`UPDATE enquiries SET status='replied', updated_at=datetime('now') WHERE id = ?`).run(b.enquiry_id);
  }
  res.status(201).json({ booking: row(info.lastInsertRowid) });
});

/** Convert an enquiry into a booking, defaulting from its fields. */
router.post('/bookings/from-enquiry/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const e = db.prepare('SELECT * FROM enquiries WHERE id = ?').get(req.params.id);
  if (!e) return res.status(404).json({ error: 'Enquiry not found' });
  if (!e.event_date) {
    return res.status(400).json({ error: 'Enquiry has no event date — add one first' });
  }
  const check = availability.checkDate(e.event_date);
  if (!check.ok) { const err = new Error(check.reason); err.status = 409; throw err; }
  const pkg = db.prepare('SELECT * FROM packages WHERE id = ?').get(e.package_id);
  const info = db.prepare(`
    INSERT INTO bookings (enquiry_id,name,email,phone,event_date,venue,package_id,amount_pkr,notes)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
    e.id, e.name, e.email, e.phone, e.event_date, e.venue, e.package_id,
    pkg ? pkg.price_pkr : 0, `Converted from enquiry #${e.id}`
  );
  db.prepare(`UPDATE enquiries SET status='replied', updated_at=datetime('now') WHERE id=?`).run(e.id);
  res.status(201).json({ booking: row(info.lastInsertRowid) });
});

router.get('/bookings/:id', requireAdmin, (req, res) => {
  const r = row(req.params.id);
  if (!r) return res.status(404).json({ error: 'Booking not found' });
  res.json({ booking: r });
});

router.patch('/bookings/:id', requireAdmin, validate(patchSchema), (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Booking not found' });

  // If moving an active booking to a new date, re-run conflict checks
  if (req.body.event_date && req.body.event_date !== existing.event_date &&
      (req.body.status || existing.status) !== 'cancelled') {
    const check = availability.checkDate(req.body.event_date);
    // a booking can be moved onto its own current date only; ignore self-conflict
    if (!check.ok) { const err = new Error(check.reason); err.status = 409; throw err; }
  }

  const fields = Object.keys(req.body).filter(k => req.body[k] !== undefined);
  if (fields.length) {
    const sets = fields.map(f => `${f} = ?`).join(', ');
    db.prepare(`UPDATE bookings SET ${sets} WHERE id = ?`).run(...fields.map(f => req.body[f]), req.params.id);
  }
  res.json({ booking: row(req.params.id) });
});

router.delete('/bookings/:id', requireAdmin, (req, res) => {
  const info = getDb().prepare('DELETE FROM bookings WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Booking not found' });
  res.status(204).end();
});

module.exports = router;
