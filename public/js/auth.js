/* auth.js — login & signup controller for /login */
'use strict';

const $ = (sel, root = document) => root.querySelector(sel);

/* Session helpers (shared contract with app.js / profile.js) */
const token = () => localStorage.getItem('jw_token');
const saveSession = (body) => {
  localStorage.setItem('jw_token', body.token);
  localStorage.setItem('jw_user', JSON.stringify(body.user));
};
const nextTarget = () => {
  const p = new URLSearchParams(location.search).get('next');
  return p && p.startsWith('/') ? p : '/profile';
};

/* Already signed in? Go straight to the profile. */
if (token() && new URLSearchParams(location.search).get('next') === null) {
  location.replace('/profile');
}

/* ---------- quotes rotation on the visual ---------- */
const QUOTES = [
  ['He photographed the day exactly as it felt — we cry happy tears every time we open the gallery.', 'Ayesha & Hamza · Lahore'],
  ['The same-day edit premiere made our whole hall gasp. Worth every rupee.', 'Zainab & Adeel · Karachi'],
  ['The gallery arrived early, and my mother cried at every page.', 'Sara & Bilal · Islamabad'],
  ['Calm, kind and always in the right place at the right time.', 'Maryam & Usman · Murree']
];
let qi = 0;
setInterval(() => {
  qi = (qi + 1) % QUOTES.length;
  const b = $('#authQuote'), c = $('#authCite');
  b.style.opacity = 0;
  setTimeout(() => {
    b.firstChild.textContent = QUOTES[qi][0];
    c.textContent = QUOTES[qi][1];
    b.style.transition = 'opacity .6s';
    b.style.opacity = 1;
  }, 400);
}, 6000);

/* ---------- tab switching ---------- */
const tabs = $('#authTabs');
function setMode(mode) {
  const signup = mode === 'signup';
  tabs.classList.toggle('signup', signup);
  $('#tabLogin').setAttribute('aria-selected', String(!signup));
  $('#tabSignup').setAttribute('aria-selected', String(signup));
  $('#loginForm').hidden = signup;
  $('#signupForm').hidden = !signup;
  $('#authTitle').textContent = signup ? 'Start your story' : 'Welcome back';
  $('#authSub').textContent = signup
    ? 'One account for your enquiry, your dates and your review.'
    : 'Log in to follow your enquiry, hold dates and write your review.';
  history.replaceState(null, '', signup ? '?mode=signup' : location.pathname);
}
$('#tabLogin').addEventListener('click', () => setMode('login'));
$('#tabSignup').addEventListener('click', () => setMode('signup'));
if (new URLSearchParams(location.search).get('mode') === 'signup') setMode('signup');

/* ---------- password peek + strength ---------- */
$$peeks();
function $$peeks() {
  document.querySelectorAll('[data-peek]').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.peek);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁';
    });
  });
}
function scorePass(v) {
  let s = 0;
  if (v.length >= 8) s++;
  if (v.length >= 12) s++;
  if (/[0-9]/.test(v) && /[a-zA-Z]/.test(v)) s++;
  if (/[^a-zA-Z0-9]/.test(v) || (/[a-z]/.test(v) && /[A-Z]/.test(v))) s++;
  return v.length === 0 ? 0 : Math.max(1, s);
}
$('#suPass').addEventListener('input', (e) => {
  $('#suMeter').dataset.score = scorePass(e.target.value);
});

/* ---------- API + error painting ---------- */
const api = async (path, body) => {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) };
};
function paintIssues(form, msgEl, result) {
  form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  const msg = result.body.issues?.map(i => `${i.field}: ${i.message}`).join(' · ')
    || result.body.error || 'Something went wrong — please try again.';
  msgEl.textContent = msg;
  msgEl.className = 'auth-msg no';
  (result.body.issues || []).forEach(i => {
    const el = form.querySelector(`[name="${i.field}"]`);
    if (el) el.setAttribute('aria-invalid', 'true');
  });
}

/* ---------- submit: login ---------- */
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#liMsg');
  msg.textContent = 'Signing you in…'; msg.className = 'auth-msg';
  const r = await api('/api/auth/login', {
    username: $('#liUser').value.trim(),
    password: $('#liPass').value
  });
  if (r.ok) {
    saveSession(r.body);
    msg.textContent = 'Welcome! Taking you to your profile…';
    msg.className = 'auth-msg ok';
    setTimeout(() => location.href = nextTarget(), 450);
  } else {
    paintIssues($('#loginForm'), msg, r);
  }
});

/* ---------- submit: signup ---------- */
$('#signupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#suMsg');
  msg.textContent = 'Creating your account…'; msg.className = 'auth-msg';
  const r = await api('/api/auth/register', {
    full_name: $('#suName').value.trim() || undefined,
    username: $('#suUser').value.trim(),
    email: $('#suEmail').value.trim(),
    password: $('#suPass').value
  });
  if (r.ok) {
    saveSession(r.body);
    msg.textContent = 'Account created — welcome to the studio!';
    msg.className = 'auth-msg ok';
    setTimeout(() => location.href = nextTarget(), 550);
  } else {
    paintIssues($('#signupForm'), msg, r);
  }
});

/* theme is carried across pages */
document.documentElement.dataset.theme = localStorage.getItem('theme') || 'dark';
