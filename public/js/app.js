/* Jawad Wedding Studio — frontend controller (vanilla ES2024, no framework) */
'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const state = { config: null, packages: [], albums: [], reviews: [], month: null, cal: null, selected: null, next: null };

/* session (shared contract with auth.js / profile.js) */
const jwToken = () => localStorage.getItem('jw_token');
const jwUser = () => { try { return JSON.parse(localStorage.getItem('jw_user') || 'null'); } catch { return null; } };

const api = async (path, opts = {}) => {
  const headers = { 'content-type': 'application/json' };
  if (jwToken()) headers.authorization = `Bearer ${jwToken()}`;
  const res = await fetch(path, { headers, ...opts });
  const body = res.status === 204 ? null : await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
};

/* ------------------------------------------------------------------ */
/* WhatsApp helpers                                                     */
/* ------------------------------------------------------------------ */
const waLink = (text) => `https://wa.me/${state.config?.whatsapp_number || '923442570601'}?text=${encodeURIComponent(text)}`;

function applyConfig() {
  const num = state.config?.whatsapp_number;
  const disp = state.config?.whatsapp_display || '+92 344 2570 601';
  if (!num) return;
  // Re-point every hardcoded WhatsApp link through the configured number
  const byId = {
    waNavTab: 'Hi Jawad! I saw your wedding site — I\'d love to talk.',
    heroWa: 'Hi Jawad! Is my wedding date free?',
    availWaLink: 'Hi Jawad! Loved your work.',
    bookWaLink: 'Hi Jawad! I want to book a wedding date.',
    footerWa: 'Hi Jawad! Loved your work.',
    waFab: 'Hi Jawad! Loved your work.',
    cardWa: 'Hi Jawad! Loved your work.',
    contactWaBtn: 'Hi Jawad! I have a question about your wedding packages.'
  };
  Object.entries(byId).forEach(([id, text]) => {
    const a = document.getElementById(id);
    if (a) a.href = waLink(text);
  });
  const numText = $('#waNumberText');
  if (numText) numText.textContent = disp;
  const cardNum = $('#cardWaNum');
  if (cardNum) cardNum.textContent = disp;
}

/* ------------------------------------------------------------------ */
/* Renderers                                                             */
/* ------------------------------------------------------------------ */
function renderPackages() {
  const host = $('#packageCards');
  if (!host) return;
  host.innerHTML = state.packages.map((p, i) => `
    <article class="card ${i === 1 ? 'featured' : ''} reveal">
      ${i === 1 ? '<span class="badge">Most booked</span>' : ''}
      <h3>${esc(p.name)}</h3>
      <p class="price">${pkr(p.price_pkr)}<small>${esc(p.duration)}</small></p>
      <p style="color:var(--soft);margin:0">${esc(p.description)}</p>
      <ul>${p.features.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
      <a class="btn ghost" href="#book" data-package="${p.id}">Enquire</a>
    </article>`).join('');
  host.querySelectorAll('[data-package]').forEach(a =>
    a.addEventListener('click', () => { const s = $('#packageSelect'); if (s) s.value = a.dataset.package; }));
}

function renderPortfolio() {
  const host = $('#portfolioGrid');
  if (!host) return;
  const classes = ['s-big', '', 's-tall', '', '', 's-big', '', '', ''];
  const photos = state.albums.flatMap(a => a.photos.map(p => ({ ...p, album: a.title })));
  host.innerHTML = photos.map((p, i) => `
    <button class="shot ${classes[i % classes.length]} reveal" data-full="${p.path}" aria-label="Open photo">
      <img src="${p.path}" alt="${esc(p.caption || p.album)}" loading="lazy">
      <figcaption>${esc(p.caption || '')} · ${esc(p.album)}</figcaption>
    </button>`).join('');
  $$('#portfolioGrid .shot').forEach(btn => btn.addEventListener('click', () => openLightbox(btn.dataset.full)));
  const hint = $('#albumHint');
  if (hint) hint.textContent = state.albums.map(a => a.title).join(' · ');
}

