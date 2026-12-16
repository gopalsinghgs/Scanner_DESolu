/**
 * BackgroundGPS.js
 *
 * Starts a silent background GPS watch the moment the app opens.
 * The user NEVER sees any permission card — the system dialog fires once
 * on first launch; after that it is completely invisible.
 *
 * Usage
 * ─────
 *   import { startBackgroundGPS, stopBackgroundGPS, getLastKnownLocation }
 *     from './BackgroundGPS';
 *
 *   startBackgroundGPS();     // call in App.js useEffect on mount
 *   getLastKnownLocation();   // returns { latitude, longitude, accuracy } | null
 *   stopBackgroundGPS();      // call on app unmount (optional)
 */

import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from 'react-native-geolocation-service';

let _watchId   = null;
let _lastLoc   = null;
let _listeners = [];   // callbacks registered from outside

// ── Request permission silently (no step cards) ───────────────────────────────
async function ensurePermission() {
  if (Platform.OS === 'ios') {
    const s = await Geolocation.requestAuthorization('whenInUse');
    return s === 'granted' || s === 'restricted';
  }
  try {
    const already = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    );
    if (already) { return true; }
    const r = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title:          'Location Permission',
        message:        'Allow the app to verify your position when scanning QR codes.',
        buttonPositive: 'Allow',
        buttonNegative: 'Skip',
      },
    );
    return r === PermissionsAndroid.RESULTS.GRANTED;
  } catch { return false; }
}

// ── Start silent watch ─────────────────────────────────────────────────────────
export async function startBackgroundGPS() {
  if (_watchId !== null) { return; }   // already running

  const ok = await ensurePermission();
  if (!ok) { return; }

  _watchId = Geolocation.watchPosition(
    pos => {
      _lastLoc = {
        latitude:  pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy:  pos.coords.accuracy,
        timestamp: pos.timestamp,
      };
      _listeners.forEach(cb => { try { cb(_lastLoc); } catch {} });
    },
    () => {},    // errors are silent — GPS unavailable, no crash
    {
      enableHighAccuracy:  true,
      distanceFilter:      5,       // update every 5 m moved
      interval:            4000,    // Android: poll every 4 s
      fastestInterval:     2000,
      accuracy:            { android: 'high', ios: 'best' },
      forceRequestLocation: true,
      showLocationDialog:  true,
    },
  );
}

// ── Stop the watch ─────────────────────────────────────────────────────────────
export function stopBackgroundGPS() {
  if (_watchId !== null) {
    Geolocation.clearWatch(_watchId);
    _watchId = null;
  }
}

// ── Get last known position (synchronous, instant) ────────────────────────────
export function getLastKnownLocation() {
  return _lastLoc;
}

// ── Subscribe to location updates ─────────────────────────────────────────────
export function subscribeToGPS(callback) {
  _listeners.push(callback);
  return () => {
    _listeners = _listeners.filter(cb => cb !== callback);
  };
}
