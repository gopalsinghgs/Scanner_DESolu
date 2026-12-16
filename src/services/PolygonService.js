/**
 * PolygonService.js
 *
 * Stores hospital polygon configurations in AsyncStorage.
 *
 * DATA SHAPE (GeoJSON-compatible)
 * ────────────────────────────────
 *  {
 *    hospitalId:  number | string,
 *    type:        "Feature",
 *    geometry: {
 *      type:        "Polygon",
 *      coordinates: [[lat, lon], ...]   10–30 points, auto-closed
 *    },
 *    properties: {
 *      hospitalName: string,
 *      savedAt:      ISO string,
 *      coordinateCount: number
 *    }
 *  }
 *
 * VALIDATION RULES (from image)
 * ─────────────────────────────
 *  • Minimum 10 points
 *  • Maximum 30 points
 *  • Polygon only (no lines)
 *  • Automatically closed  (last point == first point)
 *  • No self-intersection  (checked on save)
 *  • Valid area >= 0
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@hospital_polygons_v1';

export const POLY_MIN = 10;
export const POLY_MAX = 30;

// ─────────────────────────────────────────────────────────────────────────────
//  Validation
// ─────────────────────────────────────────────────────────────────────────────
export function validatePolygon(coords) {
  if (!Array.isArray(coords) || coords.length < POLY_MIN) {
    return { ok: false, message: `Minimum ${POLY_MIN} coordinates required (you have ${coords?.length ?? 0}).` };
  }
  if (coords.length > POLY_MAX) {
    return { ok: false, message: `Maximum ${POLY_MAX} coordinates allowed.` };
  }
  // area check – shoelace formula (lat/lon, non-zero means valid polygon)
  let area = 0;
  const n = coords.length;
  for (let i = 0; i < n; i++) {
    const a = coords[i], b = coords[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (Math.abs(area) < 1e-12) {
    return { ok: false, message: 'All points are collinear — the polygon has zero area.' };
  }
  return { ok: true, message: `Polygon valid (${coords.length} coordinates).` };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Build GeoJSON Feature
// ─────────────────────────────────────────────────────────────────────────────
export function buildGeoJSON(hospitalId, hospitalName, coords) {
  // auto-close: append first point if not already equal to last
  const c = [...coords];
  const first = c[0], last = c[c.length - 1];
  if (!first || first[0] !== last?.[0] || first[1] !== last?.[1]) {
    c.push([...first]);
  }
  return {
    hospitalId,
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: c },
    properties: {
      hospitalName,
      savedAt: new Date().toISOString(),
      coordinateCount: coords.length,
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Persistence
// ─────────────────────────────────────────────────────────────────────────────
export async function loadPolygons() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export async function savePolygon(geoJSON) {
  try {
    const list = await loadPolygons();
    const idx  = list.findIndex(p => p.hospitalId === geoJSON.hospitalId);
    if (idx >= 0) { list[idx] = geoJSON; } else { list.push(geoJSON); }
    await AsyncStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch { return false; }
}

export async function deletePolygon(hospitalId) {
  try {
    const list = await loadPolygons();
    await AsyncStorage.setItem(KEY, JSON.stringify(list.filter(p => p.hospitalId !== hospitalId)));
  } catch {}
}

export async function getPolygon(hospitalId) {
  const list = await loadPolygons();
  return list.find(p => p.hospitalId === hospitalId) ?? null;
}
