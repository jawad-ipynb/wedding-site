'use strict';
const { test, assert, makeApp, futureDate, futureMonth } = require('./helpers');
const request = require('supertest');

async function login(app) {
  const res = await request(app).post('/api/auth/login').send({ username: 'jawad', password: 'Shalimar2027' });
  return res.body.token;
}

test('month calendar returns every day of the month with correct statuses', async () => {
  const { app } = makeApp();
  const ym = futureMonth(1);
  const res = await request(app).get(`/api/availability/${ym}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.month, ym);
  const daysInMonth = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
  assert.equal(res.body.days.length, daysInMonth);
  for (const d of res.body.days) {
    assert.ok(['available', 'booked', 'blocked'].includes(d.status));
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(d.date));
  }
});

test('bad month format is rejected', async () => {
  const { app } = makeApp();
  const res = await request(app).get('/api/availability/2027-13');
  assert.equal(res.status, 400);
  const res2 = await request(app).get('/api/availability/junk');
  assert.equal(res2.status, 400);
});

test('next available dates respect the 14-day lead time and seed blocks', async () => {
  const { app } = makeApp();
  const res = await request(app).get('/api/availability/next');
  assert.equal(res.status, 200);
  assert.ok(res.body.dates.length > 0);
  assert.ok(res.body.leadDays === 14);
  const twoWeeks = new Date();
  twoWeeks.setDate(twoWeeks.getDate() + 14);
  const min = twoWeeks.toISOString().slice(0, 10);
  for (const d of res.body.dates) assert.ok(d >= min, `${d} must be >= lead-time cutoff ${min}`);
});

test('check endpoint marks a blocked date as unavailable', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const year = new Date().getFullYear() + 1;
  const blocked = `${year}-01-10`; // seeded blocked date
  const res = await request(app).post('/api/availability/check').send({ date: blocked });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, false);
  assert.match(res.body.reason, /abroad|Unavailable/i);
});

test('check endpoint accepts a normal future date', async () => {
  const { app } = makeApp();
  const res = await request(app).post('/api/availability/check').send({ date: futureDate(45) });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('check endpoint rejects past dates and too-soon dates', async () => {
  const { app } = makeApp();
  const past = await request(app).post('/api/availability/check').send({ date: '2020-01-01' });
  assert.equal(past.body.ok, false);
  const soon = new Date();
  soon.setDate(soon.getDate() + 2);
  const tooSoon = await request(app).post('/api/availability/check').send({ date: soon.toISOString().slice(0, 10) });
  assert.equal(tooSoon.body.ok, false);
  assert.match(tooSoon.body.reason, /Too soon/);
});

test('booking conflict engine: create booking, then second booking on same date gets 409', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const date = futureDate(75);

  const first = await request(app).post('/api/bookings').set('Authorization', `Bearer ${token}`).send({
    name: 'Couple One', event_date: date, venue: 'Pearl Continental', amount_pkr: 320000
  });
  assert.equal(first.status, 201);
  assert.equal(first.body.booking.status, 'confirmed');

  const second = await request(app).post('/api/bookings').set('Authorization', `Bearer ${token}`).send({
    name: 'Couple Two', event_date: date
  });
  assert.equal(second.status, 409);
  assert.match(second.body.error, /booked|unavailable/i);

  // and the public calendar now shows that date as booked
  const ym = date.slice(0, 7);
  const cal = await request(app).get(`/api/availability/${ym}`);
  const day = cal.body.days.find(d => d.date === date);
  assert.equal(day.status, 'booked');
  assert.match(day.note, /Couple One/);
});

test('booking cannot be created on a blocked date', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const year = new Date().getFullYear() + 1;
  const res = await request(app).post('/api/bookings').set('Authorization', `Bearer ${token}`).send({
    name: 'Blocked Couple', event_date: `${year}-01-10`
  });
  assert.equal(res.status, 409);
});

test('bookings CRUD + status updates work', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const date = futureDate(120);

  const create = await request(app).post('/api/bookings').set('Authorization', `Bearer ${token}`).send({
    name: 'Sana & Ahmed', event_date: date, venue: 'Islamabad Club', amount_pkr: 540000, notes: 'Drone needed'
  });
  assert.equal(create.status, 201);
  const id = create.body.booking.id;

  const list = await request(app).get('/api/bookings').set('Authorization', `Bearer ${token}`);
  assert.equal(list.status, 200);
  assert.ok(list.body.bookings.some(b => b.id === id));

  const done = await request(app).patch(`/api/bookings/${id}`).set('Authorization', `Bearer ${token}`).send({ status: 'completed' });
  assert.equal(done.status, 200);
  assert.equal(done.body.booking.status, 'completed');

  // cancelled booking frees the date again
  await request(app).patch(`/api/bookings/${id}`).set('Authorization', `Bearer ${token}`).send({ status: 'cancelled' });
  const reCheck = await request(app).post('/api/availability/check').send({ date });
  assert.equal(reCheck.body.ok, true, 'cancelled booking should free the date');

  const del = await request(app).delete(`/api/bookings/${id}`).set('Authorization', `Bearer ${token}`);
  assert.equal(del.status, 204);
});

test('convert enquiry → booking (from-enquiry) and status auto-updates', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const date = futureDate(150);

  const eq = await request(app).post('/api/enquiries').send({
    name: 'Wajiha & Kamran', email: 'wk@example.com', event_date: date,
    venue: 'Nathiagali', message: 'Cinematic Royale enquiry for our mountain wedding.'
  });
  const eqId = eq.body.enquiry.id;

  const conv = await request(app).post(`/api/bookings/from-enquiry/${eqId}`).set('Authorization', `Bearer ${token}`);
  assert.equal(conv.status, 201);
  assert.equal(conv.body.booking.name, 'Wajiha & Kamran');

  const updated = await request(app).get(`/api/enquiries/${eqId}`).set('Authorization', `Bearer ${token}`);
  assert.equal(updated.body.enquiry.status, 'replied');
});

test('enquiry without a date cannot be converted', async () => {
  const { app } = makeApp();
  const token = await login(app);
  const eq = await request(app).post('/api/enquiries').send({
    name: 'No Date Couple', email: 'nd@example.com', message: 'Just asking about travel to Karachi.'
  });
  const res = await request(app).post(`/api/bookings/from-enquiry/${eq.body.enquiry.id}`).set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 400);
});
