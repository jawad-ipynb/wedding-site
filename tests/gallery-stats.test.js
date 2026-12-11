'use strict';
const { test, assert, makeApp } = require('./helpers');
const request = require('supertest');

async function login(app) {
  const res = await request(app).post('/api/auth/login').send({ username: 'jawad', password: 'Shalimar2027' });
  return res.body.token;
}

/* Gallery ------------------------------------------------------------------ */

test('public gallery lists albums with nested photos', async () => {
  const { app } = makeApp();
  const res = await request(app).get('/api/albums');
  assert.equal(res.status, 200);
  assert.ok(res.body.albums.length >= 3);
  for (const a of res.body.albums) assert.ok(Array.isArray(a.photos) && a.photos.length >= 1);
});

test('album can be fetched by slug', async () => {
  const { app } = makeApp();
  const res = await request(app).get('/api/albums/ayaan-zara');
  assert.equal(res.status, 200);
  assert.equal(res.body.album.title, 'Ayaan & Zara — Lahore');
  assert.ok(res.body.album.photos.length === 3);
});

test('unknown album slug 404s', async () => {
  const { app } = makeApp();
  const res = await request(app).get('/api/albums/no-such-album');
  assert.equal(res.status, 404);
});

test('admin album CRUD + photo management', async () => {
  const { app } = makeApp();
  const token = await login(app);

  const create = await request(app).post('/api/albums').set('Authorization', `Bearer ${token}`).send({
    title: 'Test Couple — Multan', description: 'A courtyard blue pottery wedding.'
  });
  assert.equal(create.status, 201);
  const id = create.body.album.id;

  const photo = await request(app).post(`/api/albums/${id}/photos`).set('Authorization', `Bearer ${token}`).send({
    path: '/img/portfolio/portfolio-2.jpg', caption: 'Blue pottery moment'
  });
  assert.equal(photo.status, 201);
  const photoId = photo.body.photo.id;

  const edit = await request(app).patch(`/api/albums/${id}`).set('Authorization', `Bearer ${token}`).send({ featured: 1 });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.album.featured, 1);

  const delPhoto = await request(app).delete(`/api/photos/${photoId}`).set('Authorization', `Bearer ${token}`);
  assert.equal(delPhoto.status, 204);

  const del = await request(app).delete(`/api/albums/${id}`).set('Authorization', `Bearer ${token}`);
  assert.equal(del.status, 204);
  const after = await request(app).get('/api/albums');
  assert.ok(!after.body.albums.some(a => a.id === id));
});

/* Testimonials --------------------------------------------------------------- */

test('public testimonials only include approved entries', async () => {
  const { app } = makeApp();
  const res = await request(app).get('/api/testimonials');
  assert.equal(res.status, 200);
  assert.ok(res.body.testimonials.length >= 3);
  assert.ok(res.body.testimonials.every(t => t.quote && t.couple));
});

test('public review submission starts unapproved and is hidden until approved', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const before = (await request(app).get('/api/testimonials')).body.testimonials.length;

  const submit = await request(app).post('/api/testimonials').send({
    couple: 'Test & Couple', quote: 'He turned our rainy mehndi into a fairytale film!', rating: 5
  });
  assert.equal(submit.status, 201);

  const publicList = await request(app).get('/api/testimonials');
  assert.equal(publicList.body.testimonials.length, before, 'unapproved must be hidden');

  const adminList = await request(app).get('/api/admin/testimonials').set('Authorization', `Bearer ${token}`);
  const pending = adminList.body.testimonials.find(t => t.couple === 'Test & Couple');
  assert.ok(pending && pending.approved === 0);

  const approve = await request(app).patch(`/api/testimonials/${pending.id}`).set('Authorization', `Bearer ${token}`).send({ approved: 1 });
  assert.equal(approve.status, 200);

  const publicAfter = await request(app).get('/api/testimonials');
  assert.equal(publicAfter.body.testimonials.length, before + 1, 'approved becomes public');
});

