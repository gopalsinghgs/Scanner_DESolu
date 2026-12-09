/**
 * location.js
 *
 * Shared, high-accuracy location utilities built on `react-native-geolocation-service`.
 *
 * Why this library (vs @react-native-community/geolocation):
 *   • `requestAuthorization()`          — proper one-time permission flow (iOS + Android)
 *   • `enableHighAccuracy` + `accuracy` — fused/Best provider, most precise fix available
 *   • `forceRequestLocation`            — forces a FRESH Android location (no stale cache)
 *   • `showLocationDialog`              — prompts the user to enable GPS if it is off
 *   • `position.mocked`                 — Android mock/fake-GPS detection
 *   • `SETTINGS_NOT_SATISFIED` error    — lets us detect "location services are disabled"
 *
 * Exports:
 *   LOCATION_CONFIG        — tuning constants
 *   requestLocationPermission() → 'granted' | 'denied' | 'disabled'
 *   getCurrentPositionOnce()    → Promise<GeoPosition>
 *   getAccurateLocation()       → Promise<{position, warning}|null>  (retry loop, keeps BEST fix)
 *   validateLocation()          → {status:'SUCCESS'|'OUTSIDE'|'UNCERTAIN'|'RETRY', message}
 *   geoErrorMessage(error)      → friendly message for a Geolocation error
 */

import {PermissionsAndroid, Platform} from 'react-native';
import Geolocation, {PositionError} from 'react-native-geolocation-service';
import {haversineDistance} from './haversine';
import {googleReverseGeocode} from '../config/googleApi';

// Re-export geocode so callers use Google when key is set, Nominatim as fallback
export {googleReverseGeocode as reverseGeocode};

// ── Tuning constants (adjust after real-device testing) ───────────────────────
export const LOCATION_CONFIG = {
  // Passed straight to Geolocation.getCurrentPosition / watchPosition
  enableHighAccuracy: true, // use GPS, not network-only
  timeout: 20000, // give the device up to 20 s for a fix
  maximumAge: 0, // never accept a cached position
  forceRequestLocation: true, // Android: request a fresh location
  showLocationDialog: true, // Android: prompt user to enable GPS if off
  accuracy: {android: 'high', ios: 'best'}, // most precise provider

  // Validation tuning
  maxAcceptableAccuracy: 30, // metres — reject/ retry readings worse than this
  retryAttempts: 3, // how many times to re-try for an accurate fix
  retryDelay: 2000, // ms between attempts
};

// ── Friendly messages for geolocation errors ──────────────────────────────────
export function geoErrorMessage(error) {
  const code = error?.code;
  switch (code) {
    case PositionError.PERMISSION_DENIED:
      return 'Location permission was denied. Enable it in Settings to continue.';
    case PositionError.POSITION_UNAVAILABLE:
      return 'Your location is currently unavailable. Move toward a window or open sky and try again.';
    case PositionError.TIMEOUT:
      return 'Getting your location took too long. Please try again.';
    case PositionError.PLAY_SERVICE_NOT_AVAILABLE:
      return 'Google Play Services is not available on this device, so GPS cannot be used.';
    case PositionError.SETTINGS_NOT_SATISFIED:
      return 'Location services (GPS) are turned off. Enable them in Settings.';
    default:
      return error?.message || 'Unknown location error.';
  }
}

/** True when the error means "GPS / location services are switched OFF". */
export function isLocationOff(error) {
  return error?.code === PositionError.SETTINGS_NOT_SATISFIED;
}

// ── Permission handling (asked ONCE — never re-prompts if already granted) ───
/**
 * Requests foreground location permission.
 *
 * Android: checks first; the system dialog is only shown if not yet decided.
 * iOS    : Geolocation.requestAuthorization('whenInUse') triggers the system
 *          prompt once; subsequent calls return the current status silently.
 *
 * @returns {'granted' | 'denied' | 'disabled'}
 */
export async function requestLocationPermission() {
  try {
    if (Platform.OS === 'android') {
      const already = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      if (already) {
        return 'granted';
      }
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        {
          title: 'Location Permission Required',
          message:
            'This scan mode uses your GPS position to confirm you are inside the allowed scan zone.',
          buttonPositive: 'Allow Location',
          buttonNegative: 'Deny',
        },
      );
      return result === PermissionsAndroid.RESULTS.GRANTED
        ? 'granted'
        : 'denied';
    }

    // iOS — react-native-geolocation-service's own authorization flow
    const status = await Geolocation.requestAuthorization('whenInUse');
    switch (status) {
      case 'granted':
      case 'restricted':
        return 'granted';
      case 'disabled':
        return 'disabled'; // location services off (user gets a prompt to enable)
      default:
        return 'denied';
    }
  } catch (e) {
    return 'denied';
  }
}

