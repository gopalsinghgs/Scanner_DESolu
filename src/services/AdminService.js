/**
 * AdminService.js
 *
 * Simulated admin backend.
 * In production, replace fetch() calls with your real API endpoints.
 *
 * DATA MODEL
 * ──────────
 * Zone {
 *   id:            string          unique zone identifier
 *   name:          string          display name  e.g. "Apollo Hospital, Delhi"
 *   latitude:      number          centre-point latitude
 *   longitude:     number          centre-point longitude
 *   radius:        number          allowed radius in metres (geo-fence boundary)
 *   hexVertices:   Array<{lat,lon}>  optional hexagonal polygon vertices
 *                                  (auto-generated from centre + radius if absent)
 *   qrUrl:         string          URL that opens when user is inside the zone
 *   active:        boolean         admin can toggle zones on/off
 *   createdAt:     string          ISO date string
 * }
 *
 * HOW TO CONNECT A REAL BACKEND
 * ──────────────────────────────
 * 1. Replace MOCK_ZONES with  await fetch('https://your-api.com/zones').json()
 * 2. The rest of the app needs no changes.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@admin_zones_v1';

// ─────────────────────────────────────────────────────────────────────────────
//  Default zones (acts as "data seeded by backend")
//  Admin can add / edit / delete / toggle these from AdminScreen.
// ─────────────────────────────────────────────────────────────────────────────
const DEFAULT_ZONES = [
  {
    id:        'zone_apollo_delhi',
    name:      'Apollo Hospital – Delhi',
    latitude:  28.5591,
    longitude: 77.2070,
    radius:    200,
    qrUrl:     'https://www.apollohospitals.com',
    active:    true,
    createdAt: new Date().toISOString(),
  },
  {
    id:        'zone_aiims_delhi',
    name:      'AIIMS – New Delhi',
    latitude:  28.5672,
    longitude: 77.2100,
    radius:    300,
    qrUrl:     'https://www.aiims.edu',
    active:    true,
    createdAt: new Date().toISOString(),
  },
  {
    id:        'zone_max_saket',
    name:      'Max Hospital – Saket',
    latitude:  28.5248,
    longitude: 77.2167,
    radius:    150,
    qrUrl:     'https://www.maxhealthcare.in',
    active:    true,
    createdAt: new Date().toISOString(),
  },
  {
    id:        'zone_fortis_gurgaon',
    name:      'Fortis Hospital – Gurgaon',
    latitude:  28.4595,
    longitude: 77.0266,
    radius:    250,
    qrUrl:     'https://www.fortishealthcare.com',
    active:    false,
    createdAt: new Date().toISOString(),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  Hexagonal polygon generator
//  Creates 6 vertices around a centre point at the given radius.
//  Used for geo-fence boundary display on the map.
// ─────────────────────────────────────────────────────────────────────────────
export function generateHexVertices(lat, lon, radiusMetres) {
  const vertices = [];
  const earthR   = 6_371_000;
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6;   // 0°, 60°, 120° … (flat-top)
    const dLat  = (radiusMetres / earthR) * Math.cos(angle) * (180 / Math.PI);
    const dLon  = (radiusMetres / earthR) * Math.sin(angle) *
                  (180 / Math.PI) / Math.cos((lat * Math.PI) / 180);
    vertices.push({ lat: lat + dLat, lon: lon + dLon });
  }
  vertices.push(vertices[0]);   // close the polygon
  return vertices;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Point-in-polygon  (ray-casting, works for hex or any polygon)
// ─────────────────────────────────────────────────────────────────────────────
export function isInsidePolygon(lat, lon, vertices) {
  let inside = false;
  const n = vertices.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = vertices[i].lat, yi = vertices[i].lon;
    const xj = vertices[j].lat, yj = vertices[j].lon;
    const intersect =
      yi > lon !== yj > lon &&
      lat < ((xj - xi) * (lon - yi)) / (yj - yi) + xi;
    if (intersect) { inside = !inside; }
  }
  return inside;
}

// ─────────────────────────────────────────────────────────────────────────────
//  CRUD helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Load all zones (from storage, seeding defaults on first run). */
export async function loadZones() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) { return JSON.parse(raw); }
    // First launch — seed defaults
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_ZONES));
    return DEFAULT_ZONES;
  } catch {
    return DEFAULT_ZONES;
  }
}

/** Save all zones. */
export async function saveZones(zones) {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(zones));
  } catch {}
}

/** Add a new zone. */
export async function addZone(zone) {
  const zones = await loadZones();
  const newZone = {
    ...zone,
    id:        `zone_${Date.now()}`,
    createdAt: new Date().toISOString(),
    active:    true,
  };
  zones.push(newZone);
  await saveZones(zones);
  return newZone;
}

/** Update an existing zone by id. */
export async function updateZone(id, patch) {
  const zones = await loadZones();
  const idx   = zones.findIndex(z => z.id === id);
  if (idx === -1) { return null; }
  zones[idx] = { ...zones[idx], ...patch };
  await saveZones(zones);
  return zones[idx];
}

/** Toggle active/inactive. */
export async function toggleZone(id) {
  const zones = await loadZones();
  const idx   = zones.findIndex(z => z.id === id);
  if (idx === -1) { return; }
  zones[idx].active = !zones[idx].active;
  await saveZones(zones);
  return zones[idx];
}

/** Delete a zone. */
export async function deleteZone(id) {
  const zones = await loadZones();
  const updated = zones.filter(z => z.id !== id);
  await saveZones(updated);
}

/**
 * Find the best matching active zone for a scanned QR URL.
 * Matches if the zone's qrUrl is a prefix/substring of the scanned URL,
 * OR if the user's current GPS is within the zone radius.
 */
export async function findMatchingZone(scannedUrl, userLat, userLon) {
  const zones = await loadZones();
  const active = zones.filter(z => z.active);

  // 1. URL match first (admin-configured URL for this zone)
  for (const z of active) {
    if (scannedUrl && z.qrUrl && scannedUrl.includes(new URL(z.qrUrl).hostname)) {
      return z;
    }
  }

  // 2. Fallback: nearest zone within any radius
  if (userLat != null && userLon != null) {
    for (const z of active) {
      const dist = haversineDist(userLat, userLon, z.latitude, z.longitude);
      if (dist <= z.radius) { return z; }
    }
  }

  return null;
}

function haversineDist(lat1, lon1, lat2, lon2) {
  const R   = 6_371_000;
  const rad = d => (d * Math.PI) / 180;
  const a   = Math.sin(rad(lat2 - lat1) / 2) ** 2 +
              Math.cos(rad(lat1)) * Math.cos(rad(lat2)) *
              Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
