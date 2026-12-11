'use strict';
/**
 * Review tools — star-rated reviews with a public rating summary.
 *   GET  /api/reviews       public — approved reviews + aggregate stats
 *   POST /api/reviews       auth   — logged-in couples submit a review (moderated)
 *   GET  /api/reviews/mine   auth   — own reviews incl. pending
 * Admin moderation lives in testimonials.routes.js (PATCH /api/testimonials/:id).
 */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { rateLimit } = require('../middleware/rateLimit');

const router = Router();

const submitSchema = z.object({
  quote: z.string({ required_error: 'Write a few words' })
    .trim().min(10, 'A few kind words (10+)').max(600, 'Keep it under 600 characters'),
  rating: z.coerce.number().int().min(1, 'Pick a star rating').max(5).default(5),
  couple: z.string().trim().min(2).max(120).optional()   // falls back to profile name
});

/* Public: approved reviews + aggregate stats -------------------------------- */
router.get('/reviews', (req, res) => {
  const db = getDb();
  const limit = Math.min(Number(req.query.limit) || 12, 24);
  const reviews = db.prepare(`
    SELECT t.id, t.couple, t.quote, t.avatar, t.rating, t.created_at,
           u.username AS author_username
    FROM testimonials t LEFT JOIN users u ON u.id = t.user_id
    WHERE t.approved = 1 ORDER BY t.id DESC LIMIT ?`).all(limit);

  // Rating summary over ALL approved reviews (not just this page)
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  db.prepare('SELECT rating, COUNT(*) AS c FROM testimonials WHERE approved = 1 GROUP BY rating')
    .all().forEach(r => { dist[r.rating] = r.c; });
  const total = Object.values(dist).reduce((a, b) => a + b, 0);
  const average = total ? +(Object.entries(dist)
    .reduce((sum, [star, count]) => sum + star * count, 0) / total).toFixed(2) : 0;

  res.json({ reviews, stats: { total, average, distribution: dist } });
});

/* Authenticated: submit a review (held for moderation) ---------------------- */
router.post('/reviews', rateLimit({ name: 'reviews', max: 6 }), requireAuth, validate(submitSchema), (req, res) => {
  const db = getDb();
  const me = db.prepare('SELECT id, username, full_name, avatar FROM users WHERE id = ?').get(req.user.id);
  if (!me) return res.status(401).json({ error: 'Account not found' });

  const couple = (req.body.couple && req.body.couple.trim()) || me.full_name || me.username;
  const info = db.prepare(`
    INSERT INTO testimonials (couple, quote, avatar, rating, approved, user_id)
    VALUES (?,?,?,?,0,?)`)
    .run(couple, req.body.quote, me.avatar || '', req.body.rating, me.id);

  const review = db.prepare('SELECT id, couple, quote, rating, approved, created_at FROM testimonials WHERE id = ?')
    .get(info.lastInsertRowid);
  res.status(201).json({
    review,
    message: 'Thank you! Your review is in — it appears publicly once Jawad approves it.'
  });
});

/* Authenticated: my reviews -------------------------------------------------- */
router.get('/reviews/mine', requireAuth, (req, res) => {
  const rows = getDb().prepare(`
    SELECT id, couple, quote, rating, approved, created_at
    FROM testimonials WHERE user_id = ? ORDER BY id DESC`).all(req.user.id);
  res.json({ reviews: rows, total: rows.length });
});

module.exports = router;
