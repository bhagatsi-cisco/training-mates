import '../../shared/styles/base.css';
import './login.css';
import { api, loadMe, setCsrf, logout, homeFor } from '../../shared/api.js';
import { $ } from '../../shared/ui.js';

const loginForm = $('#loginForm');
const changeForm = $('#changeForm');
const errorEl = $('#error');
let currentUser = null;

const showError = (msg) => { errorEl.textContent = msg || ''; };

function showChange() {
  loginForm.hidden = true;
  changeForm.hidden = false;
  $('#currentPassword').focus();
}

function busy(form, on) {
  for (const b of form.querySelectorAll('button')) b.disabled = on;
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showError('');
  const username = $('#username').value.trim();
  const password = $('#password').value;
  if (!username || !password) return showError('Enter your username and password.');
  busy(loginForm, true);
  try {
    const { user, csrfToken } = await api('/api/auth/login', { method: 'POST', body: { username, password } });
    setCsrf(csrfToken);
    currentUser = user;
    if (user.mustChangePassword) {
      $('#currentPassword').value = password;
      showChange();
      $('#newPassword').focus();
    } else location.replace(homeFor(user));
  } catch (err) {
    showError(err.message);
  } finally {
    $('#password').value = '';
    busy(loginForm, false);
  }
});

function strength(p) {
  let s = 0;
  if (p.length >= 10) s++;
  if (p.length >= 14) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^A-Za-z0-9]/.test(p)) s++;
  return s;
}

$('#newPassword').addEventListener('input', (e) => {
  const s = strength(e.target.value);
  const bar = $('#meterBar');
  bar.style.width = `${(s / 5) * 100}%`;
  bar.dataset.level = s <= 2 ? 'weak' : s <= 3 ? 'ok' : 'strong';
});

changeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showError('');
  const currentPassword = $('#currentPassword').value;
  const newPassword = $('#newPassword').value;
  if (newPassword !== $('#confirmPassword').value) return showError('Passwords do not match.');
  if (newPassword.length < 10 || !/[a-z]/i.test(newPassword) || !/\d/.test(newPassword)) {
    return showError('Use at least 10 characters with letters and numbers.');
  }
  busy(changeForm, true);
  try {
    await api('/api/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
    location.replace(homeFor(currentUser));
  } catch (err) {
    showError(err.message);
  } finally {
    busy(changeForm, false);
  }
});

$('#cancelChange').addEventListener('click', () => logout());

try {
  currentUser = await loadMe();
  if (currentUser?.mustChangePassword) showChange();
  else if (currentUser) location.replace(homeFor(currentUser));
  else $('#username').focus();
} catch (err) {
  showError(err.message);
}
