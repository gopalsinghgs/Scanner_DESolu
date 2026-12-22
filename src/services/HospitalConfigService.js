/**
 * HospitalConfigService.js
 *
 * Manages per-hospital verification flags and QR code tokens.
 *
 * REQUIREMENT: Two independent location-based restriction flags per hospital:
 *   qr_location_verification_enabled      — QR scan requires GPS check
 *   mobile_app_location_verification_enabled — login requires GPS check
 *
 * DATA SHAPE
 * ──────────
 * HospitalConfig {
 *   hospitalId:                       number | string
 *   hospitalName:                     string
 *   latitude:                         number          polygon centroid lat
 *   longitude:                        number          polygon centroid lon
 *   radius:                           number          metres — geofence radius
 *   qr_location_verification_enabled: boolean         default true
 *   mobile_app_location_verification_enabled: boolean  default true
 *   qrTokens:                         QRToken[]
 *   assignedUsers:                    string[]        usernames
 *   updatedAt:                        ISO string
 * }
 *
 * QRToken {
 *   id:          string    unique token  'qr_<hospitalId>_<random>'
 *   hospitalId:  number | string
 *   label:       string   display name  e.g. "Patient Feedback – OPD"
 *   url:         string   the URL embedded in the QR code
 *   createdAt:   ISO string
 *   active:      boolean
 * }
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadPolygons } from './PolygonService';

const KEY = '@hospital_config_v1';

// ─────────────────────────────────────────────────────────────────────────────
//  Defaults
// ─────────────────────────────────────────────────────────────────────────────
function makeDefaultConfig(hospitalId, hospitalName, lat, lon, radius) {
  return {
    hospitalId,
    hospitalName,
    latitude:  lat,
    longitude: lon,
    radius:    radius ?? 300,
    qr_location_verification_enabled:          true,
    mobile_app_location_verification_enabled:  true,
    qrTokens:      [],
    assignedUsers: [],
    updatedAt:     new Date().toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Persistence
// ─────────────────────────────────────────────────────────────────────────────
export async function loadAllConfigs() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export async function saveAllConfigs(configs) {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(configs)); } catch {}
}

// ─────────────────────────────────────────────────────────────────────────────
//  Get or create a config for a given hospital polygon
//  Automatically syncs with @hospital_polygons_v1 so the centroid/radius are
//  always derived from the latest drawn polygon.
// ─────────────────────────────────────────────────────────────────────────────
export async function getOrCreateConfig(hospitalId) {
  const configs = await loadAllConfigs();
  let cfg = configs.find(c => String(c.hospitalId) === String(hospitalId));
  if (cfg) { return cfg; }

  // Pull centroid from the saved polygon
  const polygons = await loadPolygons();
  const poly = polygons.find(p => String(p.hospitalId) === String(hospitalId));
  if (!poly) { return null; }

  const coords = poly.geometry?.coordinates || [];
  let lat = 0, lon = 0;
  if (coords.length) {
    coords.forEach(([la, lo]) => { lat += la; lon += lo; });
    lat /= coords.length;
    lon /= coords.length;
  }

  // Rough bounding-box radius
  let maxDist = 200;
  if (coords.length > 1) {
    for (const [la, lo] of coords) {
      const d = haversine(lat, lon, la, lo);
      if (d > maxDist) { maxDist = d; }
    }
  }

  cfg = makeDefaultConfig(
    hospitalId,
    poly.properties?.hospitalName || 'Hospital',
    lat, lon,
    Math.round(maxDist * 1.15), // add 15% buffer
  );
  configs.push(cfg);
  await saveAllConfigs(configs);
  return cfg;
}

export async function updateConfig(hospitalId, patch) {
  const configs = await loadAllConfigs();
  const idx = configs.findIndex(c => String(c.hospitalId) === String(hospitalId));
  if (idx < 0) { return null; }
  configs[idx] = { ...configs[idx], ...patch, updatedAt: new Date().toISOString() };
  await saveAllConfigs(configs);
  return configs[idx];
}

// ─────────────────────────────────────────────────────────────────────────────
//  User ↔ hospital assignment
// ─────────────────────────────────────────────────────────────────────────────
const USER_HOSPITAL_KEY = '@user_hospital_assignments_v1';

export async function assignUserToHospital(username, hospitalId) {
  try {
    const raw = await AsyncStorage.getItem(USER_HOSPITAL_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[username] = String(hospitalId);
    await AsyncStorage.setItem(USER_HOSPITAL_KEY, JSON.stringify(map));
  } catch {}
}

export async function getHospitalForUser(username) {
  try {
    const raw = await AsyncStorage.getItem(USER_HOSPITAL_KEY);
    const map = raw ? JSON.parse(raw) : {};
    const hospitalId = map[username];
    if (!hospitalId) { return null; }
    const configs = await loadAllConfigs();
    return configs.find(c => String(c.hospitalId) === hospitalId) ?? null;
  } catch { return null; }
}

export async function getAllUserAssignments() {
  try {
    const raw = await AsyncStorage.getItem(USER_HOSPITAL_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

// ─────────────────────────────────────────────────────────────────────────────
//  QR Token management
// ─────────────────────────────────────────────────────────────────────────────
export async function addQRToken(hospitalId, label, url) {
  const configs = await loadAllConfigs();
  const idx = configs.findIndex(c => String(c.hospitalId) === String(hospitalId));
  if (idx < 0) { return null; }

  const token = {
    id:         `qr_${hospitalId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    hospitalId: String(hospitalId),
    label:      label || 'QR Code',
    url:        url   || '',
    createdAt:  new Date().toISOString(),
    active:     true,
  };
  configs[idx].qrTokens = [...(configs[idx].qrTokens || []), token];
  configs[idx].updatedAt = new Date().toISOString();
  await saveAllConfigs(configs);
  return token;
}

export async function toggleQRToken(hospitalId, tokenId) {
  const configs = await loadAllConfigs();
  const idx = configs.findIndex(c => String(c.hospitalId) === String(hospitalId));
  if (idx < 0) { return; }
  configs[idx].qrTokens = (configs[idx].qrTokens || []).map(t =>
    t.id === tokenId ? { ...t, active: !t.active } : t,
  );
  configs[idx].updatedAt = new Date().toISOString();
  await saveAllConfigs(configs);
}

export async function deleteQRToken(hospitalId, tokenId) {
  const configs = await loadAllConfigs();
  const idx = configs.findIndex(c => String(c.hospitalId) === String(hospitalId));
  if (idx < 0) { return; }
  configs[idx].qrTokens = (configs[idx].qrTokens || []).filter(t => t.id !== tokenId);
  configs[idx].updatedAt = new Date().toISOString();
  await saveAllConfigs(configs);
}

/** Given a raw QR value, find the matching token and its hospital config. */
export async function resolveQRToken(rawQR) {
  if (!rawQR) { return null; }
  const configs = await loadAllConfigs();
  for (const cfg of configs) {
    for (const token of (cfg.qrTokens || [])) {
      if (!token.active) { continue; }
      if (rawQR === token.url || rawQR.includes(token.id)) {
        return { token, config: cfg };
      }
    }
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Haversine (local copy — no cross-import needed)
// ─────────────────────────────────────────────────────────────────────────────
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6_371_000;
  const r = d => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 +
            Math.cos(r(lat1)) * Math.cos(r(lat2)) *
            Math.sin(r(lon2 - lon1) / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
