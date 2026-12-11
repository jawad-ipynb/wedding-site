'use strict';
/**
 * Auth endpoints: public signup, login (username OR email) + session info.
 *   POST /api/auth/register  public  — create a guest account
 *   POST /api/auth/login     public  — log in (admin, staff or guest)
 *   GET  /api/auth/me        auth    — current session profile
 *   POST /api/auth/logout    public  — stateless; client discards token
 */
const { Router } = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { issueToken, requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { rateLimit } = require('../middleware/rateLimit');
const config = require('../config');

const router = Router();

/* Columns safe to hand to the client (never the password hash). */
const PUBLIC_COLUMNS = 'id, username, email, role, full_name, phone, partner_name, wedding_date, bio, avatar, created_at';

const registerSchema = z.object({
  username: z.string({ required_error: 'Pick a username' })
    .trim().min(3, 'At least 3 characters').max(30, 'Keep it under 30 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Letters, numbers, dot, dash and underscore only'),
  email: z.string({ required_error: 'Email is required' })
    .trim().email('That email does not look valid').max(160),
  password: z.string({ required_error: 'Choose a password' })
    .min(8, 'Use at least 8 characters').max(200)
    .regex(/[0-9]/, 'Include at least one number'),
  full_name: z.string().trim().min(2, 'Your name, 2+ characters').max(120).optional()
});

const loginSchema = z.object({
  username: z.string({ required_error: 'Username or email required' }).min(1, 'Username or email required').max(160,
    'Keep it under 160 characters'),
  password: z.string({ required_error: 'Password required' }).min(1, 'Password required').max(200)
});

/* Public: signup ---------------------------------------------------------- */
router.post('/auth/register', rateLimit({ name: 'register', max: 8 }), validate(registerSchema), (req, res) => {
  const { username, email, password, full_name } = req.body;
  const db = getDb();

  const takenUsername = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (takenUsername) {
    return res.status(409).json({ error: 'That username is already taken', field: 'username' });
  }
  const takenEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (takenEmail) {
    return res.status(409).json({ error: 'That email is already registered', field: 'email' });
  }

  const hash = bcrypt.hashSync(password, config.bcryptRounds);
  const info = db.prepare(
    'INSERT INTO users (username, email, password_hash, role, full_name) VALUES (?,?,?,?,?)'
  ).run(username, email, hash, 'guest', full_name || username);

  const user = db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`).get(info.lastInsertRowid);
  res.status(201).json({
    token: issueToken(user),
    expiresIn: config.jwtExpiresIn,
    user,
    message: 'Welcome! Your account is ready — your studio profile lives at /profile.'
  });
});

/* Public: login (accepts username OR email) -------------------------------- */
router.post('/auth/login', rateLimit({ name: 'auth', max: config.rateLimit.maxAuth }), validate(loginSchema), (req, res) => {
  const identifier = String(req.body.username).trim();
  const password = req.body.password;
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(identifier, identifier);
  const ok = user && bcrypt.compareSync(password, user.password_hash);
  if (!ok) {
    // uniform error to avoid username enumeration
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  res.json({
    token: issueToken(user),
    expiresIn: config.jwtExpiresIn,
    user: {
      id: user.id, username: user.username, email: user.email, role: user.role,
      full_name: user.full_name, avatar: user.avatar
    }
  });
});

/* Authenticated: current session ------------------------------------------- */
router.get('/auth/me', requireAuth, (req, res) => {
  const user = getDb().prepare(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`).get(req.user.id);
  if (!user) return res.status(401).json({ error: 'Account no longer exists' });
  res.json({ user });
});

router.post('/auth/logout', (req, res) => {
  // JWTs are stateless: the client discards the token. We return 204.
  res.status(204).end();
});

module.exports = router;
