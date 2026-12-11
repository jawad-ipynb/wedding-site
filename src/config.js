'use strict';
/**
 * Central configuration. Every value can be overridden with an environment
 * variable (see .env.example) so the same code runs in development, sandbox
 * preview and production without edits.
 */

const path = require('path');

const env = (key, fallback) => {
  const v = process.env[key];
  return v === undefined || v === '' ? fallback : v;
};

const config = {
  env: env('NODE_ENV', 'development'),
  port: Number(env('PORT', 3000)),
  host: env('HOST', '0.0.0.0'),

  // Database -------------------------------------------------------------
  dbPath: env('DB_PATH', path.join(__dirname, '..', 'data', 'wedding.db')),

  // Auth -----------------------------------------------------------------
  jwtSecret: env('JWT_SECRET', 'dev-only-secret-change-me-in-production'),
  jwtExpiresIn: env('JWT_EXPIRES_IN', '12h'),
  bcryptRounds: Number(env('BCRYPT_ROUNDS', 10)),

  // Seed admin account (created on first run, can be changed later) --------
  adminUsername: env('ADMIN_USERNAME', 'jawad'),
  adminPassword: env('ADMIN_PASSWORD', 'Shalimar2027'),

  // Business -------------------------------------------------------------
  business: {
    name: env('BUSINESS_NAME', 'Jawad Wedding Films & Photography'),
    shortName: 'Jawad',
    whatsappNumber: env('WHATSAPP_NUMBER', '923442570601'), // +92 344 2570601
    whatsappDisplay: '+92 344 2570 601',
    email: env('BUSINESS_EMAIL', 'hello@jawadfilms.pk'),
    instagram: 'https://www.instagram.com/yopo.pk/',
    facebook: 'https://www.facebook.com/profile.php?id=61572934661039',
    city: 'Lahore, Pakistan',
    timezone: 'Asia/Karachi'
  },

  // API behaviour ---------------------------------------------------------
  rateLimit: {
    windowMs: Number(env('RATE_WINDOW_MS', 10 * 60 * 1000)),
    maxPublic: Number(env('RATE_MAX_PUBLIC', 30)),
    maxAuth: Number(env('RATE_MAX_AUTH', 10))
  },

  // For tests: keep the DB fully in memory ---------------------------------
  inMemory: process.env.TEST_MODE === '1'
};

module.exports = config;
