'use strict';
/* Accounts (signup/login), profiles, review tools and contact-us endpoints. */
const { test, assert, makeApp } = require('./helpers');
const request = require('supertest');

async function register(app, username, extra = {}) {
  return request(app).post('/api/auth/register').send({
    username,
    email: `${username}@example.com`,
    password: 'Nikah2027',
    ...extra
  });
}

async function loginAs(app, username, password = 'Nikah2027') {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  return res.body.token;
}

async function adminLogin(app) {
  const res = await request(app).post('/api/auth/login')
    .send({ username: 'jawad', password: 'Shalimar2027' });
  return res.body.token;
}

/* ============================== signup ============================== */

test('signup creates a guest account and returns a JWT + profile', async () => {
  const { app } = makeApp();
  const res = await register(app, 'ayesha');
  assert.equal(res.status, 201);
  assert.ok(res.body.token.split('.').length === 3);
  assert.equal(res.body.user.role, 'guest');
  assert.equal(res.body.user.email, 'ayesha@example.com');
  assert.equal(res.body.user.full_name, 'ayesha');   // falls back to username
  assert.equal(res.body.user.password_hash, undefined);
});

test('signup rejects a taken username with 409', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  const res = await register(app, 'Ayesha');   // NOCASE unique
  assert.equal(res.status, 409);
  assert.equal(res.body.field, 'username');
});

test('signup rejects a registered email with 409', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  const res = await register(app, 'ayesha2', { email: 'ayesha@example.com' });
  assert.equal(res.status, 409);
  assert.equal(res.body.field, 'email');
});

test('signup validates payload: weak password + bad email', async () => {
  const { app } = makeApp();
  const res = await register(app, 'x', { email: 'nope', password: 'short' });
  assert.equal(res.status, 400);
  const fields = res.body.issues.map(i => i.field);
  assert.ok(fields.includes('password'));
  assert.ok(fields.includes('email'));
  assert.ok(fields.includes('username'));   // too short / bad chars
});

test('signup is rate limited', async () => {
  const { app } = makeApp();
  let last;
  for (let i = 0; i < 9; i++) last = await register(app, `guest${i}`);
  assert.equal(last.status, 429);
});

/* ============================== login ============================== */

test('guest logs in with username', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  const res = await request(app).post('/api/auth/login').send({ username: 'ayesha', password: 'Nikah2027' });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.role, 'guest');
});

test('guest logs in with email instead of username', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  const res = await request(app).post('/api/auth/login')
    .send({ username: 'ayesha@example.com', password: 'Nikah2027' });
  assert.equal(res.status, 200);
  assert.ok(res.body.token);
});

test('wrong password → uniform 401 (no enumeration)', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  const res = await request(app).post('/api/auth/login').send({ username: 'ayesha', password: 'wrong' });
  assert.equal(res.status, 401);
  assert.equal(res.body.error, 'Invalid username or password');
});

/* ============================== session / access control ============ */

test('/auth/me returns the guest profile and requires a token', async () => {
  const { app } = makeApp();
  const no = await request(app).get('/api/auth/me');
  assert.equal(no.status, 401);

  await register(app, 'ayesha');
  const token = await loginAs(app, 'ayesha');
  const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.user.username, 'ayesha');
  assert.ok(res.body.user.created_at);
});

test('guest tokens cannot open admin endpoints', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  const token = await loginAs(app, 'ayesha');
  const res = await request(app).get('/api/enquiries').set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 403);
});

/* ============================== profile ============================= */

test('profile can be read and updated', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha', { full_name: 'Ayesha Khan' });
  const token = await loginAs(app, 'ayesha');

  const put = await request(app).put('/api/profile').set('Authorization', `Bearer ${token}`)
    .send({ full_name: 'Ayesha & Hamza', phone: '+92 300 1234567', partner_name: 'Hamza',
            wedding_date: '2027-03-14', bio: 'Mehndi in Lahore.', avatar: '💍' });
  assert.equal(put.status, 200);
  assert.equal(put.body.user.full_name, 'Ayesha & Hamza');

  const got = await request(app).get('/api/profile').set('Authorization', `Bearer ${token}`);
  assert.equal(got.body.user.phone, '+92 300 1234567');
  assert.equal(got.body.user.wedding_date, '2027-03-14');
});

test('profile update rejects an email owned by another account', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  await register(app, 'sara');
  const token = await loginAs(app, 'ayesha');
  const res = await request(app).put('/api/profile').set('Authorization', `Bearer ${token}`)
    .send({ email: 'sara@example.com' });
  assert.equal(res.status, 409);
});

test('profile update rejects a malformed email', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  const token = await loginAs(app, 'ayesha');
  const res = await request(app).put('/api/profile').set('Authorization', `Bearer ${token}`)
    .send({ email: 'not-an-email' });
  assert.equal(res.status, 400);
  assert.ok(res.body.issues.some(i => i.field === 'email'));
});

