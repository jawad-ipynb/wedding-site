'use strict';
const { test, assert } = require('./helpers');
const request = require('supertest');

test('health endpoint reports ok status with db probe', async () => {
  const { app } = require('./helpers').makeApp();
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.db.ok, true);
  assert.ok(typeof res.body.uptime === 'number');
  assert.ok(res.body.version);
});

test('unknown API routes return JSON 404', async () => {
  const { makeApp } = require('./helpers');
  const app = makeApp().app;
  const res = await request(app).get('/api/definitely-not-a-route');
  assert.equal(res.status, 404);
  assert.ok(res.body.error);
});

test('static site root serves index.html', async () => {
  const { makeApp } = require('./helpers');
  const app = makeApp().app;
  const res = await request(app).get('/');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /html/);
  assert.match(res.text, /Jawad/);
});

test('public config exposes WhatsApp number & socials but nothing hidden', async () => {
  const { makeApp } = require('./helpers');
  const app = makeApp().app;
  const res = await request(app).get('/api/config');
  assert.equal(res.status, 200);
  assert.equal(res.body.config.whatsapp_number, '923442570601');
  assert.equal(res.body.config.whatsapp_display, '+92 344 2570 601');
  assert.ok(res.body.config.instagram.includes('instagram.com'));
  // no admin-only keys leak
  assert.ok(!('jwt_secret' in res.body.config));
});

test('security headers are present (helmet)', async () => {
  const { makeApp } = require('./helpers');
  const app = makeApp().app;
  const res = await request(app).get('/api/health');
  assert.ok(res.headers['x-content-type-options']);
  assert.ok(res.headers['x-frame-options'] || res.headers['content-security-policy']);
});
