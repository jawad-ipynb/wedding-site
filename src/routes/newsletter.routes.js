'use strict';
/**
 * Newsletter.
 *   POST /api/newsletter/subscribe      public, rate-limited, idempotent
 *   POST /api/newsletter/unsubscribe    public (by email)
 *   GET  /api/newsletter                admin — subscriber list
 *   DELETE /api/newsletter/:id          admin
 */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { rateLimit } = require('../middleware/rateLimit');

const router = Router();

const emailSchema = z.object({ email: z.string().trim().email('A valid email is required').max(160) });

router.post('/newsletter/subscribe', rateLimit({ name: 'news', max: 10 }), validate(emailSchema), (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM newsletter WHERE email = ?').get(req.body.email);
  if (existing) {
    if (existing.unsubscribed) {
      db.prepare('UPDATE newsletter SET unsubscribed = 0 WHERE id = ?').run(existing.id);
      return res.json({ message: 'Welcome back — you are subscribed again.' });
    }
    return res.json({ message: 'You are already on the list — thank you!' });
  }
  db.prepare('INSERT INTO newsletter (email) VALUES (?)').run(req.body.email);
  res.status(201).json({ message: 'Subscribed — expect real wedding stories, no spam.' });
});

router.post('/newsletter/unsubscribe', validate(emailSchema), (req, res) => {
  const info = getDb().prepare('UPDATE newsletter SET unsubscribed = 1 WHERE email = ?').run(req.body.email);
  if (info.changes === 0) return res.status(404).json({ error: 'Email not found' });
  res.json({ message: 'You have been unsubscribed.' });
});

router.get('/newsletter', requireAdmin, (req, res) => {
  const rows = getDb().prepare('SELECT id, email, unsubscribed, created_at FROM newsletter ORDER BY id DESC LIMIT 500').all();
  res.json({ subscribers: rows, total: rows.length });
});

router.delete('/newsletter/:id', requireAdmin, (req, res) => {
  const info = getDb().prepare('DELETE FROM newsletter WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Subscriber not found' });
  res.status(204).end();
});

module.exports = router;
