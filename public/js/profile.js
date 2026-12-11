/* profile.js — /profile controller: details, password, reviews, enquiries */
'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const token = () => localStorage.getItem('jw_token');
if (!token()) location.replace('/login?next=/profile');
document.documentElement.dataset.theme = localStorage.getItem('theme') || 'dark';

const authApi = async (path, opts = {}) => {
  const res = await fetch(path, {
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token() || ''}`
    },
    ...opts
  });
  const body = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (res.status === 401) { localStorage.removeItem('jw_token'); localStorage.removeItem('jw_user'); location.replace('/login?next=/profile'); }
  return { ok: res.ok, status: res.status, body };
};

/* ---------- helpers ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = (name) => (name || '?').split(/[\s&]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
const prettyDate = (d) => d ? new Date(d + ('T00:00:00Z')).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';

const STAR_NOTES = {
  1: 'We need to talk', 2: 'Not for us', 3: 'Good day', 4: 'Wonderful, honestly', 5: 'Love it — one of the best days of our lives'
};

/* ---------- profile hero + details ---------- */
async function loadProfile() {
  const r = await authApi('/api/auth/me');
  if (!r.ok) return;
  const u = r.body.user;

  $('#heroName').textContent = u.full_name || u.username;
  $('#heroUsername').textContent = u.username;
  $('#heroRole').textContent = u.role;
  $('#heroSince').textContent = prettyDate((u.created_at || '').slice(0, 10));

  const inner = $('#avatarInner');
  const av = (u.avatar || '').trim();
  if (/^(https?:\/\/|\/img\/)/.test(av)) {
    inner.innerHTML = `<img src="${esc(av)}" alt="Your avatar">`;
  } else if (av) {
    inner.textContent = av.slice(0, 3);
  } else {
    inner.textContent = initials(u.full_name || u.username);
  }

  const f = $('#detailsForm');
  f.full_name.value = u.full_name || '';
  f.email.value = u.email || '';
  f.phone.value = u.phone || '';
  f.partner_name.value = u.partner_name || '';
  f.wedding_date.value = u.wedding_date || '';
  f.avatar.value = av;
  f.bio.value = u.bio || '';

  $('#detailsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#detailsMsg');
    msg.textContent = 'Saving…'; msg.className = 'status';
    const r2 = await authApi('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({
        full_name: f.full_name.value.trim() || undefined,
        email: f.email.value.trim(),
        phone: f.phone.value.trim(),
        partner_name: f.partner_name.value.trim(),
        wedding_date: f.wedding_date.value || null,
        avatar: f.avatar.value.trim(),
        bio: f.bio.value.trim()
      })
    });
    if (r2.ok) {
      msg.textContent = r2.body.message || 'Saved.'; msg.className = 'status ok';
      loadProfile();
      loadOverview();
    } else {
      msg.textContent = r2.body.issues?.map(i => `${i.field}: ${i.message}`).join(' · ') || r2.body.error || 'Could not save.';
      msg.className = 'status no';
    }
  });
}

/* ---------- password ---------- */
$('#pwForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, msg = $('#pwMsg');
  msg.textContent = 'Updating…'; msg.className = 'status';
  const r = await authApi('/api/profile/password', {
    method: 'PUT',
    body: JSON.stringify({ current: f.current.value, next: f.next.value })
  });
  if (r.ok) { msg.textContent = r.body.message; msg.className = 'status ok'; f.reset(); $('#pwMeter').dataset.score = 0; }
  else { msg.textContent = r.body.issues?.[0]?.message || r.body.error; msg.className = 'status no'; }
});
$('#pwForm').addEventListener('input', (e) => {
  if (e.target.name === 'next') {
    let s = 0;
    const v = e.target.value;
    if (v.length >= 8) s++;
    if (/[0-9]/.test(v)) s++;
    if (/[a-zA-Z]/.test(v)) s++;
    if (/[^a-zA-Z0-9]/.test(v)) s++;
    $('#pwMeter').dataset.score = v.length === 0 ? 0 : Math.max(1, s);
  }
});

/* ---------- overview: enquiries + reviews ---------- */
const STATUS_CHIP = { new: 'new', read: 'read', replied: 'replied', archived: 'archived' };

async function loadOverview() {
  const r = await authApi('/api/profile/overview');
  if (!r.ok) return;
  const { enquiries, reviews } = r.body;

  const en = $('#myEnquiries');
  en.innerHTML = enquiries.length ? enquiries.map(enq => `
    <div class="tl-item">
      <h4>${esc(enq.name)} ${enq.event_date ? '· ' + prettyDate(enq.event_date) : ''}
        <span class="status-chip ${STATUS_CHIP[enq.status] || 'new'}">${esc(enq.status)}</span></h4>
      <p>${esc(enq.message || 'Website enquiry')}
      ${enq.package_name ? ' · ' + esc(enq.package_name) : ''} · via ${esc(enq.source)}</p>
      <p style="opacity:.7">sent ${esc(prettyDate((enq.created_at || '').slice(0, 10)))}</p>
    </div>`).join('')
    : '<p class="empty-note">No enquiries yet — <a href="/#contact" style="color:var(--gold)">send one from the contact form</a>.</p>';

  const rv = $('#myReviews');
  rv.innerHTML = reviews.length ? reviews.map(t => `
    <div class="tl-item">
      <h4>${'★'.repeat(t.rating)}${'☆'.repeat(5 - t.rating)}
        <span class="status-chip ${t.approved ? 'approved' : 'pending'}">${t.approved ? 'published' : 'awaiting approval'}</span></h4>
      <p>“${esc(t.quote)}”</p>
      <p style="opacity:.7">${esc(prettyDate((t.created_at || '').slice(0, 10)))}</p>
    </div>`).join('')
    : '<p class="empty-note">No reviews yet — the stars above are waiting.</p>';
}

/* ---------- review composer ---------- */
let picked = 5;
$('#starPick').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-v]');
  if (!btn) return;
  picked = Number(btn.dataset.v);
  $$('#starPick button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) <= picked));
  $('#starNote').textContent = STAR_NOTES[picked];
});
$('#reviewSend').addEventListener('click', async () => {
  const msg = $('#reviewMsg');
  const text = $('#reviewText').value.trim();
  if (text.length < 10) {
    msg.textContent = 'A few kind words first (10+ characters).'; msg.className = 'status no';
    return;
  }
  msg.textContent = 'Sending…'; msg.className = 'status';
  const r = await authApi('/api/reviews', {
    method: 'POST',
    body: JSON.stringify({ quote: text, rating: picked })
  });
  if (r.ok) {
    msg.textContent = r.body.message; msg.className = 'status ok';
    $('#reviewText').value = '';
    loadOverview();
  } else {
    msg.textContent = r.body.issues?.[0]?.message || r.body.error || 'Could not submit.';
    msg.className = 'status no';
  }
});

/* ---------- sign out ---------- */
$('#signOut').addEventListener('click', async () => {
  fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  localStorage.removeItem('jw_token');
  localStorage.removeItem('jw_user');
  location.href = '/';
});

loadProfile();
loadOverview();
