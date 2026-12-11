'use strict';
const { test, assert, makeApp } = require('./helpers');
const request = require('supertest');
const { futureDate } = require('./helpers');

async function login(app, username = 'jawad', password = 'Shalimar2027') {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  return res.body.token;
}

test('admin login with correct credentials returns JWT', async () => {
  const { app } = makeApp();
  const res = await request(app).post('/api/auth/login').send({ username: 'jawad', password: 'Shalimar2027' });
  assert.equal(res.status, 200);
  assert.ok(res.body.token.split('.').length === 3);
  assert.equal(res.body.user.role, 'admin');
});

test('login rejects wrong password with 401 and uniform message', async () => {
  const { app } = makeApp();
  const res = await request(app).post('/api/auth/login').send({ username: 'jawad', password: 'wrong' });
  assert.equal(res.status, 401);
  assert.equal(res.body.error, 'Invalid username or password');
});

test('login rejects unknown username identically (no enumeration)', async () => {
  const { app } = makeApp();
  const res = await request(app).post('/api/auth/login').send({ username: 'ghost', password: 'x' });
  assert.equal(res.status, 401);
  assert.equal(res.body.error, 'Invalid username or password');
});

test('login validates payload shape', async () => {
  const { app } = makeApp();
  const res = await request(app).post('/api/auth/login').send({ username: '' });
  assert.equal(res.status, 400);
  assert.ok(res.body.issues.length >= 1);
});

test('protected routes reject requests without a token', async () => {
  const { app } = makeApp();
  for (const route of ['/api/enquiries', '/api/bookings', '/api/admin/stats', '/api/newsletter']) {
    const res = await request(app).get(route);
    assert.equal(res.status, 401, `${route} should require auth`);
  }
});

test('protected routes accept valid token', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const res = await request(app).get('/api/enquiries').set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.enquiries));
});

test('tampered token is rejected', async () => {
  const { app } = makeApp();
  const res = await request(app).get('/api/enquiries').set('Authorization', 'Bearer not.a.realtoken');
  assert.equal(res.status, 401);
});

test('/api/auth/me returns the current session user', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.user.username, 'jawad');
});

test('enquiries POST requires validation: bad email + short name', async () => {
  const { app } = makeApp();
  const res = await request(app).post('/api/enquiries').send({
    name: 'A', email: 'not-an-email', message: 'too short'
  });
  assert.equal(res.status, 400);
  const fields = res.body.issues.map(i => i.field);
  assert.ok(fields.includes('name'));
  assert.ok(fields.includes('email'));
  assert.ok(fields.includes('message'));
});

test('enquiry lifecycle: create → admin list → filter → update status → delete', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const date = futureDate(90);

  const create = await request(app).post('/api/enquiries').send({
    name: 'Amina & Bilal', email: 'amina@example.com', event_date: date,
    venue: 'Lahore', message: 'We would love the Signature package for our Baraat.'
  });
  assert.equal(create.status, 201);
  const id = create.body.enquiry.id;

  const list = await request(app).get('/api/enquiries?status=new').set('Authorization', `Bearer ${token}`);
  assert.equal(list.status, 200);
  assert.ok(list.body.enquiries.some(e => e.id === id));

  const single = await request(app).get(`/api/enquiries/${id}`).set('Authorization', `Bearer ${token}`);
  assert.equal(single.status, 200);
  assert.equal(single.body.enquiry.email, 'amina@example.com');

  const updated = await request(app).patch(`/api/enquiries/${id}`).set('Authorization', `Bearer ${token}`).send({ status: 'replied' });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.enquiry.status, 'replied');

  const badStatus = await request(app).patch(`/api/enquiries/${id}`).set('Authorization', `Bearer ${token}`).send({ status: 'banana' });
  assert.equal(badStatus.status, 400);

  const gone = await request(app).delete(`/api/enquiries/${id}`).set('Authorization', `Bearer ${token}`);
  assert.equal(gone.status, 204);
  const after = await request(app).get(`/api/enquiries/${id}`).set('Authorization', `Bearer ${token}`);
  assert.equal(after.status, 404);
});

test('enquiry rate limiter kicks in after 12 submissions', async () => {
  const { app } = makeApp();
  let saw429 = false;
  for (let i = 0; i < 14; i++) {
    const res = await request(app).post('/api/enquiries').send({
      name: `Couple ${i}`, email: `c${i}@example.com`, message: 'Testing rate limits on enquiry form.'
    });
    if (res.status === 429) { saw429 = true; break; }
  }
  assert.ok(saw429, 'should eventually receive 429');
});

test('search filter finds enquiry by email fragment', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const res = await request(app).get('/api/enquiries?q=fatima').set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.enquiries.every(e => (e.name + e.email + e.venue).toLowerCase().includes('fatima')));
});
