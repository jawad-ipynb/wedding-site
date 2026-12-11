/* Studio Admin — vanilla JS dashboard consuming the REST API with JWT */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

let token = sessionStorage.getItem('studioToken') || '';
let me = null;

const api = async (path, opts = {}) => {
  const headers = { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) };
  const res = await fetch(path, { ...opts, headers });
  const body = res.status === 204 ? null : await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pkr = n => '₨ ' + Number(n || 0).toLocaleString('en-PK');
const dt = s => s ? new Date(s + (s.length === 10 ? 'T00:00:00Z' : '')).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';

/* ================= AUTH ================= */
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  $('#loginStatus').textContent = 'Signing in…';
  const r = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: f.username.value.trim(), password: f.password.value }) });
  if (r.ok) {
    token = r.body.token;
    sessionStorage.setItem('studioToken', token);
    me = r.body.user;
    enterApp();
  } else {
    $('#loginStatus').textContent = r.body.error || 'Login failed';
    $('#loginStatus').className = 'status no';
  }
});

$('#logoutBtn').addEventListener('click', () => {
  sessionStorage.removeItem('studioToken');
  token = ''; me = null;
  location.reload();
});

async function enterApp() {
  const chk = await api('/api/auth/me');
  if (!chk.ok) { sessionStorage.removeItem('studioToken'); token = ''; return; }
  me = chk.body.user;
  $('#loginView').hidden = true;
  $('#appView').hidden = false;
  await Promise.all([loadDashboard(), loadEnquiries(), loadBookings(), loadBlocked(), loadAlbums(), loadTestimonials(), loadNewsletter(), loadConfig()]);
}

/* ================= NAV ================= */
$$('#sideNav button').forEach(btn => btn.addEventListener('click', () => {
  $$('#sideNav button').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  $$('.pane').forEach(p => p.classList.toggle('active', p.dataset.pane === btn.dataset.view));
}));

/* ================= DASHBOARD ================= */
async function loadDashboard() {
  const r = await api('/api/admin/stats');
  if (!r.ok) return;
  const s = r.body;
  const t = s.totals;
  $('#statCards').innerHTML = [
    ['New enquiries', t.enquiriesNew, 'tag new'],
    ['Total enquiries', t.enquiriesTotal, ''],
    ['Bookings', t.bookingsConfirmed + t.bookingsCompleted, ''],
    ['Revenue', pkr(t.revenueConfirmed), ''],
    ['Conversion', t.conversionRate + '%', ''],
    ['Subscribers', t.subscribers, ''],
    ['Views (7d)', t.pageViews7d, ''],
    ['Blocked dates', t.blockedDates, '']
  ].map(([label, val]) => `<div class="stat"><b>${esc(val)}</b><span>${esc(label)}</span></div>`).join('');

  const maxM = Math.max(1, ...s.perMonth.map(m => m.count));
  $('#perMonth').innerHTML = s.perMonth.map(m =>
    `<div class="bar"><span>${esc(m.month)}</span><div class="track"><div class="fill" style="width:${(m.count / maxM) * 100}%"></div></div><b>${m.count}</b></div>`).join('') || '<p class="meta">No data yet.</p>';

  $('#upcoming').innerHTML = s.upcoming.map(b =>
    `<div class="row-line"><span>${esc(b.name)} <span class="meta">· ${esc(b.venue || '')}</span></span><b>${dt(b.event_date)}</b></div>`).join('') || '<p class="meta">No upcoming jobs.</p>';

  $('#latestEq').innerHTML = s.latestEnquiries.map(e =>
    `<div class="row-line"><span>${esc(e.name)} <span class="meta">· ${esc(e.email)}</span></span><b>${dt(e.event_date || e.created_at)}</b></div>`).join('');

  const maxP = Math.max(1, ...s.packagePopularity.map(p => p.count));
  $('#pkgPop').innerHTML = s.packagePopularity.map(p =>
    `<div class="bar"><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.name)}</span><div class="track"><div class="fill" style="width:${(p.count / maxP) * 100}%"></div></div><b>${p.count}</b></div>`).join('');
}

