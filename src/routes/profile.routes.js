'use strict';
/**
 * User profile & self-service area.
 *   GET  /api/profile            auth — own profile
 *   PUT  /api/profile            auth — update profile fields
 *   PUT  /api/profile/password   auth — change password (checks current)
 *   GET  /api/profile/overview   auth — enquiries + reviews linked to this account
 */
const { Router } = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const config = require('../config');

const router = Router();

const profileSchema = z.object({
  full_name: z.string().trim().min(2, 'Keep the name 2+ characters').max(120).optional(),
  email: z.string().trim().email('That email does not look valid').max(160).optional(),
  phone: z.string().trim().max(30).optional(),
  partner_name: z.string().trim().max(120).optional(),
  wedding_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').nullable().optional(),
  bio: z.string().trim().max(400, 'Keep the bio under 400 characters').optional(),
  avatar: z.string().trim().max(300).optional()   // emoji, initials or an image URL
});

const passwordSchema = z.object({
  current: z.string().min(1, 'Current password required').max(200),
  next: z.string().min(8, 'New password needs 8+ characters').max(200)
    .regex(/[0-9]/, 'Include at least one number')
    .refine(v => !/\s/.test(v), 'No spaces in passwords')
});

/* Own profile ---------------------------------------------------------------- */
router.get('/profile', requireAuth, (req, res) => {
  const user = getDb().prepare(`
    SELECT id, username, email, role, full_name, phone, partner_name, wedding_date, bio, avatar, created_at
    FROM users WHERE id = ?`).get(req.user.id);
  if (!user) return res.status(404).json({ error: 'Account not found' });
  res.json({ user });
});

/* Update profile --------------------------------------------------------------- */
router.put('/profile', requireAuth, validate(profileSchema), (req, res) => {
  const db = getDb();
  const me = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!me) return res.status(404).json({ error: 'Account not found' });

  const b = req.body;
  if (b.email !== undefined && b.email.toLowerCase() !== (me.email || '').toLowerCase()) {
    const taken = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(b.email, me.id);
    if (taken) return res.status(409).json({ error: 'That email is already used by another account', field: 'email' });
  }

  const fields = ['full_name', 'email', 'phone', 'partner_name', 'wedding_date', 'bio', 'avatar']
    .filter(k => b[k] !== undefined);
  if (fields.length) {
    db.prepare(`UPDATE users SET ${fields.map(f => f + ' = ?').join(', ')} WHERE id = ?`)
      .run(...fields.map(f => b[f]), me.id);
  }
  const user = db.prepare(`
    SELECT id, username, email, role, full_name, phone, partner_name, wedding_date, bio, avatar, created_at
    FROM users WHERE id = ?`).get(me.id);
  res.json({ user, message: 'Profile saved.' });
});

/* Change password ---------------------------------------------------------------- */
router.put('/profile/password', requireAuth, validate(passwordSchema), (req, res) => {
  const db = getDb();
  const me = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!me) return res.status(404).json({ error: 'Account not found' });

  if (!bcrypt.compareSync(req.body.current, me.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect', field: 'current' });
  }
  const hash = bcrypt.hashSync(req.body.next, config.bcryptRounds);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, me.id);
  res.json({ message: 'Password updated — use it next time you log in.' });
});

/* Overview: enquiries + reviews tied to this account ------------------------------ */
router.get('/profile/overview', requireAuth, (req, res) => {
  const db = getDb();
  const me = db.prepare('SELECT email FROM users WHERE id = ?').get(req.user.id);
  if (!me) return res.status(404).json({ error: 'Account not found' });

  const enquiries = db.prepare(`
    SELECT e.id, e.name, e.email, e.event_date, e.venue, e.package_id, e.message, e.source, e.status,
           e.created_at, p.name AS package_name
    FROM enquiries e LEFT JOIN packages p ON p.id = e.package_id
    WHERE e.email = ? COLLATE NOCASE ORDER BY e.id DESC LIMIT 20`).all(me.email);

  const reviews = db.prepare(`
    SELECT t.id, t.couple, t.quote, t.rating, t.approved, t.created_at
    FROM testimonials t WHERE t.user_id = ? ORDER BY t.id DESC LIMIT 20`).all(req.user.id);

  res.json({
    enquiries,
    reviews,
    counts: { enquiries: enquiries.length, reviews: reviews.length }
  });
});

module.exports = router;
