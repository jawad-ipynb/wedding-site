'use strict';
const { test, assert, makeApp } = require('./helpers');
const request = require('supertest');

async function login(app) {
  const res = await request(app).post('/api/auth/login').send({ username: 'jawad', password: 'Shalimar2027' });
  return res.body.token;
}

test('blocked dates admin CRUD: list → block → visible in calendar → unblock', async () => {
  const { app } = makeApp();
  const token = await login(app);

  const list = await request(app).get('/api/blocked-dates').set('Authorization', `Bearer ${token}`);
  assert.equal(list.status, 200);
  const before = list.body.total;

  const date = new Date(Date.now() + 220 * 86400000).toISOString().slice(0, 10);
  const block = await request(app).post('/api/blocked-dates').set('Authorization', `Bearer ${token}`).send({ date, reason: 'Eid holidays' });
  assert.equal(block.status, 201);

  const dup = await request(app).post('/api/blocked-dates').set('Authorization', `Bearer ${token}`).send({ date });
  assert.equal(dup.status, 409);

  const ym = date.slice(0, 7);
  const cal = await request(app).get(`/api/availability/${ym}`);
  const day = cal.body.days.find(d => d.date === date);
  assert.equal(day.status, 'blocked');
  assert.equal(day.note, 'Eid holidays');

  const unblock = await request(app).delete(`/api/blocked-dates/${date}`).set('Authorization', `Bearer ${token}`);
  assert.equal(unblock.status, 204);
  const calAfter = await request(app).get(`/api/availability/${ym}`);
  const dayAfter = calAfter.body.days.find(d => d.date === date);
  assert.equal(dayAfter.status, 'available');
});

test('a date with an active booking cannot be blocked', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const date = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);

  await request(app).post('/api/bookings').set('Authorization', `Bearer ${token}`).send({ name: 'Occupied Couple', event_date: date });
  const block = await request(app).post('/api/blocked-dates').set('Authorization', `Bearer ${token}`).send({ date });
  assert.equal(block.status, 409);
});

test('blocked-dates endpoints require admin auth', async () => {
  const { app } = makeApp();
  const get = await request(app).get('/api/blocked-dates');
  assert.equal(get.status, 401);
  const post = await request(app).post('/api/blocked-dates').send({ date: '2027-05-05' });
  assert.equal(post.status, 401);
});

test('page tracking records anonymous views', async () => {
  const { app } = makeApp();
  const track = await request(app).post('/api/track').send({ path: '/' });
  assert.equal(track.status, 204);
  const bad = await request(app).post('/api/track').send({ path: 'nope' });
  assert.equal(bad.status, 400);
});

test('admin page is served at /admin', async () => {
  const { app } = makeApp();
  const res = await request(app).get('/admin');
  assert.equal(res.status, 200);
  assert.match(res.text, /Studio Admin/);
});