/* ================= ENQUIRIES ================= */
let eqTimer;
$('#eqFilter').addEventListener('change', loadEnquiries);
$('#eqSearch').addEventListener('input', () => { clearTimeout(eqTimer); eqTimer = setTimeout(loadEnquiries, 300); });

async function loadEnquiries() {
  const status = $('#eqFilter').value;
  const q = $('#eqSearch').value.trim();
  const r = await api(`/api/enquiries?limit=100${status ? `&status=${status}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  if (!r.ok) return;
  const rows = r.body.enquiries;
  $('#eqTable').innerHTML =
    `<tr><th>From</th><th>Contact</th><th>Date</th><th>Package</th><th>Status</th><th>Actions</th></tr>` +
    rows.map(e => `
      <tr>
        <td><b>${esc(e.name)}</b><div class="meta">${esc(e.venue || '')}${e.message ? ` — “${esc(e.message.slice(0, 90))}”` : ''}</div></td>
        <td>${esc(e.email)}<div class="meta">${esc(e.phone || '')}</div></td>
        <td>${dt(e.event_date)}</td>
        <td>${esc(e.package_name || '—')}</td>
        <td><span class="tag ${e.status}">${e.status}</span></td>
        <td>
          <button class="tbtn" data-act="read" data-id="${e.id}">Read</button>
          <button class="tbtn" data-act="replied" data-id="${e.id}">Replied</button>
          <button class="tbtn" data-act="wa" data-id="${e.id}">WhatsApp</button>
          <button class="tbtn danger" data-act="delete" data-id="${e.id}">Delete</button>
        </td>
      </tr>`).join('');

  $$('#eqTable .tbtn').forEach(b => b.addEventListener('click', () => eqAction(b.dataset.act, b.dataset.id, rows)));

  const news = rows.filter(e => e.status === 'new').length;
  const pill = $('#pillNew');
  pill.textContent = news;
  pill.style.display = news ? '' : 'none';
}

async function eqAction(act, id, rows) {
  if (act === 'delete') {
    if (!confirm('Delete this enquiry?')) return;
    await api(`/api/enquiries/${id}`, { method: 'DELETE' });
    return loadEnquiries();
  }
  if (act === 'wa') {
    const e = rows.find(x => String(x.id) === id);
    const digits = String(e.phone || '').replace(/\D/g, '');
    if (!digits) { alert('No phone number on this enquiry — use the email instead: ' + e.email); return; }
    const msg = `Hi ${e.name.split(' ')[0]}! Jawad here — thanks for your enquiry${e.event_date ? ` for ${dt(e.event_date)}` : ''}. Let’s talk details!`;
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
    return;
  }
  await api(`/api/enquiries/${id}`, { method: 'PATCH', body: JSON.stringify({ status: act }) });
  loadEnquiries();
}

/* ================= BOOKINGS ================= */
async function loadBookings() {
  const r = await api('/api/bookings?limit=200');
  if (!r.ok) return;
  $('#bkTable').innerHTML =
    `<tr><th>Couple</th><th>Date</th><th>Venue</th><th>Package</th><th>Amount</th><th>Status</th><th>Actions</th></tr>` +
    r.body.bookings.map(b => `
      <tr>
        <td><b>${esc(b.name)}</b><div class="meta">${esc(b.email || '')}</div></td>
        <td>${dt(b.event_date)}</td>
        <td>${esc(b.venue || '—')}</td>
        <td>${esc(b.package_name || '—')}</td>
        <td>${pkr(b.amount_pkr)}</td>
        <td><span class="tag ${b.status}">${b.status}</span></td>
        <td>
          <button class="tbtn" data-act="completed" data-id="${b.id}">Complete</button>
          <button class="tbtn" data-act="cancelled" data-id="${b.id}">Cancel</button>
          <button class="tbtn danger" data-act="delete" data-id="${b.id}">Delete</button>
        </td>
      </tr>`).join('');

  $$('#bkTable .tbtn').forEach(b => b.addEventListener('click', async () => {
    if (b.dataset.act === 'delete') {
      if (!confirm('Delete booking?')) return;
      await api(`/api/bookings/${b.dataset.id}`, { method: 'DELETE' });
    } else {
      await api(`/api/bookings/${b.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: b.dataset.act }) });
    }
    loadBookings();
  }));
}

$('#newBooking').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const payload = {
    name: f.name.value.trim(),
    event_date: f.event_date.value,
    venue: f.venue.value.trim(),
    amount_pkr: Number(f.amount_pkr.value || 0),
    notes: f.notes.value.trim()
  };
  const r = await api('/api/bookings', { method: 'POST', body: JSON.stringify(payload) });
  const st = $('#bkStatus');
  if (r.ok) { st.className = 'status ok'; st.textContent = 'Booking created.'; f.reset(); }
  else { st.className = 'status no'; st.textContent = r.body.error; }
  loadBookings();
});

/* ================= AVAILABILITY ================= */
async function loadBlocked() {
  const r = await api('/api/blocked-dates');
  if (!r.ok) return;
  const list = r.body.blocked;
  $('#blockedTable').innerHTML =
    `<tr><th>Date</th><th>Reason</th><th></th></tr>` +
    (list.map(d => `<tr><td>${dt(d.date)}</td><td>${esc(d.reason || '')}</td><td><button class="tbtn danger" data-date="${d.date}">Unblock</button></td></tr>`).join('') || '<tr><td colspan="3" class="meta">No blocked dates.</td></tr>');

  $$('#blockedTable .tbtn').forEach(b => b.addEventListener('click', async () => {
    if (!confirm(`Unblock ${b.dataset.date}? A booking can then be taken.`)) return;
    await api(`/api/blocked-dates/${b.dataset.date}`, { method: 'DELETE' });
    loadBlocked();
  }));
}

$('#blockForm').addEventListener('submit', async e => {
  e.preventDefault();
  const date = $('#blockDate').value;
  if (!date) return;
  const r = await api('/api/blocked-dates', { method: 'POST', body: JSON.stringify({ date, reason: $('#blockReason').value.trim() || 'Unavailable' }) });
  if (!r.ok && r.body.error) alert(r.body.error);
  loadBlocked();
});

/* ================= ALBUMS ================= */
async function loadAlbums() {
  const r = await api('/api/albums');
  if (!r.ok) return;
  $('#albumList').innerHTML = r.body.albums.map(a => `
    <div class="album-card">
      <b>${esc(a.title)}</b> ${a.featured ? '<span class="tag completed">featured</span>' : ''}
      <div class="meta">${esc(a.description || '')} · ${a.photos.length} photos</div>
      <div class="photo-strip">${a.photos.map(p => `<img src="${p.path}" alt="">`).join('')}</div>
      <form class="mini" data-album="${a.id}">
        <input name="path" placeholder="/img/portfolio/photo.jpg" required>
        <input name="caption" placeholder="Caption">
        <button class="tbtn" type="submit">+ Photo</button>
      </form>
      <div style="margin-top:.5rem">
        <button class="tbtn" data-feat="${a.id}" data-val="${a.featured ? 0 : 1}">${a.featured ? 'Unfeature' : 'Feature'}</button>
        <button class="tbtn danger" data-del-album="${a.id}">Delete album</button>
      </div>
    </div>`).join('');

  $$('form.mini').forEach(f => f.addEventListener('submit', async e => {
    e.preventDefault();
    await api(`/api/albums/${f.dataset.album}/photos`, { method: 'POST', body: JSON.stringify({ path: f.path.value.trim(), caption: f.caption.value.trim() }) });
    loadAlbums();
  }));
  $$('[data-feat]').forEach(b => b.addEventListener('click', async () => {
    await api(`/api/albums/${b.dataset.feat}`, { method: 'PATCH', body: JSON.stringify({ featured: Number(b.dataset.val) }) });
    loadAlbums();
  }));
  $$('[data-del-album]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Delete album and its photos?')) return;
    await api(`/api/albums/${b.dataset.delAlbum}`, { method: 'DELETE' });
    loadAlbums();
  }));
}

$('#newAlbum').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const r = await api('/api/albums', { method: 'POST', body: JSON.stringify({ title: f.title.value.trim(), description: f.description.value.trim() }) });
  const st = $('#alStatus');
  if (r.ok) { st.className = 'status ok'; st.textContent = 'Album created — now add photos.'; f.reset(); }
  else st.className = 'status no', st.textContent = r.body.error;
  loadAlbums();
});

/* ================= TESTIMONIALS ================= */
async function loadTestimonials() {
  const r = await api('/api/admin/testimonials');
  if (!r.ok) return;
  $('#tList').innerHTML = r.body.testimonials.map(t => `
    <div class="album-card">
      <b>${esc(t.couple)}</b> ${t.approved ? '<span class="tag confirmed">live</span>' : '<span class="tag new">pending</span>'}
      <div class="stars">${'★'.repeat(t.rating)}${'☆'.repeat(5 - t.rating)}</div>
      <blockquote style="font:italic 400 1.05rem var(--font-serif)">“${esc(t.quote)}”</blockquote>
      <button class="tbtn" data-approve="${t.id}" data-val="${t.approved ? 0 : 1}">${t.approved ? 'Unpublish' : 'Approve'}</button>
      <button class="tbtn danger" data-del-t="${t.id}">Delete</button>
    </div>`).join('');

  $$('[data-approve]').forEach(b => b.addEventListener('click', async () => {
    await api(`/api/testimonials/${b.dataset.approve}`, { method: 'PATCH', body: JSON.stringify({ approved: Number(b.dataset.val) }) });
    loadTestimonials();
  }));
  $$('[data-del-t]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Delete this review?')) return;
    await api(`/api/testimonials/${b.dataset.delT}`, { method: 'DELETE' });
    loadTestimonials();
  }));
}

/* ================= NEWSLETTER ================= */
async function loadNewsletter() {
  const r = await api('/api/newsletter');
  if (!r.ok) return;
  $('#newsCount').textContent = `${r.body.total} subscribers.`;
  $('#newsTable').innerHTML =
    `<tr><th>Email</th><th>Status</th><th>Since</th><th></th></tr>` +
    r.body.subscribers.map(s => `
      <tr><td>${esc(s.email)}</td><td>${s.unsubscribed ? '<span class="tag cancelled">unsubscribed</span>' : '<span class="tag confirmed">subscribed</span>'}</td>
      <td>${dt(s.created_at)}</td>
      <td><button class="tbtn danger" data-del-news="${s.id}">Remove</button></td></tr>`).join('');
  $$('[data-del-news]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Remove subscriber?')) return;
    await api(`/api/newsletter/${b.dataset.delNews}`, { method: 'DELETE' });
    loadNewsletter();
  }));
}

/* ================= SETTINGS ================= */
async function loadConfig() {
  const r = await api('/api/config');
  if (!r.ok) return;
  const f = $('#cfgForm');
  for (const [k, v] of Object.entries(r.body.config)) if (f[k] && v != null) f[k].value = v;
}

$('#cfgForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const payload = {};
  for (const key of ['whatsapp_number', 'whatsapp_display', 'instagram', 'facebook', 'email', 'city']) {
    if (f[key].value.trim()) payload[key] = f[key].value.trim();
  }
  if (f.booking_lead_days.value !== '') payload.booking_lead_days = f.booking_lead_days.value;
  if (f.max_bookings_per_year.value !== '') payload.max_bookings_per_year = f.max_bookings_per_year.value;
  const r = await api('/api/config', { method: 'PUT', body: JSON.stringify(payload) });
  const st = $('#cfgStatus');
  if (r.ok) { st.className = 'status ok'; st.textContent = 'Settings saved — the website now uses them.'; }
  else st.className = 'status no', st.textContent = r.body.issues?.map(i => i.message).join(' · ') || r.body.error;
});

/* boot */
if (token) enterApp();
