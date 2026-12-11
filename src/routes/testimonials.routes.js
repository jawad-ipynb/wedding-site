'use strict';
/**
 * Testimonials.
 *   GET    /api/testimonials       public — approved testimonials
 *   POST   /api/testimonials       public — couples submit a review (unapproved)
 *   PATCH  /api/testimonials/:id   admin — approve / edit
 *   DELETE /api/testimonials/:id  admin
 */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { rateLimit } = require('../middleware/rateLimit');

const router = Router();

const submitSchema = z.object({
  couple: z.string().trim().min(2, 'Please give both names').max(120),
  quote: z.string().trim().min(10, 'A few kind words (10+)').max(600),
  rating: z.coerce.number().int().min(1).max(5).optional().default(5)
});

const adminSchema = z.object({
  couple: z.string().trim().min(2).max(120).optional(),
  quote: z.string().trim().min(10).max(600).optional(),
  avatar: z.string().max(300).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  approved: z.coerce.number().int().min(0).max(1).optional()
});

router.get('/testimonials', (req, res) => {
  const all = getDb().prepare('SELECT id, couple, quote, avatar, rating FROM testimonials WHERE approved = 1 ORDER BY id DESC LIMIT 20').all();
  res.json({ testimonials: all, total: all.length });
});

router.post('/testimonials', rateLimit({ name: 'reviews', max: 6 }), validate(submitSchema), (req, res) => {
  const info = getDb().prepare('INSERT INTO testimonials (couple, quote, rating, approved) VALUES (?,?,?,0)')
    .run(req.body.couple, req.body.quote, req.body.rating);
  res.status(201).json({
    message: 'Thank you! Your words will appear once Jawad approves them.',
    id: info.lastInsertRowid
  });
});

router.get('/admin/testimonials', requireAdmin, (req, res) => {
  const rows = getDb().prepare('SELECT * FROM testimonials ORDER BY approved ASC, id DESC').all();
  res.json({ testimonials: rows, total: rows.length });
});

router.patch('/testimonials/:id', requireAdmin, validate(adminSchema), (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Testimonial not found' });
  const fields = Object.keys(req.body).filter(k => req.body[k] !== undefined);
  if (fields.length) {
    db.prepare(`UPDATE testimonials SET ${fields.map(f => f + ' = ?').join(', ')} WHERE id = ?`)
      .run(...fields.map(f => req.body[f]), req.params.id);
  }
  res.json({ testimonial: db.prepare('SELECT * FROM testimonials WHERE id = ?').get(req.params.id) });
});

router.delete('/testimonials/:id', requireAdmin, (req, res) => {
  const info = getDb().prepare('DELETE FROM testimonials WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Testimonial not found' });
  res.status(204).end();
});

module.exports = router;