function renderQuotes(all, stats) {
  const grid = $('#reviewGrid');
  if (!grid) return;
  const initials = (t) => (t.couple || '?').split(/[\s&]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  const isImg = (a) => /^(https?:\/\/|\/img\/)/.test(a || '');
  grid.innerHTML = all.map(t => `
    <article class="rv-card reveal in">
      <span class="verified">✓ verified couple</span>
      <div class="who">
        ${isImg(t.avatar) ? `<img src="${t.avatar}" alt="" loading="lazy">` : `<span class="ava">${esc(initials(t))}</span>`}
        <div>
          <div class="nm">${esc(t.couple)}</div>
          <div class="when">${esc(prettyDate((t.created_at || '').slice(0, 10)))}${t.author_username ? ' · @' + esc(t.author_username) : ''}</div>
        </div>
      </div>
      <div class="stars">${'★'.repeat(t.rating)}${'☆'.repeat(5 - t.rating)}</div>
      <blockquote>“${esc(t.quote)}”</blockquote>
    </article>`).join('') || '<p class="empty-note">No reviews published yet — be the first couple.</p>';

  /* summary panel */
  if (stats) {
    $('#avgScore').textContent = stats.average || '—';
    const full = Math.round(stats.average || 0);
    $('#avgStars').innerHTML = `${'★'.repeat(full)}<span class="off">${'★'.repeat(5 - full)}</span>`;
    const votes = $('#totalVotes');
    votes.dataset.target = stats.total;
    animateCount(votes);
    Object.entries(stats.distribution).forEach(([star, n]) => {
      const bar = $(`#distRows [data-star="${star}"]`);
      const label = $(`#distRows [data-n="${star}"]`);
      if (bar) requestAnimationFrame(() => { bar.style.width = (stats.total ? (n / stats.total * 100) : 0) + '%'; });
      if (label) label.textContent = n;
    });
  }
}

function animateCount(el) {
  const target = Number(el.dataset.target || 0);
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min((now - start) / 900, 1);
    el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderSessionNav() {
  const slot = $('#authSlot');
  if (!slot) return;
  const user = jwUser();
  if (jwToken() && user) {
    const nm = user.full_name || user.username || 'Me';
    const initials = nm.split(/[\s&]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
    const av = /^(https?:\/\/|\/img\/)/.test(user.avatar || '')
      ? `<span class="ava" style="background:none;padding:0"><img src="${esc(user.avatar)}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover"></span>`
      : (user.avatar ? `<span class="ava">${esc(user.avatar.slice(0, 3))}</span>` : `<span class="ava">${esc(initials)}</span>`);
    slot.innerHTML = `<a class="session" href="/profile" title="Your profile">${av}<span class="who">${esc(user.username)}</span><i class="role-dot"></i></a>`;
  } else {
    slot.innerHTML = '<a class="session ghosty" href="/login"><span class="who">Sign in</span></a>';
  }
}

function renderFreeDates() {
  const host = $('#freeDates');
  if (!host || !state.next) return;
  host.innerHTML = state.next.dates.map(d => `
    <div class="chip">
      <span>${prettyDate(d)}</span>
      <a href="${waLink(`Hi Jawad! Is ${prettyDate(d)} still free for our wedding?`)}" target="_blank" rel="noopener">Ask on WhatsApp</a>
    </div>`).join('');
  const first = state.next.dates[0];
  const el = $('#heroNextDate');
  if (el && first) el.textContent = prettyDate(first);
}

/* ------------------------------------------------------------------ */
/* Availability calendar                                                 */
/* ------------------------------------------------------------------ */
const DOWS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

async function loadMonth(ym) {
  const r = await api(`/api/availability/${ym}`);
  if (!r.ok) return;
  state.cal = r.body;
  renderCalendar();
}

function renderCalendar() {
  const grid = $('#calGrid');
  const cal = state.cal;
  $('#calTitle').textContent = new Date(cal.month + '-01T00:00:00Z')
    .toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  let html = DOWS.map(d => `<div class="dow">${d}</div>`).join('');
  const firstDow = new Date(cal.month + '-01T00:00:00Z').getUTCDay();
  html += '<div></div>'.repeat(firstDow);
  for (const day of cal.days) {
    const inFuture = !day.past;
    html += `<button class="day" type="button"
      data-date="${day.date}" data-status="${day.status}" title="${esc(day.note || '')}"
      ${inFuture ? '' : 'disabled'}>${day.date.slice(8)}</button>`;
  }
  grid.innerHTML = html;

  $$('#calGrid .day:not(:disabled)').forEach(btn => {
    btn.addEventListener('click', () => pickDate(btn.dataset.date, btn));
  });
}

async function pickDate(date, btn) {
  const toast = $('#calToast');
  toast.className = 'toast';
  toast.textContent = 'Checking ' + prettyDate(date) + '…';
  const r = await api('/api/availability/check', { method: 'POST', body: JSON.stringify({ date }) });
  if (r.body.ok) {
    toast.className = 'toast ok';
    toast.innerHTML = `${prettyDate(date)} is free — <a href="${waLink(`Hi Jawad! We'd love to book ${prettyDate(date)}.`)}" target="_blank" rel="noopener">hold it via WhatsApp</a> or <a href="#book" id="calBook">use the form</a>.`;
    $$('#calGrid .day').forEach(d => d.classList.remove('selected'));
    btn.classList.add('selected');
    state.selected = date;
    const input = $('input[name="date"]');
    if (input) input.value = date;
    const b = toast.querySelector('#calBook');
    if (b) b.addEventListener('click', () => { if (input) input.value = date; });
  } else {
    toast.className = 'toast no';
    toast.textContent = `${prettyDate(date)} — ${r.body.reason}`;
  }
}

$('#calPrev').addEventListener('click', () => shiftMonth(-1));
$('#calNext').addEventListener('click', () => shiftMonth(1));
function shiftMonth(delta) {
  const [y, m] = state.cal.month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  loadMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
}

/* ------------------------------------------------------------------ */
/* Booking form                                                          */
/* ------------------------------------------------------------------ */
$('#bookForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const status = $('#bookStatus');
  const payload = {
    name: f.name.value.trim(),
    email: f.email.value.trim(),
    phone: f.phone.value.trim(),
    event_date: f.date.value || null,
    venue: f.venue.value.trim(),
    package_id: f.package.value ? Number(f.package.value) : null,
    message: f.msg.value.trim() || 'Website enquiry',
    source: 'booking'
  };
  if (payload.name.length < 2 || !payload.email.includes('@') || !payload.event_date) {
    status.textContent = 'Please fill in your names, email and the wedding date.';
    status.className = 'status no';
    return;
  }
  status.textContent = 'Sending…';
  const r = await api('/api/enquiries', { method: 'POST', body: JSON.stringify(payload) });
  if (r.ok) {
    status.className = 'status ok';
    status.textContent = r.body.message;
    f.reset();
  } else {
    status.className = 'status no';
    status.textContent = r.body.issues?.map(i => `${i.field}: ${i.message}`).join(' · ') || r.body.error || 'Could not send — try WhatsApp instead.';
  }
});

$('#waSend').addEventListener('click', () => {
  const f = $('#bookForm');
  const msg = [
    'Hi Jawad! New enquiry from your website:',
    `Names: ${f.name.value.trim() || '—'}`,
    `Email: ${f.email.value.trim() || '—'}`,
    `Wedding date: ${f.date.value || '—'}`,
    `Venue: ${f.venue.value.trim() || '—'}`,
    f.msg.value.trim() ? `Notes: ${f.msg.value.trim()}` : ''
  ].filter(Boolean).join('\n');
  window.open(waLink(msg || 'Hi Jawad! Enquiry from the website.'), '_blank', 'noopener');
});

/* ------------------------------------------------------------------ */
/* Newsletter                                                            */
/* ------------------------------------------------------------------ */
$('#newsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = e.target.email;
  const r = await api('/api/newsletter/subscribe', { method: 'POST', body: JSON.stringify({ email: input.value.trim() }) });
  if (r.ok) {
    input.value = '';
    toastOnce(r.body.message);
  } else toastOnce(r.body.issues?.[0]?.message || 'Could not subscribe.');
  function toastOnce(msg) {
    let t = $('#newsToast');
    if (!t) {
      t = document.createElement('p');
      t.id = 'newsToast';
      t.style.cssText = 'margin:.6rem 0 0;font-size:.85rem;color:var(--gold)';
      e.target.after(t);
    }
    t.textContent = msg;
  }
});

/* ------------------------------------------------------------------ */
/* Review tools: dialog, stars, submit                                 */
/* ------------------------------------------------------------------ */
const STAR_NOTES = {
  1: 'We need to talk', 2: 'Not for us', 3: 'Good day', 4: 'Wonderful, honestly', 5: 'Love it — one of the best days of our lives'
};
const reviewDialog = $('#reviewDialog');
let dlgRating = 5;

$('#openReview').addEventListener('click', () => {
  const authed = !!jwToken();
  $('#rvAuthed').hidden = !authed;
  $('#rvGuest').hidden = authed;
  $('#dlgMsg').textContent = '';
  reviewDialog.showModal();
});
$('#reviewDialog .close').addEventListener('click', () => reviewDialog.close());
reviewDialog.addEventListener('click', e => { if (e.target === reviewDialog) reviewDialog.close(); });

$('#dlgStars').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-v]');
  if (!btn) return;
  dlgRating = Number(btn.dataset.v);
  $$('#dlgStars button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) <= dlgRating));
  $('#dlgStarNote').textContent = STAR_NOTES[dlgRating];
});

