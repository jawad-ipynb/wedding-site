'use strict';
/**
 * Shared test harness: each test file calls makeApp() to get an isolated app
 * with its OWN in-memory database (perfect isolation, no file cleanup).
 */
process.env.TEST_MODE = '1';
process.env.NODE_ENV = 'test';
process.env.QUIET_TESTS = '1';

const { createApp } = require('../src/app');

function makeApp() {
  // bust require cache of project modules so every app gets a fresh
  // in-memory DB and a fresh rate-limiter state
  const marker = require('path').join(__dirname, '..', 'src') + require('path').sep;
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(marker)) delete require.cache[key];
  }
  const fresh = require('../src/app');
  return { app: fresh.createApp(), createApp: fresh.createApp };
}

function futureDate(daysAhead = 60) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

function futureMonth(daysAhead = 60) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 7);
}

module.exports = { makeApp, futureDate, futureMonth };

// node:test style re-exports for convenience
module.exports.test = require('node:test').test;
module.exports.assert = require('node:assert/strict');
