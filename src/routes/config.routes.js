'use strict';
/** Public site configuration (WhatsApp number, socials) + admin editor. */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = Router();

const PUBLIC_KEYS = new Set([
  'whatsapp_number', 'whatsapp_display', 'instagram', 'facebook',
  'email', 'city', 'booking_lead_days', 'max_bookings_per_year'
]);

function readConfig() {
  const rows = getDb().prepare('SELECT key, value FROM site_config').all();
  return Object.fromEntries(rows.map(r => [r.key, r.value]));
}

router.get('/config', (req, res) => {
  const all = readConfig();
  const pub = {};
  for (const k of PUBLIC_KEYS) pub[k] = all[k] ?? null;
  res.json({ config: pub });
});

const updateSchema = z.object({
  whatsapp_number: z.string().regex(/^\d{10,15}$/, 'wa.me format digits only, e.g. 923442570601').optional(),
  whatsapp_display: z.string().max(40).optional(),
  instagram: z.string().url().optional(),
  facebook: z.string().url().optional(),
  email: z.string().email().optional(),
  city: z.string().max(80).optional(),
  booking_lead_days: z.coerce.number().int().min(0).max(365).optional(),
  max_bookings_per_year: z.coerce.number().int().min(1).max(500).optional()
});

router.put('/config', requireAdmin, validate(updateSchema), (req, res) => {
  const db = getDb();
  const stmt = db.prepare(`INSERT INTO site_config (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  for (const [k, v] of Object.entries(req.body)) stmt.run(k, String(v));
  res.json({ config: readConfig() });
});

module.exports = router;