$('#dlgSubmit').addEventListener('click', async () => {
  const msg = $('#dlgMsg');
  const text = $('#dlgText').value.trim();
  if (text.length < 10) {
    msg.className = 'status no'; msg.textContent = 'A few kind words first (10+ characters).';
    return;
  }
  msg.className = 'status'; msg.textContent = 'Sending…';
  const r = await api('/api/reviews', { method: 'POST', body: JSON.stringify({ quote: text, rating: dlgRating }) });
  if (r.ok) {
    msg.className = 'status ok'; msg.textContent = r.body.message;
    $('#dlgText').value = '';
    setTimeout(() => reviewDialog.close(), 1600);
  } else if (r.status === 401) {
    msg.className = 'status no'; msg.textContent = 'Please sign in first — the button below opens your account.';
    $('#rvAuthed').hidden = true; $('#rvGuest').hidden = false;
  } else {
    msg.className = 'status no';
    msg.textContent = r.body.issues?.[0]?.message || r.body.error || 'Could not submit — try again.';
  }
});

/* ------------------------------------------------------------------ */
/* Contact us form                                                     */
/* ------------------------------------------------------------------ */
$('#contactForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const status = $('#contactStatus');
  const payload = {
    name: f.name.value.trim(),
    email: f.email.value.trim(),
    phone: f.phone.value.trim(),
    message: `[${f.subject.value}] ${f.message.value.trim()}`,
    source: 'contact'
  };
  if (payload.name.length < 2 || !payload.email.includes('@') || payload.message.length < 12) {
    status.className = 'status no';
    status.textContent = 'Please fill in your name, email and a short message.';
    return;
  }
  status.className = 'status'; status.textContent = 'Sending…';
  const r = await api('/api/enquiries', { method: 'POST', body: JSON.stringify(payload) });
  if (r.ok) {
    status.className = 'status ok';
    status.textContent = r.body.message;
    f.reset();
  } else {
    status.className = 'status no';
    status.textContent = r.body.issues?.map(i => `${i.field}: ${i.message}`).join(' · ') || r.body.error || 'Could not send — try WhatsApp instead.';
  }
});

