'use strict';
/** Admin dashboard statistics + anonymous page-view tracking. */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { rateLimit } = require('../middleware/rateLimit');
const stats = require('../services/stats');

const router = Router();

router.get('/admin/stats', requireAdmin, (req, res) => {
  res.json(stats.dashboard());
});

const trackSchema = z.object({
  path: z.string().trim().max(200).regex(/^\//, 'path must start with /')
});

router.post('/track', rateLimit({ name: 'track', max: 60 }), validate(trackSchema), (req, res) => {
  getDb().prepare('INSERT INTO page_views (path) VALUES (?)').run(req.body.path);
  res.status(204).end();
});

module.exports = router;
