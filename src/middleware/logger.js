'use strict';
/** Minimal structured request logger — no morgan dependency needed. */
const config = require('../config');

function logger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    if (config.env === 'test' && process.env.QUIET_TESTS === '1') return;
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const line = `${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`;
    if (res.statusCode >= 500) console.error(line);
    else console.log(line);
  });
  next();
}

module.exports = { logger };
