'use strict';
/** GET /api/health — liveness + database probe + version info. */
const { Router } = require('express');
const { getDb } = require('../db/database');
const pkg = require('../../package.json');

const router = Router();

const startedAt = Date.now();

router.get('/health', (req, res) => {
  let dbOk = false;
  let dbError = null;
  try {
    getDb().prepare('SELECT 1 AS ok').get();
    dbOk = true;
  } catch (e) { dbError = e.message; }

  const uptimeSec = Math.floor((Date.now() - startedAt) / 1000);
  res.json({
    status: dbOk ? 'ok' : 'degraded',
    service: pkg.name,
    version: pkg.version,
    env: process.env.NODE_ENV || 'development',
    db: { ok: dbOk, error: dbError },
    uptime: uptimeSec,
    time: new Date().toISOString()
  });
});

module.exports = router;
