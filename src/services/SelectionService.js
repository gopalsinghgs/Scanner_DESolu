/**
 * SelectionService.js
 *
 * Persists the user's selected map locations (the tap-to-select point set
 * used by MapScreen to draw the connecting lines / closed loop).
 *
 * WHY THIS EXISTS
 * ───────────────
 * MapScreen unmounts whenever the user goes to the QR scanner or the WebView
 * screen. Keeping the selection in AsyncStorage means the pins, the lines and
 * the closed loop are restored exactly as they were when the user comes back.
 *
 * SHAPE
 * ─────
 * { points: [{ latitude, longitude }], savedAt: ISO-string }
 *
 * The MINIMUM number of selectable points is 8 and the MAXIMUM is 20 —
 * those limits live in MapScreen (MIN_SELECTIONS / MAX_SELECTIONS) because
 * they are UI rules; this service just stores whatever it is given.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@selected_locations_v1';

/** Persist the current selection (pass [] to store an empty selection). */
export async function saveSelection(points) {
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ points, savedAt: new Date().toISOString() }),
    );
  } catch {}
}

/** Load the persisted selection — always returns an array (possibly empty). */
export async function loadSelection() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) { return []; }
    const data = JSON.parse(raw);
    const pts  = Array.isArray(data?.points) ? data.points : [];
    // Defensive: only keep well-formed numeric coordinates
    return pts.filter(
      p => typeof p?.latitude === 'number' && typeof p?.longitude === 'number',
    );
  } catch {
    return [];
  }
}

/** Forget the whole selection. */
export async function clearSelection() {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {}
}
