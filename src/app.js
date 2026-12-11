'use strict';
/**
 * Express application factory. `createApp()` builds a fully configured app;
 * tests pass options to get an isolated in-memory instance.
 */
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const config = require('./config');
const { getDb } = require('./db/database');
const { seed } = require('./db/seed');
const { logger } = require('./middleware/logger');
const { notFound, errorHandler } = require('./middleware/errorHandler');

function createApp(opts = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        connectSrc: ["'self'", 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"]
      }
    },
    crossOriginEmbedderPolicy: false
  }));
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));
  if (config.env !== 'test') app.use(logger);

  // Ensure DB exists & is seeded before first request
  getDb();
  seed();

  // API routes -------------------------------------------------------------
  app.use('/api', [
    require('./routes/health.routes'),
    require('./routes/auth.routes'),
    require('./routes/profile.routes'),
    require('./routes/reviews.routes'),
    require('./routes/config.routes'),
    require('./routes/availability.routes'),
    require('./routes/packages.routes'),
    require('./routes/gallery.routes'),
    require('./routes/testimonials.routes'),
    require('./routes/enquiries.routes'),
    require('./routes/bookings.routes'),
    require('./routes/newsletter.routes'),
    require('./routes/stats.routes')
  ]);

  // Static frontend ----------------------------------------------------------
  const publicDir = opts.publicDir || require('path').join(__dirname, '..', 'public');
  app.use(express.static(publicDir, { maxAge: '1h', index: 'index.html' }));
  // SPA-ish page routing
  app.get('/admin', (req, res) => res.sendFile(require('path').join(publicDir, 'admin.html')));
  app.get('/login', (req, res) => res.sendFile(require('path').join(publicDir, 'login.html')));
  app.get('/profile', (req, res) => res.sendFile(require('path').join(publicDir, 'profile.html')));
  app.get(/^\/(gallery|booking)$/, (req, res) => res.sendFile(require('path').join(publicDir, 'index.html')));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
