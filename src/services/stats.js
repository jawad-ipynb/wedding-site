'use strict';
/** Dashboard statistics aggregation for the admin panel. */
const { getDb } = require('../db/database');

function dashboard() {
  const db = getDb();
  const one = sql => db.prepare(sql).get();

  const enquiriesTotal = one('SELECT COUNT(*) c FROM enquiries').c;
  const enquiriesNew = one(`SELECT COUNT(*) c FROM enquiries WHERE status='new'`).c;
  const bookingsConfirmed = one(`SELECT COUNT(*) c FROM bookings WHERE status='confirmed'`).c;
  const bookingsCompleted = one(`SELECT COUNT(*) c FROM bookings WHERE status='completed'`).c;
  const revenueConfirmed = one(`SELECT COALESCE(SUM(amount_pkr),0) c FROM bookings WHERE status IN ('confirmed','completed')`).c;
  const subscribers = one('SELECT COUNT(*) c FROM newsletter WHERE unsubscribed = 0').c;
  const blockedDates = one(`SELECT COUNT(*) c FROM blocked_dates WHERE date >= date('now')`).c;
  const pageViews7d = one(`SELECT COUNT(*) c FROM page_views WHERE ts >= datetime('now','-7 days')`).c;

  // Conversion = bookings / enquiries
  const conversionRate = enquiriesTotal ? Math.round((bookingsConfirmed + bookingsCompleted) / enquiriesTotal * 100) : 0;

  // Enquiries per month, last 6 months
  const perMonth = db.prepare(`
    SELECT substr(created_at,1,7) AS month, COUNT(*) AS count
    FROM enquiries
    WHERE created_at >= datetime('now','-6 months')
    GROUP BY month ORDER BY month`).all();

  // Booking status split for a donut chart
  const byStatus = db.prepare(`
    SELECT status, COUNT(*) AS count FROM bookings GROUP BY status`).all();

  // Upcoming jobs for the agenda widget
  const upcoming = db.prepare(`
    SELECT id, name, event_date, venue, amount_pkr, status FROM bookings
    WHERE event_date >= date('now') AND status IN ('confirmed','completed')
    ORDER BY event_date ASC LIMIT 8`).all();

  // Latest enquiries feed
  const latestEnquiries = db.prepare(`
    SELECT id, name, email, event_date, status, created_at FROM enquiries
    ORDER BY id DESC LIMIT 8`).all();

  const packagePopularity = db.prepare(`
    SELECT p.name, COUNT(b.id) AS count, COALESCE(SUM(b.amount_pkr),0) AS revenue
    FROM packages p LEFT JOIN bookings b ON b.package_id = p.id AND b.status IN ('confirmed','completed')
    GROUP BY p.id ORDER BY count DESC`).all();

  return {
    totals: { enquiriesTotal, enquiriesNew, bookingsConfirmed, bookingsCompleted, revenueConfirmed, subscribers, blockedDates, pageViews7d, conversionRate },
    perMonth,
    byStatus,
    upcoming,
    latestEnquiries,
    packagePopularity
  };
}

module.exports = { dashboard };