test('password change: wrong current password is refused', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  const token = await loginAs(app, 'ayesha');
  const res = await request(app).put('/api/profile/password').set('Authorization', `Bearer ${token}`)
    .send({ current: 'wrong-pass', next: 'Walima2027' });
  assert.equal(res.status, 400);
  assert.equal(res.body.field, 'current');
});

test('password change works: old password stops, new one logs in', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha');
  const token = await loginAs(app, 'ayesha');

  const res = await request(app).put('/api/profile/password').set('Authorization', `Bearer ${token}`)
    .send({ current: 'Nikah2027', next: 'Walima2027' });
  assert.equal(res.status, 200);

  const oldTry = await request(app).post('/api/auth/login').send({ username: 'ayesha', password: 'Nikah2027' });
  assert.equal(oldTry.status, 401);
  const newTry = await request(app).post('/api/auth/login').send({ username: 'ayesha', password: 'Walima2027' });
  assert.equal(newTry.status, 200);
});

/* ============================== review tools ======================= */

test('a logged-in couple can submit a review; it is held for moderation', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha', { full_name: 'Ayesha & Hamza' });
  const token = await loginAs(app, 'ayesha');

  const res = await request(app).post('/api/reviews').set('Authorization', `Bearer ${token}`)
    .send({ quote: 'Jawad caught every moment without ever being in the way.', rating: 5 });
  assert.equal(res.status, 201);
  assert.equal(res.body.review.approved, 0);
  assert.equal(res.body.review.couple, 'Ayesha & Hamza');   // pulled from profile

  // not public yet, but visible to its author
  const pub = await request(app).get('/api/reviews');
  assert.ok(pub.body.reviews.every(r => r.id !== res.body.review.id));
  const mine = await request(app).get('/api/reviews/mine').set('Authorization', `Bearer ${token}`);
  assert.equal(mine.body.total, 1);
  assert.equal(mine.body.reviews[0].approved, 0);
});

test('review submission requires an account and a valid rating', async () => {
  const { app } = makeApp();
  const no = await request(app).post('/api/reviews').send({ quote: 'Wonderful, honestly.', rating: 5 });
  assert.equal(no.status, 401);

  await register(app, 'ayesha');
  const token = await loginAs(app, 'ayesha');
  const bad = await request(app).post('/api/reviews').set('Authorization', `Bearer ${token}`)
    .send({ quote: 'Loved it so much!', rating: 9 });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.issues.some(i => i.field === 'rating'));
});

test('after admin approval the review goes public and stats are exact', async () => {
  const { app } = makeApp();
  // seed ships 4 approved testimonials, all rated 5
  await register(app, 'ayesha', { full_name: 'Ayesha & Hamza' });
  const token = await loginAs(app, 'ayesha');
  const submitted = await request(app).post('/api/reviews').set('Authorization', `Bearer ${token}`)
    .send({ quote: 'The gallery made my mother cry, twice.', rating: 4 });
  const reviewId = submitted.body.review.id;

  const admin = await adminLogin(app);
  const patch = await request(app).patch(`/api/testimonials/${reviewId}`)
    .set('Authorization', `Bearer ${admin}`).send({ approved: 1 });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.testimonial.approved, 1);

  const pub = await request(app).get('/api/reviews');
  assert.ok(pub.body.reviews.some(r => r.id === reviewId));

  // 4 seeded five-star + 1 four-star → average 4.8, total 5
  assert.equal(pub.body.stats.total, 5);
  assert.equal(pub.body.stats.average, 4.8);
  assert.equal(pub.body.stats.distribution[5], 4);
  assert.equal(pub.body.stats.distribution[4], 1);
  assert.equal(pub.body.stats.distribution[1], 0);
});

/* ============================== contact us ========================== */

test('contact form creates an enquiry a guest can see in their overview', async () => {
  const { app } = makeApp();
  await register(app, 'ayesha', { email: 'ayesha@example.com' });
  const token = await loginAs(app, 'ayesha');

  const res = await request(app).post('/api/enquiries').send({
    name: 'Ayesha', email: 'ayesha@example.com', phone: '+92 300 1234567',
    message: 'Do you shoot Walima-only coverage in Karachi?', source: 'contact'
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.enquiry.source, 'contact');

  const overview = await request(app).get('/api/profile/overview').set('Authorization', `Bearer ${token}`);
  assert.equal(overview.status, 200);
  assert.equal(overview.body.counts.enquiries, 1);
  assert.equal(overview.body.enquiries[0].email, 'ayesha@example.com');
  assert.equal(overview.body.reviews.length, 0);
});
