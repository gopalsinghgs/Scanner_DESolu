/**
 * GeoVerificationService.js
 *
 * Single source of truth for ALL GPS-based location verification.
 *
 * REQUIREMENT (from spec):
 *   Two independent checks:
 *   1. Mobile app verification  — runs after login  (flag: mobile_app_location_verification_enabled)
 *   2. QR code verification     — runs on each scan (flag: qr_location_verification_enabled)
 *
 * VERIFICATION RESULT
 * ───────────────────
 * {
 *   status: 'INSIDE' | 'OUTSIDE' | 'GPS_DISABLED' | 'PERMISSION_DENIED' | 'NO_CONFIG',
 *   distance:    number,    metres from hospital centre
 *   radius:      number,    configured fence radius
 *   hospitalName: string,
 *   userLat:     number | null,
 *   userLon:     number | null,
 *   accuracy:    number | null,
 *   message:     string     human-readable verdict
 * }
 */

import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from 'react-native-geolocation-service';
import { getLastKnownLocation } from './BackgroundGPS';

// ─────────────────────────────────────────────────────────────────────────────
//  Haversine distance  (metres)
// ─────────────────────────────────────────────────────────────────────────────
export function haversineMetres(lat1, lon1, lat2, lon2) {
  const R = 6_371_000;
  const toRad = d => (d * Math.PI) / 180;
  const a =
    Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(metres) {
  if (metres >= 1000) { return `${(metres / 1000).toFixed(1)} km`; }
  return `${Math.round(metres)} m`;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Request location permission (shown once — no repeated dialogs)
// ─────────────────────────────────────────────────────────────────────────────
export async function requestLocationPermission() {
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
        title:   'Location Permission Required',
        message: 'The app needs your location to verify you are at the hospital.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      },
    );
    return r === PermissionsAndroid.RESULTS.GRANTED;
  } catch { return false; }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Get current GPS position (one-shot)
//  Returns { latitude, longitude, accuracy } | null
// ─────────────────────────────────────────────────────────────────────────────
export function getCurrentPosition(timeoutMs = 15000) {
  return new Promise(resolve => {
    Geolocation.getCurrentPosition(
      pos => resolve({
        latitude:  pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy:  pos.coords.accuracy,
        timestamp: pos.timestamp,
      }),
      () => resolve(null),
      {
        enableHighAccuracy:  true,
        timeout:             timeoutMs,
        maximumAge:          8000,
        forceRequestLocation: true,
        showLocationDialog:  true,
      },
    );
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Core verification function
//
//  config: { latitude, longitude, radius, hospitalName,
//            qr_location_verification_enabled,
//            mobile_app_location_verification_enabled }
//  mode:  'mobile_app' | 'qr_scan'
// ─────────────────────────────────────────────────────────────────────────────
export async function verifyLocation(config, mode = 'qr_scan') {
  if (!config) {
    return {
      status:       'NO_CONFIG',
      distance:     0,
      radius:       0,
      hospitalName: 'Unknown',
      userLat:      null,
      userLon:      null,
      accuracy:     null,
      message:      'No hospital configuration found for this user.',
    };
  }

  const flagKey = mode === 'mobile_app'
    ? 'mobile_app_location_verification_enabled'
    : 'qr_location_verification_enabled';

  // If this check is disabled by admin, always pass
  if (config[flagKey] === false) {
    return {
      status:       'INSIDE',
      distance:     0,
      radius:       config.radius,
      hospitalName: config.hospitalName,
      userLat:      null,
      userLon:      null,
      accuracy:     null,
      message:      'Location verification is disabled for this hospital.',
    };
  }

  // Request permission
  const hasPermission = await requestLocationPermission();
  if (!hasPermission) {
    return {
      status:       'PERMISSION_DENIED',
      distance:     0,
      radius:       config.radius,
      hospitalName: config.hospitalName,
      userLat:      null,
      userLon:      null,
      accuracy:     null,
      message:      'Location permission is required. Please allow location access in your device settings.',
    };
  }

  // Get GPS fix — try one-shot first, fall back to last known
  let loc = await getCurrentPosition(12000);
  if (!loc) {
    loc = getLastKnownLocation();
  }

  if (!loc) {
    return {
      status:       'GPS_DISABLED',
      distance:     0,
      radius:       config.radius,
      hospitalName: config.hospitalName,
      userLat:      null,
      userLon:      null,
      accuracy:     null,
      message:      'Your device location is disabled. Please enable location services to continue.',
    };
  }

  const distance = Math.round(
    haversineMetres(loc.latitude, loc.longitude, config.latitude, config.longitude),
  );
  const isInside = distance <= config.radius;

  return {
    status:       isInside ? 'INSIDE' : 'OUTSIDE',
    distance,
    radius:       config.radius,
    hospitalName: config.hospitalName,
    userLat:      loc.latitude,
    userLon:      loc.longitude,
    accuracy:     Math.round(loc.accuracy ?? 99),
    message: isInside
      ? `You are within ${config.hospitalName}. Access granted.`
      : `You are ${formatDistance(distance)} away from ${config.hospitalName}. ` +
        `You are not within the permitted geographical area of your assigned hospital. ` +
        `Please enter the hospital premises to continue.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Quick check: is user inside a given polygon (array of [lat,lon] pairs)?
//  Ray-casting algorithm — same as AdminService.isInsidePolygon
// ─────────────────────────────────────────────────────────────────────────────
export function isPointInPolygon(lat, lon, coordsArray) {
  // coordsArray = [[lat,lon], [lat,lon], ...]
  let inside = false;
  const n = coordsArray.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = coordsArray[i];
    const [xj, yj] = coordsArray[j];
    const intersect =
      yi > lon !== yj > lon &&
      lat < ((xj - xi) * (lon - yi)) / (yj - yi) + xi;
    if (intersect) { inside = !inside; }
  }
  return inside;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Verify against a saved polygon boundary (more accurate than radius)
// ─────────────────────────────────────────────────────────────────────────────
export async function verifyLocationAgainstPolygon(polygonCoords, hospitalName, flagEnabled) {
  if (!flagEnabled) {
    return {
      status: 'INSIDE', distance: 0, radius: 0,
      hospitalName, userLat: null, userLon: null, accuracy: null,
      message: 'Location verification is disabled.',
    };
  }

  const hasPermission = await requestLocationPermission();
  if (!hasPermission) {
    return {
      status: 'PERMISSION_DENIED', distance: 0, radius: 0,
      hospitalName, userLat: null, userLon: null, accuracy: null,
      message: 'Location permission is required.',
    };
  }

  let loc = await getCurrentPosition(12000);
  if (!loc) { loc = getLastKnownLocation(); }
  if (!loc) {
    return {
      status: 'GPS_DISABLED', distance: 0, radius: 0,
      hospitalName, userLat: null, userLon: null, accuracy: null,
      message: 'Your device location is disabled. Please enable location services to continue.',
    };
  }

  // Compute centroid from polygon
  let cLat = 0, cLon = 0;
  polygonCoords.forEach(([la, lo]) => { cLat += la; cLon += lo; });
  cLat /= polygonCoords.length;
  cLon /= polygonCoords.length;

  const distance = Math.round(haversineMetres(loc.latitude, loc.longitude, cLat, cLon));
  const inside   = isPointInPolygon(loc.latitude, loc.longitude, polygonCoords);

  return {
    status:       inside ? 'INSIDE' : 'OUTSIDE',
    distance,
    radius:       0,
    hospitalName,
    userLat:      loc.latitude,
    userLon:      loc.longitude,
    accuracy:     Math.round(loc.accuracy ?? 99),
    message: inside
      ? `You are within ${hospitalName}. Access granted.`
      : `You are ${formatDistance(distance)} from ${hospitalName}. ` +
        `You are not within the permitted geographical area of your assigned hospital. ` +
        `Please enter the hospital premises to continue.`,
  };
}
