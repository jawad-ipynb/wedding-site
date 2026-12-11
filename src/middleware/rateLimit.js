'use strict';
/**
 * Lightweight in-memory sliding-window rate limiter (no external deps).
 * Keyed by IP + bucket name. Suitable for a single-process deployment;
 * swap for a Redis store when you scale horizontally.
 */
const config = require('../config');

const buckets = new Map();

function hit(key, windowMs, max) {
  const now = Date.now();
  let entry = buckets.get(key);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    buckets.set(key, entry);
  }
  entry.count += 1;
  return {
    allowed: entry.count <= max,
    remaining: Math.max(0, max - entry.count),
    resetAt: entry.resetAt
  };
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets) if (now > v.resetAt) buckets.delete(k);
}, 60 * 1000).unref();

/** usage: rateLimit({ name:'public', max:30 }) */
function rateLimit({ name = 'public', max = config.rateLimit.maxPublic } = {}) {
  return (req, res, next) => {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
    const result = hit(`${name}:${ip}`, config.rateLimit.windowMs, max);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    res.setHeader('X-RateLimit-Reset', new Date(result.resetAt).toISOString());
    if (!result.allowed) {
      return res.status(429).json({
        error: 'Too many requests — please try again later.',
        retryAfter: Math.ceil((result.resetAt - Date.now()) / 1000) + 's'
      });
    }
    next();
  };
}

module.exports = { rateLimit };
