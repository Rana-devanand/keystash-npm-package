'use strict';
const store = require('./store.js');

class KeystashError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'KeystashError';
    this.status = status;
  }
}

function detail(body, status) {
  if (body && typeof body === 'object') {
    if (Array.isArray(body.details) && body.details.length) {
      return body.details.map((d) => (typeof d === 'string' ? d : d.message || JSON.stringify(d))).join('; ');
    }
    if (body.error) return body.error;
  }
  return `The server answered ${status}`;
}

async function call(api, method, route, { token, body } = {}) {
  let response;
  try {
    response = await fetch(`${api}${route}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    throw new KeystashError(`Could not reach ${api}: ${error.cause?.code || error.message}`, 0);
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!response.ok && response.status !== 207) throw new KeystashError(detail(data, response.status), response.status);
  return data;
}

/** A signed-in client. Refreshes the stored token when it is about to expire or was rejected. */
function createClient({ api, creds }) {
  const state = { ...creds };
  const persist = () => store.save({ ...store.load(), api, ...state });

  async function refresh() {
    if (!state.refreshToken) throw new KeystashError('Not signed in. Run "keystash login".', 401);
    const next = await call(api, 'POST', '/auth/token/refresh', { body: { refreshToken: state.refreshToken } });
    Object.assign(state, next);
    persist();
  }

  async function request(method, route, body) {
    if (state.expiresAt && state.expiresAt * 1000 - Date.now() < 60_000) await refresh();
    try {
      return await call(api, method, route, { token: state.accessToken, body });
    } catch (error) {
      if (error.status !== 401 || !state.refreshToken) throw error;
      await refresh();
      return call(api, method, route, { token: state.accessToken, body });
    }
  }

  return {
    get: (route) => request('GET', route),
    post: (route, body) => request('POST', route, body),
    user: state.user,
  };
}

async function login(api, email, password) {
  return call(api, 'POST', '/auth/token', { body: { email, password } });
}

module.exports = { call, createClient, login, KeystashError };
