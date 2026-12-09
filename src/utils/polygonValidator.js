/**
 * polygonValidator.js
 *
 * Checks whether a GPS point (lat, lon) is inside a polygon
 * defined by an ordered list of coordinates.
 *
 * Uses the Ray Casting algorithm — O(n), no library needed.
 *
 * Also exports a helper that checks whether the user is inside
 * the convex hull of the saved zone coordinates.
 */

/**
 * Ray-casting point-in-polygon test.
 *
 * @param {number} lat        user latitude
 * @param {number} lon        user longitude
 * @param {{latitude: number, longitude: number}[]} polygon
 * @returns {boolean}
 */
export function isPointInPolygon(lat, lon, polygon) {
  if (!polygon || polygon.length < 3) {
    return false;
  }
  let inside = false;
  const n = polygon.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i].longitude;
    const yi = polygon[i].latitude;
    const xj = polygon[j].longitude;
    const yj = polygon[j].latitude;
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Returns the centroid (geometric centre) of a polygon.
 *
 * @param {{latitude: number, longitude: number}[]} polygon
 * @returns {{latitude: number, longitude: number}}
 */
export function polygonCentroid(polygon) {
  const lat = polygon.reduce((s, p) => s + p.latitude,  0) / polygon.length;
  const lon = polygon.reduce((s, p) => s + p.longitude, 0) / polygon.length;
  return {latitude: lat, longitude: lon};
}

/**
 * Builds a GeoJSON-compatible FeatureCollection string for saving to JSON.
 *
 * @param {{latitude: number, longitude: number, address: string, index: number}[]} coords
 * @param {string} zoneName
 * @returns {string} JSON string
 */
export function buildZoneJSON(coords, zoneName) {
  const feature = {
    type: 'Feature',
    properties: {
      name: zoneName,
      coordinateCount: coords.length,
      createdAt: new Date().toISOString(),
    },
    geometry: {
      type: 'Polygon',
      // GeoJSON uses [longitude, latitude] order
      coordinates: [
        [
          ...coords.map(c => [c.longitude, c.latitude]),
          // Close the polygon by repeating the first point
          [coords[0].longitude, coords[0].latitude],
        ],
      ],
    },
  };

  const pinList = coords.map((c, i) => ({
    index: i + 1,
    latitude: c.latitude,
    longitude: c.longitude,
    address: c.address || 'Unknown address',
    addedAt: c.addedAt || new Date().toISOString(),
  }));

  return JSON.stringify(
    {
      zoneConfig: {
        name: zoneName,
        coordinateCount: coords.length,
        minimumRequired: 8,
        maximumAllowed: 20,
        createdAt: new Date().toISOString(),
      },
      coordinates: pinList,
      geoJSON: feature,
    },
    null,
    2,
  );
}