// ── Raw single position (promise-wrapped) ─────────────────────────────────────
/**
 * Gets one fresh GPS position. Rejects with the raw error object.
 *
 * @param {object} [overrides] extra Geolocation options
 * @returns {Promise<object>} GeoPosition — { coords: {latitude, longitude, accuracy}, mocked?, timestamp }
 */
export function getCurrentPositionOnce(overrides = {}) {
  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(
      position => resolve(position),
      error => reject(error),
      {
        ...LOCATION_CONFIG,
        ...overrides,
      },
    );
  });
}

// ── High-accuracy acquisition with retry ──────────────────────────────────────
/**
 * Tries up to LOCATION_CONFIG.retryAttempts times to obtain a position whose
 * reported accuracy is at least as good as maxAcceptableAccuracy metres.
 * Always keeps the BEST reading obtained, so if every attempt is imprecise
 * you still get the best available fix (with a `warning`).
 *
 * Also rejects mock (fake-GPS) locations on Android.
 *
 * @param {object} [options]
 * @param {number}  [options.maxAcceptableAccuracy]  default 30 m
 * @param {number}  [options.retryAttempts]           default 3
 * @param {number}  [options.retryDelay]              default 2000 ms
 * @param {function}[options.onAttempt]               called with (attempt, position|null, error|null)
 * @returns {Promise<{position: object, warning: string|null}|null>}
 *          null when no fix could be obtained at all (GPS off / timeout)
 */
export async function getAccurateLocation(options = {}) {
  const {
    maxAcceptableAccuracy = LOCATION_CONFIG.maxAcceptableAccuracy,
    retryAttempts = LOCATION_CONFIG.retryAttempts,
    retryDelay = LOCATION_CONFIG.retryDelay,
    onAttempt = () => {},
  } = options;

  let best = null; // best position seen so far
  let lastError = null;

  for (let attempt = 1; attempt <= retryAttempts; attempt++) {
    try {
      const position = await getCurrentPositionOnce();

      onAttempt(attempt, position, null);

      // ── Anti-spoofing: Android marks mock locations ──────────────────────
      if (position.mocked === true) {
        return {
          position,
          warning: 'MOCKED',
        };
      }

      const acc = position.coords.accuracy ?? Infinity;

      if (acc <= maxAcceptableAccuracy) {
        // Good enough — accept immediately
        return {position, warning: null};
      }

      // Too imprecise — remember it as fallback and retry
      if (!best || acc < (best.coords.accuracy ?? Infinity)) {
        best = position;
      }
    } catch (error) {
      lastError = error;
      onAttempt(attempt, null, error);

      // GPS turned off — no point retrying
      if (isLocationOff(error)) {
        throw error;
      }
    }

    if (attempt < retryAttempts) {
      await new Promise(r => setTimeout(r, retryDelay));
    }
  }

  if (best) {
    return {
      position: best,
      warning: `GPS accuracy is ~${Math.round(best.coords.accuracy)} m. ` +
        `For best results move outdoors and scan again.`,
    };
  }

  throw lastError || new Error('Unable to obtain a location fix.');
}

// ── 3-state zone validation (conservative, accuracy-aware) ────────────────────
/**
 * Decides whether the user is inside the allowed radius around a target,
 * taking GPS uncertainty into account.
 *
 *   SUCCESS   — distance + accuracy  ≤  radius  → definitely inside
 *   OUTSIDE   — distance − accuracy  >  radius  → definitely outside
 *   UNCERTAIN — near the boundary               → ask for another reading
 *   RETRY     — accuracy itself too poor        → ask for another reading
 *
 * @param {number} distance    metres from the target (Haversine)
 * @param {number} accuracy    reported GPS accuracy in metres
 * @param {number} allowedRadius
 * @returns {{status: 'SUCCESS'|'OUTSIDE'|'UNCERTAIN'|'RETRY', message: string}}
 */
export function validateLocation(distance, accuracy, allowedRadius) {
  const acc = accuracy ?? Infinity;
  const maxAcc = LOCATION_CONFIG.maxAcceptableAccuracy;

  if (acc > maxAcc * 2) {
    return {
      status: 'RETRY',
      message: `GPS accuracy is too low (~${Math.round(acc)} m). Please move toward a window or outdoors and scan again.`,
    };
  }

  if (distance + acc <= allowedRadius) {
    return {
      status: 'SUCCESS',
      message: 'You are within the allowed area.',
    };
  }

  if (distance - acc > allowedRadius) {
    return {
      status: 'OUTSIDE',
      message: 'You are outside the allowed scanning area.',
    };
  }

  return {
    status: 'UNCERTAIN',
    message: 'Your position is near the zone boundary. Please scan again for a better reading.',
  };
}

// Convenience re-export
export {haversineDistance};
