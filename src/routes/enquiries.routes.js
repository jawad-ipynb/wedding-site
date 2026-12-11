'use strict';
/**
 * Enquiries (contact + booking requests).
 *   POST   /api/enquiries            public, rate-limited, validated
 *   GET    /api/enquiries            admin — filterable list
 *   GET    /api/enquiries/:id        admin — single with package info
 *   PATCH  /api/enquiries/:id        admin — status update
 *   DELETE /api/enquiries/:id        admin
 */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { rateLimit } = require('../middleware/rateLimit');

const router = Router();

const enquirySchema = z.object({
  name: z.string().trim().min(2, 'Please give your full name').max(120),
  email: z.string().trim().email('A valid email is required').max(160),
  phone: z.string().trim().max(30).optional().default(''),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  venue: z.string().trim().max(160).optional().default(''),
  package_id: z.coerce.number().int().positive().optional().nullable(),
  message: z.string().trim().min(10, 'Tell us a little more (10+ characters)').max(2000).optional().default(''),
  source: z.enum(['contact', 'booking', 'whatsapp', 'newsletter']).optional().default('contact')
});

const STATUS_VALUES = ['new', 'read', 'replied', 'archived'];
const statusSchema = z.object({
  status: z.enum(STATUS_VALUES).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().email().max(160).optional(),
  phone: z.string().max(30).optional(),
  venue: z.string().max(160).optional(),
  message: z.string().max(2000).optional()
});

/* Public: create an enquiry -------------------------------------------------- */
router.post('/enquiries', rateLimit({ name: 'enquiries', max: 12 }), validate(enquirySchema), (req, res) => {
  const b = req.body;
  const db = getDb();
  const info = db.prepare(`
    INSERT INTO enquiries (name,email,phone,event_date,venue,package_id,message,source)
    VALUES (?,?,?,?,?,?,?,?)`).run(
    b.name, b.email, b.phone || '', b.event_date || null, b.venue || '',
    b.package_id || null, b.message || '', b.source || 'contact'
  );
  const created = db.prepare(`
    SELECT e.*, p.name AS package_name FROM enquiries e
    LEFT JOIN packages p ON p.id = e.package_id WHERE e.id = ?`).get(info.lastInsertRowid);
  res.status(201).json({
    message: 'Thank you — your enquiry has been received. Jawad replies within 2 days.',
    enquiry: created
  });
});

/* Admin: list with filters ---------------------------------------------------- */
router.get('/enquiries', requireAdmin, (req, res) => {
  const { status, q, since, limit = 50, offset = 0 } = req.query;
  const where = []; const params = [];
  if (status && STATUS_VALUES.includes(status)) { where.push('e.status = ?'); params.push(status); }
  if (q) { where.push('(e.name LIKE ? OR e.email LIKE ? OR e.venue LIKE ?)'); const like = `%${q}%`; params.push(like, like, like); }
  if (since) { where.push('e.created_at >= ?'); params.push(since); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const db = getDb();
  const rows = db.prepare(`
    SELECT e.*, p.name AS package_name FROM enquiries e
    LEFT JOIN packages p ON p.id = e.package_id
    ${whereSql} ORDER BY e.id DESC LIMIT ? OFFSET ?`)
    .all(...params, Math.min(Number(limit) || 50, 200), Number(offset) || 0);
  const total = db.prepare(`SELECT COUNT(*) c FROM enquiries e ${whereSql}`).get(...params).c;
  res.json({ enquiries: rows, total, limit: Number(limit), offset: Number(offset) });
});

/* Admin: single ---------------------------------------------------------------- */
router.get('/enquiries/:id', requireAdmin, (req, res) => {
  const row = getDb().prepare(`
    SELECT e.*, p.name AS package_name FROM enquiries e
    LEFT JOIN packages p ON p.id = e.package_id WHERE e.id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Enquiry not found' });
  res.json({ enquiry: row });
});

/* Admin: update status/details --------------------------------------------------- */
router.patch('/enquiries/:id', requireAdmin, validate(statusSchema), (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM enquiries WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Enquiry not found' });
  const fields = ['status', 'name', 'email', 'phone', 'venue', 'message'].filter(k => req.body[k] !== undefined);
  if (fields.length) {
    const sets = fields.map(f => `${f} = ?`).join(', ');
    db.prepare(`UPDATE enquiries SET ${sets}, updated_at = datetime('now') WHERE id = ?`)
      .run(...fields.map(f => req.body[f]), req.params.id);
  }
  res.json({ enquiry: db.prepare('SELECT * FROM enquiries WHERE id = ?').get(req.params.id) });
});

/* Admin: delete ------------------------------------------------------------------ */
router.delete('/enquiries/:id', requireAdmin, (req, res) => {
  const info = getDb().prepare('DELETE FROM enquiries WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Enquiry not found' });
  res.status(204).end();
});

module.exports = router;