$('#contactWaSend').addEventListener('click', () => {
  const f = $('#contactForm');
  const msg = [
    'Hi Jawad! Message from your website:',
    `Name: ${f.name.value.trim() || '—'}`,
    `Email: ${f.email.value.trim() || '—'}`,
    `Subject: ${f.subject.value}`,
    f.message.value.trim() ? `Note: ${f.message.value.trim()}` : ''
  ].filter(Boolean).join('\n');
  window.open(waLink(msg), '_blank', 'noopener');
});

/* ------------------------------------------------------------------ */
/* Chrome: theme, menu, reveal, lightbox, year, tracking                  */
/* ------------------------------------------------------------------ */
const savedTheme = localStorage.getItem('theme') || 'dark';
document.documentElement.dataset.theme = savedTheme;
$('.theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('theme', next);
});

const menuBtn = $('.menu');
menuBtn.addEventListener('click', () => {
  const open = $('#links').classList.toggle('open');
  menuBtn.setAttribute('aria-expanded', String(open));
});

const io = new IntersectionObserver(entries => {
  entries.filter(e => e.isIntersecting).forEach(e => e.target.classList.add('in'));
}, { threshold: 0.12 });
$$('.reveal').forEach(el => io.observe(el));

const lightbox = $('#lightbox');
function openLightbox(src) {
  lightbox.querySelector('img').src = src;
  lightbox.showModal();
}
lightbox.querySelector('.close').addEventListener('click', () => lightbox.close());
lightbox.addEventListener('click', e => { if (e.target === lightbox) lightbox.close(); });

$('#yr').textContent = new Date().getFullYear();

/* ------------------------------------------------------------------ */
/* Boot                                                                  */
/* ------------------------------------------------------------------ */
(async function init() {
  api('/api/track', { method: 'POST', body: JSON.stringify({ path: '/' }) }).catch(() => {});
  renderSessionNav();
  const [cfg, pkgs, albums, reviews, next] = await Promise.all([
    api('/api/config'), api('/api/packages'), api('/api/albums'), api('/api/reviews'), api('/api/availability/next')
  ]);
  state.config = cfg.body.config; state.packages = pkgs.body.packages || [];
  state.albums = albums.body.albums || [];
  state.next = next.body;

  applyConfig();
  renderPackages();
  renderPortfolio();
  renderQuotes(reviews.body.reviews || [], reviews.body.stats);
  renderFreeDates();

  const sel = $('#packageSelect');
  state.packages.forEach(p => {
    const o = document.createElement('option');
    o.value = p.id; o.textContent = `${p.name} — ${pkr(p.price_pkr)}`;
    sel.append(o);
  });

  const now = new Date();
  loadMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
})();

/* helpers */
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function pkr(n) { return '₨ ' + Number(n || 0).toLocaleString('en-PK'); }
function prettyDate(d) { return d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''; }
