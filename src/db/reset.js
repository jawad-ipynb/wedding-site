'use strict';
/**
 * Wipes the database file and reseeds from scratch.
 * Standalone: node src/db/reset.js
 */
const fs = require('fs');
const config = require('../config');

if (config.inMemory) {
  console.log('TEST_MODE=1 — nothing to reset (in-memory).');
  process.exit(0);
}

if (fs.existsSync(config.dbPath)) fs.rmSync(config.dbPath);
for (const side of ['-wal', '-shm']) {
  const f = config.dbPath + side;
  if (fs.existsSync(f)) fs.rmSync(f);
}

// Re-open + migrate + seed via a fresh require cache
delete require.cache[require.resolve('./database')];
const { getDb } = require('./database');
require('./seed').seed();
console.log('Database reset & reseeded at', config.dbPath);
