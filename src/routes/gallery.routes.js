'use strict';
/**
 * Gallery / portfolio CMS.
 *   GET    /api/albums               public — featured albums with photos
 *   GET    /api/albums/:slug         public — full album
 *   POST   /api/albums              admin — create
 *   PATCH  /api/albums/:id           admin — update
 *   DELETE /api/albums/:id           admin
 *   POST   /api/albums/:id/photos    admin — add photos
 *   DELETE /api/photos/:photoId      admin — remove a photo
 */
const { Router } = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = Router();

function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

const albumSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().default(''),
  cover: z.string().max(300).optional().default(''),
  featured: z.coerce.number().int().min(0).max(1).optional().default(0),
  sort_order: z.coerce.number().int().min(0).max(999).optional().default(0)
});

const photoSchema = z.object({
  path: z.string().trim().min(1).max(300),
  caption: z.string().trim().max(200).optional().default(''),
  sort_order: z.coerce.number().int().min(0).optional().default(0)
});

function withPhotos(album) {
  const db = getDb();
  return { ...album, photos: db.prepare('SELECT id, path, caption, sort_order FROM photos WHERE album_id = ? ORDER BY sort_order, id').all(album.id) };
}

router.get('/albums', (req, res) => {
  const { featured } = req.query;
  const sql = featured === '1'
    ? 'SELECT * FROM albums WHERE featured = 1 ORDER BY sort_order, id'
    : 'SELECT * FROM albums ORDER BY featured DESC, sort_order, id';
  const albums = getDb().prepare(sql).all().map(withPhotos);
  res.json({ albums, total: albums.length });
});

router.get('/albums/:slug', (req, res) => {
  const album = getDb().prepare('SELECT * FROM albums WHERE slug = ? OR id = ?').get(req.params.slug, Number(req.params.slug) || 0);
  if (!album) return res.status(404).json({ error: 'Album not found' });
  res.json({ album: withPhotos(album) });
});

router.post('/albums', requireAdmin, validate(albumSchema), (req, res) => {
  const b = req.body;
  const db = getDb();
  let slug = slugify(b.title);
  if (db.prepare('SELECT 1 FROM albums WHERE slug = ?').get(slug)) {
    slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  }
  const cover = b.cover || (db.prepare('SELECT value FROM site_config WHERE key = ?').get('default_cover')?.value) || '';
  const info = db.prepare(`
    INSERT INTO albums (slug,title,cover,description,featured,sort_order)
    VALUES (?,?,?,?,?,?)`).run(slug, b.title, cover, b.description, b.featured, b.sort_order);
  res.status(201).json({ album: withPhotos(db.prepare('SELECT * FROM albums WHERE id = ?').get(info.lastInsertRowid)) });
});

router.patch('/albums/:id', requireAdmin, (req, res, next) => {
  const partial = albumSchema.partial();
  const result = partial.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: 'Validation failed', issues: result.error.issues.map(i => ({ field: i.path.join('.'), message: i.message })) });
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM albums WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Album not found' });
  const fields = Object.keys(result.data).filter(k => result.data[k] !== undefined);
  if (fields.length) {
    db.prepare(`UPDATE albums SET ${fields.map(f => f + ' = ?').join(', ')} WHERE id = ?`)
      .run(...fields.map(f => result.data[f]), req.params.id);
  }
  res.json({ album: withPhotos(db.prepare('SELECT * FROM albums WHERE id = ?').get(req.params.id)) });
});

router.delete('/albums/:id', requireAdmin, (req, res) => {
  const info = getDb().prepare('DELETE FROM albums WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Album not found' });
  res.status(204).end();  // photos cascade
});

router.post('/albums/:id/photos', requireAdmin, validate(photoSchema), (req, res) => {
  const db = getDb();
  const album = db.prepare('SELECT id FROM albums WHERE id = ?').get(req.params.id);
  if (!album) return res.status(404).json({ error: 'Album not found' });
  const info = db.prepare('INSERT INTO photos (album_id, path, caption, sort_order) VALUES (?,?,?,?)')
    .run(album.id, req.body.path, req.body.caption, req.body.sort_order);
  res.status(201).json({ photo: db.prepare('SELECT * FROM photos WHERE id = ?').get(info.lastInsertRowid) });
});

router.delete('/photos/:photoId', requireAdmin, (req, res) => {
  const info = getDb().prepare('DELETE FROM photos WHERE id = ?').run(req.params.photoId);
  if (info.changes === 0) return res.status(404).json({ error: 'Photo not found' });
  res.status(204).end();
});

module.exports = router;
