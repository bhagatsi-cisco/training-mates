const ERRORS = {
  invalid_credentials: 'Wrong username or password.',
  too_many_attempts: 'Too many failed attempts. Try again in 15 minutes.',
  rate_limited: 'Too many requests. Please slow down.',
  slow_down: 'Easy there! Wait a moment before trying again.',
  unauthorized: 'Your session has ended. Please sign in again.',
  forbidden: 'You are not allowed to do that.',
  csrf_failed: 'Security check failed. Please reload the page.',
  bad_origin: 'Request blocked by security policy.',
  password_change_required: 'Please set a new password first.',
  wrong_current_password: 'Current password is incorrect.',
  password_unchanged: 'New password must be different from the current one.',
  password_contains_username: 'Password must not contain your username.',
  seat_taken: 'Someone just took that seat.',
  game_already_waiting: 'You already have a game waiting for an opponent.',
  game_not_waiting: 'That game is no longer waiting for a player.',
  game_not_active: 'That game is no longer active.',
  game_outdated: 'The board changed. Please try your move again.',
  not_your_turn: 'It is not your turn.',
  illegal_move: 'That move is not legal.',
  cannot_join_own_game: 'Another player must join your game.',
  cannot_end_game: 'You cannot end this game.',
  seat_change_disabled: 'Seat changes are currently disabled by the admin.',
  only_students_take_seats: 'Only students and admins can take seats.',
  chat_disabled: 'Chat is currently disabled by the admin.',
  dm_disabled: 'Direct messages are currently disabled.',
  not_seated: 'Take a seat to join a table chat.',
  username_taken: 'That username is already taken.',
  cannot_demote_or_disable_self: 'You cannot demote or disable your own account.',
  validation_error: 'Please check the highlighted values.',
  internal_error: 'Something went wrong on our side. Please try again.',
  network_error: 'Network error. Check your connection.',
};

export class ApiError extends Error {
  constructor(status, code, data) {
    super(ERRORS[code] || code || 'Request failed');
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

let csrfToken = null;
export const setCsrf = (t) => { csrfToken = t; };

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;
  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'network_error');
  }
  let data = null;
  try {
    data = await res.json();
  } catch { /* empty body */ }
  if (!res.ok) {
    const err = new ApiError(res.status, data?.error || 'internal_error', data);
    if (data?.details?.[0]?.message && data.error === 'validation_error') err.message = data.details[0].message;
    throw err;
  }
  return data;
}

/** Loads the current user (and CSRF token). Returns null when signed out. */
export async function loadMe() {
  try {
    const { user, csrfToken: t } = await api('/api/auth/me');
    setCsrf(t);
    return user;
  } catch (e) {
    if (e.status === 401) return null;
    throw e;
  }
}

export async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } finally {
    location.href = '/';
  }
}

export const homeFor = (user) => (user.role === 'admin' && user.onboarded ? '/admin' : '/classroom');
