'use strict';
/** JWT authentication middleware. */
const jwt = require('jsonwebtoken');
const config = require('../config');

function issueToken(user) {
  return jwt.sign(
    { sub: String(user.id), username: user.username, role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

/** Verifies the Bearer token; attaches req.user or replies 401. */
function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing Bearer token' });
  }
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.user = { id: Number(payload.sub), username: payload.username, role: payload.role };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/** Route guard — requires any authenticated user (guest, staff or admin). */
function requireAuth(req, res, next) {
  authenticate(req, res, next);
}

/** Route guard — requires an authenticated admin/staff user. */
function requireAdmin(req, res, next) {
  authenticate(req, res, () => {
    if (!['admin', 'staff'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Admin role required' });
    }
    next();
  });
}

module.exports = { issueToken, authenticate, requireAuth, requireAdmin };
