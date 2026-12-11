'use strict';
/**
 * Seeds the database with the studio's real content (from the original
 * template) plus an admin account. Safe to run repeatedly — existing rows
 * are left alone; only missing seed rows are inserted.
 *
 * Standalone: node src/db/seed.js
 */
const bcrypt = require('bcryptjs');
const { getDb } = require('./database');
const config = require('../config');

function seed({ force = false } = {}) {
  const db = getDb();

  /* Admin user ---------------------------------------------------------- */
  const user = db.prepare('SELECT id FROM users WHERE username = ?').get(config.adminUsername);
  if (!user) {
    const hash = bcrypt.hashSync(config.adminPassword, config.bcryptRounds);
    db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?,?,?)')
      .run(config.adminUsername, hash, 'admin');
  }

  /* Packages ------------------------------------------------------------- */
  const packages = [
    {
      slug: 'essential', name: 'The Essential Day', price_pkr: 185000, duration: 'Up to 8 hours',
      description: 'One lead photographer covering the main day, 250+ edited photos and an online gallery.',
      features: JSON.stringify(['1 lead photographer', 'Up to 8 hours coverage', '250+ hand-edited photos', 'Online gallery in 4 weeks', 'Pre-wedding planning call'])
    },
    {
      slug: 'signature', name: 'Signature Story', price_pkr: 320000, duration: '3 days coverage',
      description: 'Mehndi, Baraat and Walima documented candidly, with a highlights film.',
      features: JSON.stringify(['2 photographers for Baraat', 'Mehndi + Baraat + Walima', '600+ edited photos', '3-minute highlights film', 'Same-week preview set', 'Online gallery + print box'])
    },
    {
      slug: 'cinematic', name: 'Cinematic Royale', price_pkr: 540000, duration: '4 days + drone',
      description: 'Full wedding week with cinema cameras, drone, Same-day edit premiere screening.',
      features: JSON.stringify(['Cinema crew of 4', 'Drone aerial coverage', 'Same-day edit premiere', 'Feature film (8-10 min)', '1000+ photos + premium album', 'Travel anywhere in Pakistan'])
    }
  ];
  const insPkg = db.prepare(`INSERT OR IGNORE INTO packages (slug,name,price_pkr,duration,description,features,sort_order)
    VALUES (?,?,?,?,?,?,?)`);
  packages.forEach((p, i) => insPkg.run(p.slug, p.name, p.price_pkr, p.duration, p.description, p.features, i + 1));

  /* Albums + photos ------------------------------------------------------- */
  const albums = [
    { slug: 'ayaan-zara', title: 'Ayaan & Zara — Lahore', cover: '/img/portfolio/portfolio-1.jpg', description: 'A badshahi courtyard Baraat that ended in rain and laughing.', featured: 1 },
    { slug: 'sid-noor', title: 'Sid & Noor — Karachi', cover: '/img/portfolio/portfolio-4.jpg', description: 'Seaside Nikah at golden hour, friends taking over the dance floor.', featured: 1 },
    { slug: 'hamza-mahnoor', title: 'Hamza & Mahnoor — Islamabad', cover: '/img/portfolio/portfolio-7.jpg', description: 'Two quiet days in the Margalla hills.', featured: 1 }
  ];
  const insAlbum = db.prepare(`INSERT OR IGNORE INTO albums (slug,title,cover,description,featured,sort_order)
    VALUES (?,?,?,?,?,?)`);
  albums.forEach((a, i) => insAlbum.run(a.slug, a.title, a.cover, a.description, a.featured, i + 1));

  const photoFiles = [
    'portfolio-1.jpg', 'portfolio-2.jpg', 'portfolio-3.jpg', 'portfolio-4.jpg', 'portfolio-5.jpg',
    'portfolio-6.jpg', 'portfolio-7.jpg', 'portfolio-8.jpg', 'portfolio-9.jpg'
  ];
  const getAlbum = slug => db.prepare('SELECT id FROM albums WHERE slug = ?').get(slug);
  const insPhoto = db.prepare('INSERT INTO photos (album_id, path, caption, sort_order) VALUES (?,?,?,?)');
  const albumMap = [
    ['ayaan-zara', photoFiles.slice(0, 3), ['The first look', 'Baraat entrance', 'Rain dance']],
    ['sid-noor', photoFiles.slice(3, 6), ['Nikah vows', 'Golden hour', 'Dance floor']],
    ['hamza-mahnoor', photoFiles.slice(6, 9), ['Morning preparations', 'Hills ceremony', 'Walima night']]
  ];
  for (const [slug, files, captions] of albumMap) {
    const a = getAlbum(slug);
    if (!a) continue;
    const count = db.prepare('SELECT COUNT(*) AS c FROM photos WHERE album_id = ?').get(a.id).c;
    if (count === 0) {
      files.forEach((f, i) => insPhoto.run(a.id, `/img/portfolio/${f}`, captions[i] || '', i + 1));
    }
  }

  /* Testimonials ---------------------------------------------------------- */
  const testimonials = [
    { couple: 'Ayesha & Hamza', quote: 'We never once felt watched, and somehow he caught everything.', avatar: '/img/client-1.jpg', rating: 5 },
    { couple: 'Sara & Bilal', quote: 'The gallery arrived early, and my mother cried at every page.', avatar: '/img/client-2.jpg', rating: 5 },
    { couple: 'Maryam & Usman', quote: 'Calm, kind and always in the right place at the right time.', avatar: '/img/client-3.jpg', rating: 5 },
    { couple: 'Zainab & Adeel', quote: 'The same-day edit premiere made our whole hall gasp. Worth every rupee.', avatar: '/img/client-1.jpg', rating: 5 }
  ];
  const insT = db.prepare(`INSERT INTO testimonials (couple,quote,avatar,rating,approved)
    SELECT @couple,@quote,@avatar,@rating,@approved
    WHERE NOT EXISTS (SELECT 1 FROM testimonials WHERE couple = @couple)`);
  testimonials.forEach(t => insT.run({ ...t, approved: 1 }));

  /* Blocked dates (availability engine demo) ------------------------------ */
  const insBlocked = db.prepare('INSERT OR IGNORE INTO blocked_dates (date, reason) VALUES (?, ?)');
  const year = new Date().getFullYear();
  insBlocked.run(`${year}-12-24`, 'Winter family break');
  insBlocked.run(`${year + 1}-01-10`, 'Destination shoot abroad');

  /* Demo bookings + enquiries so the admin dashboard has data -------------- */
  const demoEnquiries = [
    { name: 'Fatima & Ali Raza', email: 'fatima.ali@example.com', phone: '+92 300 1234567', event_date: `${year + 1}-02-14`, venue: 'Faletti’s Hotel, Lahore', package_id: 2, message: 'We loved the Signature set. Can we meet this weekend?', source: 'booking', status: 'new' },
    { name: 'Hina Kamran', email: 'hina.k@example.com', phone: '+92 321 9876543', event_date: null, venue: 'Karachi', package_id: null, message: 'Do you travel to Karachi for Walima only coverage?', source: 'contact', status: 'read' },
    { name: 'Usman Sheikh', email: 'usman.s@example.com', phone: '+92 333 5551234', event_date: `${year + 1}-03-09`, venue: 'Serena, Islamabad', package_id: 3, message: 'Saw your reel on Instagram — Cinematic Royale please!', source: 'whatsapp', status: 'replied' }
  ];
  const insE = db.prepare(`INSERT INTO enquiries (name,email,phone,event_date,venue,package_id,message,source,status)
    SELECT @name,@email,@phone,@event_date,@venue,@package_id,@message,@source,@status
    WHERE NOT EXISTS (SELECT 1 FROM enquiries WHERE email = @email)`);
  demoEnquiries.forEach(e => insE.run(e));

  /* Site config ------------------------------------------------------------ */
  const setCfg = db.prepare('INSERT INTO site_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING');
  setCfg.run('whatsapp_number', config.business.whatsappNumber);
  setCfg.run('whatsapp_display', config.business.whatsappDisplay);
  setCfg.run('instagram', config.business.instagram);
  setCfg.run('facebook', config.business.facebook);
  setCfg.run('email', config.business.email);
  setCfg.run('city', config.business.city);
  setCfg.run('booking_lead_days', '14');   // minimum notice for new bookings
  setCfg.run('max_bookings_per_year', '25');
}

module.exports = { seed };

if (require.main === module) {
  seed();
  const db = getDb();
  const counts = {};
  for (const t of ['users', 'packages', 'albums', 'photos', 'testimonials', 'enquiries', 'blocked_dates']) {
    counts[t] = db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get().c;
  }
  console.log('Seed complete:', counts);
}
