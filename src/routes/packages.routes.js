'use strict';
/**
 * Packages (public list + admin CRUD).
 *   GET    /api/packages         public
 *   POST   /api/packages        admin
 *   PATCH  /api/packages/:id    admin
 *   DELETE /api/packages/:id    admin
 */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = Router();

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(60).optional(),
  price_pkr: z.coerce.number().int().min(0).max(100000000),
  duration: z.string().trim().max(80).optional().default(''),
  description: z.string().trim().max(500).optional().default(''),
  features: z.array(z.string().trim().max(120)).max(10).optional().default([]),
  active: z.coerce.number().int().min(0).max(1).optional().default(1),
  sort_order: z.coerce.number().int().min(0).max(999).optional().default(0)
});

function parseFeatures(row) {
  return { ...row, features: JSON.parse(row.features || '[]') };
}

router.get('/packages', (req, res) => {
  const { all } = req.query;
  const sql = all === '1'
    ? 'SELECT * FROM packages ORDER BY sort_order, id'
    : 'SELECT * FROM packages WHERE active = 1 ORDER BY sort_order, id';
  const rows = getDb().prepare(sql).all().map(parseFeatures);
  res.json({ packages: rows, total: rows.length });
});

router.post('/packages', requireAdmin, validate(schema), (req, res) => {
  const b = req.body;
  const slug = b.slug || b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const info = getDb().prepare(`
    INSERT INTO packages (slug,name,price_pkr,duration,description,features,active,sort_order)
    VALUES (?,?,?,?,?,?,?,?)`).run(
    slug, b.name, b.price_pkr, b.duration, b.description,
    JSON.stringify(b.features), b.active, b.sort_order
  );
  res.status(201).json({ package: parseFeatures(getDb().prepare('SELECT * FROM packages WHERE id = ?').get(info.lastInsertRowid)) });
});

router.patch('/packages/:id', requireAdmin, (req, res) => {
  const partial = schema.partial();
  const result = partial.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: 'Validation failed', issues: result.error.issues.map(i => ({ field: i.path.join('.'), message: i.message })) });
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM packages WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Package not found' });
  const data = { ...result.data };
  if (data.features) data.features = JSON.stringify(data.features);
  const fields = Object.keys(data).filter(k => data[k] !== undefined);
  if (fields.length) {
    db.prepare(`UPDATE packages SET ${fields.map(f => f + ' = ?').join(', ')} WHERE id = ?`)
      .run(...fields.map(f => data[f]), req.params.id);
  }
  res.json({ package: parseFeatures(db.prepare('SELECT * FROM packages WHERE id = ?').get(req.params.id)) });
});

router.delete('/packages/:id', requireAdmin, (req, res) => {
  const info = getDb().prepare('DELETE FROM packages WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Package not found' });
  res.status(204).end();
});

module.exports = router;