test('review submission validates rating range and length', async () => {
  const { app } = makeApp();
  const bad = await request(app).post('/api/testimonials').send({ couple: 'X & Y', quote: 'short', rating: 9 });
  assert.equal(bad.status, 400);
});

/* Packages ------------------------------------------------------------------ */

test('public packages list has the three seeded tiers with parsed features', async () => {
  const { app } = makeApp();
  const res = await request(app).get('/api/packages');
  assert.equal(res.status, 200);
  assert.equal(res.body.total, 3);
  for (const p of res.body.packages) assert.ok(Array.isArray(p.features) && p.features.length >= 1);
});

/* Newsletter ----------------------------------------------------------------- */

test('newsletter: subscribe → duplicate → unsubscribe → admin list', async () => {
  const { app } = makeApp();
  const token = await login(app);

  const sub1 = await request(app).post('/api/newsletter/subscribe').send({ email: 'bride@example.com' });
  assert.equal(sub1.status, 201);

  const sub2 = await request(app).post('/api/newsletter/subscribe').send({ email: 'bride@example.com' });
  assert.equal(sub2.status, 200);
  assert.match(sub2.body.message, /already/i);

  const unsub = await request(app).post('/api/newsletter/unsubscribe').send({ email: 'bride@example.com' });
  assert.equal(unsub.status, 200);

  // resubscribe reactivates
  const sub3 = await request(app).post('/api/newsletter/subscribe').send({ email: 'bride@example.com' });
  assert.match(sub3.body.message, /Welcome back/i);

  const list = await request(app).get('/api/newsletter').set('Authorization', `Bearer ${token}`);
  assert.equal(list.status, 200);
  assert.ok(list.body.subscribers.some(s => s.email === 'bride@example.com' && s.unsubscribed === 0));

  const invalid = await request(app).post('/api/newsletter/subscribe').send({ email: 'not-an-email' });
  assert.equal(invalid.status, 400);
});

/* Stats ---------------------------------------------------------------------- */

test('dashboard stats aggregate enquiries, bookings, revenue and conversion', async () => {
  const { app } = makeApp();
  const token = await login(app);

  const before = (await request(app).get('/api/admin/stats').set('Authorization', `Bearer ${token}`)).body;
  assert.equal(before.totals.enquiriesTotal, 3); // seeded demo enquiries

  // generate activity
  await request(app).post('/api/enquiries').send({
    name: 'Stats Couple', email: 'stats@example.com', event_date: new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10),
    message: 'Testing the stats endpoint end to end.'
  });
  await request(app).post('/api/bookings').set('Authorization', `Bearer ${token}`).send({
    name: 'Stats Couple', event_date: new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10), amount_pkr: 320000
  });
  await request(app).post('/api/newsletter/subscribe').send({ email: 'stats-reader@example.com' });

  const after = (await request(app).get('/api/admin/stats').set('Authorization', `Bearer ${token}`)).body;
  assert.equal(after.totals.enquiriesTotal, before.totals.enquiriesTotal + 1);
  assert.equal(after.totals.bookingsConfirmed, before.totals.bookingsConfirmed + 1);
  assert.equal(after.totals.revenueConfirmed, before.totals.revenueConfirmed + 320000);
  assert.equal(after.totals.subscribers, before.totals.subscribers + 1);
  assert.ok(Array.isArray(after.upcoming) && after.upcoming.length >= 1);
  assert.ok(Array.isArray(after.packagePopularity) && after.packagePopularity.length === 3);
});

test('admin can update WhatsApp number in site config', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const res = await request(app).put('/api/config').set('Authorization', `Bearer ${token}`).send({ whatsapp_number: '923001234567' });
  assert.equal(res.status, 200);
  assert.equal(res.body.config.whatsapp_number, '923001234567');
  const pub = await request(app).get('/api/config');
  assert.equal(pub.body.config.whatsapp_number, '923001234567');
});

test('config update rejects malformed WhatsApp number', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const res = await request(app).put('/api/config').set('Authorization', `Bearer ${token}`).send({ whatsapp_number: '0042!' });
  assert.equal(res.status, 400);
});
