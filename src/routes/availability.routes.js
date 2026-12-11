'use strict';
/**
 * Availability engine endpoints.
 *   GET    /api/availability/next           → next bookable dates
 *   GET    /api/availability/:YYYY-MM       → full month calendar
 *   POST   /api/availability/check          → check one specific date
 *   GET    /api/blocked-dates               → admin: list blocked dates
 *   POST   /api/blocked-dates               → admin: block a date
 *   DELETE /api/blocked-dates/:date         → admin: unblock
 */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const availability = require('../services/availability');
const { validate } = require('../middleware/validate');
const { rateLimit } = require('../middleware/rateLimit');
const { requireAdmin } = require('../middleware/auth');

const router = Router();

router.get('/availability/next', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 5, 20);
  res.json(availability.nextAvailable(limit));
});

router.get('/availability/:month', (req, res, next) => {
  const { month } = req.params;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ error: 'month must be YYYY-MM' });
  }
  try {
    res.json(availability.monthCalendar(month));
  } catch (err) {
    next(err);
  }
});

const checkSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required') });
router.post('/availability/check', rateLimit({ name: 'check', max: 60 }), validate(checkSchema), (req, res) => {
  res.json({ date: req.body.date, ...availability.checkDate(req.body.date) });
});

/* Admin: blocked dates management ------------------------------------- */
router.get('/blocked-dates', requireAdmin, (req, res) => {
  const rows = getDb().prepare('SELECT date, reason, created_at FROM blocked_dates ORDER BY date').all();
  res.json({ blocked: rows, total: rows.length });
});

const blockSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required'),
  reason: z.string().trim().max(120).optional().default('Unavailable')
});
router.post('/blocked-dates', requireAdmin, validate(blockSchema), (req, res) => {
  const db = getDb();
  const conflict = db.prepare(`SELECT id FROM bookings WHERE event_date = ? AND status IN ('confirmed','completed')`).get(req.body.date);
  if (conflict) {
    const err = new Error('That date already has a booking — cancel it before blocking.'); err.status = 409; throw err;
  }
  const exists = db.prepare('SELECT 1 FROM blocked_dates WHERE date = ?').get(req.body.date);
  if (exists) return res.status(409).json({ error: 'Date is already blocked' });
  db.prepare('INSERT INTO blocked_dates (date, reason) VALUES (?,?)').run(req.body.date, req.body.reason);
  res.status(201).json({ message: `${req.body.date} blocked.` });
});

router.delete('/blocked-dates/:date', requireAdmin, (req, res) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.params.date)) return res.status(400).json({ error: 'YYYY-MM-DD required' });
  const info = getDb().prepare('DELETE FROM blocked_dates WHERE date = ?').run(req.params.date);
  if (info.changes === 0) return res.status(404).json({ error: 'Date was not blocked' });
  res.status(204).end();
});

module.exports = router;
