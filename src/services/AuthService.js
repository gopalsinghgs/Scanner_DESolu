/**
 * AuthService.js
 *
 * Handles the login request + session persistence for the mobile app.
 *
 * FLOW
 * ────
 *  LoginScreen.submit()
 *    └─► performLogin(username, password)
 *          ├─► AUTH_CONFIG.LOGIN_API_URL set?  → real POST to the backend
 *          └─► otherwise                       → demo validation (see config)
 *    └─► saveSession(...)  → AsyncStorage, so the session survives restarts
 *
 *  App.js on mount → getSession() → if a session exists the user goes straight
 *  to the Map screen; otherwise the Login screen is shown first.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { AUTH_CONFIG, KEYS } from '../config/authConfig';

// ── Remember-me helpers ──────────────────────────────────────────────────────
export async function saveRememberedUsername(username) {
  try {
    if (username) {
      await AsyncStorage.setItem(KEYS.REMEMBER, username);
    } else {
      await AsyncStorage.removeItem(KEYS.REMEMBER);
    }
  } catch {}
}

export async function loadRememberedUsername() {
  try {
    return (await AsyncStorage.getItem(KEYS.REMEMBER)) || '';
  } catch {
    return '';
  }
}

// ── Session helpers ──────────────────────────────────────────────────────────
export async function saveSession(session) {
  try {
    await AsyncStorage.setItem(KEYS.SESSION, JSON.stringify(session));
  } catch {}
}

export async function getSession() {
  try {
    const raw = await AsyncStorage.getItem(KEYS.SESSION);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function clearSession() {
  try {
    await AsyncStorage.removeItem(KEYS.SESSION);
  } catch {}
}

// ── The actual login call ────────────────────────────────────────────────────
/**
 * Resolves with a session object:
 *   { token, username, displayName, loggedInAt }
 * Rejects with an Error whose message is safe to show in the UI.
 */
export async function performLogin(username, password) {
  const user = (username || '').trim();
  const pass = password || '';

  if (!user) {
    throw new Error('Please enter your Mobile / Employee ID.');
  }
  if (!pass) {
    throw new Error('Please enter your password.');
  }

  // ── Real backend mode ────────────────────────────────────────────────────
  if (AUTH_CONFIG.LOGIN_API_URL) {
    let response;
    try {
      response = await fetch(AUTH_CONFIG.LOGIN_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username: user, password: pass }),
      });
    } catch {
      throw new Error('Unable to reach the server. Check your connection and try again.');
    }

    let data = {};
    try { data = await response.json(); } catch {}

    if (!response.ok) {
      throw new Error(
        data?.message ||
        (response.status === 401
          ? 'Invalid credentials. Please try again.'
          : `Login failed (status ${response.status}).`),
      );
    }

    return {
      token: data.token || data.access_token || `sess_${Date.now()}`,
      username: user,
      displayName: data?.user?.name || user,
      loggedInAt: new Date().toISOString(),
    };
  }

  // ── Demo mode (no backend wired yet) ─────────────────────────────────────
  await new Promise(r => setTimeout(r, 700));   // small delay = feels real
  if (pass.length < AUTH_CONFIG.DEMO_MIN_PASSWORD) {
    throw new Error('Invalid credentials. Please try again.');
  }
  return {
    token: `demo_${Date.now()}`,
    username: user,
    displayName: user,
    loggedInAt: new Date().toISOString(),
  };
}
