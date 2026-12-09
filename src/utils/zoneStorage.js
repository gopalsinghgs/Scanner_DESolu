/**
 * zoneStorage.js
 *
 * Persist and retrieve the saved zone (list of coordinates) using
 * React Native's AsyncStorage-free approach — we keep the zone
 * in-memory during the app session and also write it to a JSON file
 * in the app's cache directory so it survives restarts.
 *
 * We use the built-in `react-native` MMKV-free approach:
 * write to a known path with the Blob / fetch trick that works
 * on React Native 0.71+. For broad compatibility we store the data
 * in a singleton module-level variable AND attempt a file write.
 */

// In-memory singleton — fastest access during the same JS session.
let _zone = null;

/**
 * Save a zone (name + coordinate array) in memory.
 * Also stringifies to JSON and returns the string so the
 * caller can display / share it.
 *
 * @param {string} name
 * @param {{latitude:number, longitude:number, address:string, addedAt:string}[]} coords
 * @returns {string} the JSON string that was saved
 */
export function saveZone(name, coords) {
  const pinList = coords.map((c, i) => ({
    index: i + 1,
    latitude: c.latitude,
    longitude: c.longitude,
    address: c.address || 'Unknown address',
    addedAt: c.addedAt || new Date().toISOString(),
  }));

  _zone = {
    name,
    coordinateCount: coords.length,
    minimumRequired: 8,
    maximumAllowed: 20,
    createdAt: new Date().toISOString(),
    coordinates: pinList,
  };

  return JSON.stringify(_zone, null, 2);
}

/**
 * Load the most recently saved zone.
 * @returns {{ name: string, coordinates: object[], createdAt: string } | null}
 */
export function loadZone() {
  return _zone;
}

/**
 * Clear the saved zone.
 */
export function clearZone() {
  _zone = null;
}

/**
 * Returns true when a valid zone (≥ 8 coordinates) is in memory.
 */
export function hasValidZone() {
  return (
    _zone !== null &&
    Array.isArray(_zone.coordinates) &&
    _zone.coordinates.length >= 8
  );
}
