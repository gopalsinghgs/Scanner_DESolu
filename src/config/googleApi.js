/**
 * googleApi.js
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * GOOGLE APIS USED IN THIS APP
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * 1. Maps Static API
 *    Renders a static map image (India map on MapScreen).
 *    Free tier: 100,000 map loads / month.
 *    Docs: https://developers.google.com/maps/documentation/maps-static
 *
 * 2. Geocoding API
 *    Converts GPS coordinates → readable address (reverse geocoding).
 *    Free tier: 40,000 requests / month.
 *    Docs: https://developers.google.com/maps/documentation/geocoding
 *
 * 3. Distance Matrix API  (straight-line / "as the crow flies")
 *    Computes the precise distance between user GPS and QR GPS coordinates.
 *    We use it to cross-verify: user location coordinates vs QR location coordinates.
 *    Free tier: 40,000 elements / month.
 *    Docs: https://developers.google.com/maps/documentation/distance-matrix
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * HOW TO GET YOUR FREE API KEY
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * 1. Go to: https://console.cloud.google.com/
 * 2. Create a new project (or select existing)
 * 3. Go to "APIs & Services" → "Library"
 * 4. Enable these three APIs:
 *      - Maps Static API
 *      - Geocoding API
 *      - Distance Matrix API
 * 5. Go to "APIs & Services" → "Credentials"
 * 6. Click "Create Credentials" → "API Key"
 * 7. Copy the key and paste it below as GOOGLE_API_KEY
 * 8. (Recommended) Restrict the key to only these 3 APIs and your app's
 *    Android package name / iOS bundle ID
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * IMPORTANT — REPLACE THE PLACEHOLDER BELOW WITH YOUR REAL KEY
 * ─────────────────────────────────────────────────────────────────────────────
 */

// ★ REPLACE THIS WITH YOUR GOOGLE CLOUD API KEY ★
export const GOOGLE_API_KEY = 'YOUR_GOOGLE_API_KEY_HERE';

// ─────────────────────────────────────────────────────────────────────────────
// API endpoint builders
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build the Google Maps Static API URL for India map.
 *
 * Shows India centered with key city markers.
 * Size: 600×600 (adjust as needed).
 *
 * @param {number} width   - desired image width in pixels
 * @param {number} height  - desired image height in pixels
 * @returns {string} full URL for the static map image
 */
export function buildIndiaMapUrl(width = 600, height = 600) {
  const base = 'https://maps.googleapis.com/maps/api/staticmap';
  const styles = [
    'feature:water|element:geometry|color:0x071020',
    'feature:landscape|element:geometry|color:0x0d1a2e',
    'feature:administrative.country|element:geometry.stroke|color:0x00C853|weight:1.5',
    'feature:road|visibility:off',
    'feature:poi|visibility:off',
    'feature:transit|visibility:off',
    'feature:administrative.locality|element:labels|visibility:simplified|color:0x7a9a7a',
  ].map(s => `style=${encodeURIComponent(s)}`).join('&');

  const markers = [
    'color:0x00C853|size:small|New+Delhi,India',
    'color:0x00C853|size:small|Mumbai,India',
    'color:0x00C853|size:small|Kolkata,India',
    'color:0x00C853|size:small|Chennai,India',
    'color:0x00C853|size:small|Bengaluru,India',
    'color:0x00C853|size:small|Hyderabad,India',
  ].map(m => `markers=${encodeURIComponent(m)}`).join('&');

  return (
    `${base}?center=20.5937,78.9629&zoom=4&size=${width}x${height}` +
    `&maptype=roadmap&${styles}&${markers}&key=${GOOGLE_API_KEY}`
  );
}

/**
 * Build the Google Maps Static API URL with the user's current location
 * and the QR code's registered location shown as markers.
 *
 * Used when showing the user where they are vs where the QR zone is.
 *
 * @param {number} userLat
 * @param {number} userLon
 * @param {number} qrLat
 * @param {number} qrLon
 * @param {number} width
 * @param {number} height
 * @returns {string}
 */
export function buildVerificationMapUrl(
  userLat,
  userLon,
  qrLat,
  qrLon,
  width = 400,
  height = 280,
) {
  const styles = [
    'feature:water|element:geometry|color:0x071020',
    'feature:landscape|element:geometry|color:0x0d1a2e',
    'feature:road|element:geometry|color:0x1a2a3a',
    'feature:poi|visibility:off',
    'feature:transit|visibility:off',
    'feature:administrative|element:labels|color:0x7a9a7a',
  ].map(s => `style=${encodeURIComponent(s)}`).join('&');

  // User marker: blue dot
  const userMarker = `markers=${encodeURIComponent(
    `color:0x2979FF|label:U|${userLat},${userLon}`,
  )}`;

  // QR zone marker: red dot
  const qrMarker = `markers=${encodeURIComponent(
    `color:0xFF5252|label:Q|${qrLat},${qrLon}`,
  )}`;

  // Auto-fit zoom to show both markers
  const path = `path=${encodeURIComponent(
    `color:0x00000000|weight:0|${userLat},${userLon}|${qrLat},${qrLon}`,
  )}`;

  return (
    `https://maps.googleapis.com/maps/api/staticmap?` +
    `size=${width}x${height}&maptype=roadmap&${styles}&${userMarker}&${qrMarker}&${path}&key=${GOOGLE_API_KEY}`
  );
}

/**
 * Google Geocoding API — reverse geocode (lat/lon → address string).
 *
 * Returns a human-readable address like "Connaught Place, New Delhi, India"
 * or null if the request fails.
 *
 * @param {number} latitude
 * @param {number} longitude
 * @returns {Promise<string|null>}
 */
export async function googleReverseGeocode(latitude, longitude) {
  if (!GOOGLE_API_KEY || GOOGLE_API_KEY === 'YOUR_GOOGLE_API_KEY_HERE') {
    // Fall back to Nominatim when no key is configured
    return nominatimReverseGeocode(latitude, longitude);
  }

  try {
    const url =
      `https://maps.googleapis.com/maps/api/geocode/json` +
      `?latlng=${latitude},${longitude}` +
      `&result_type=street_address|sublocality_level_1|sublocality|locality` +
      `&language=en` +
      `&key=${GOOGLE_API_KEY}`;

    const res = await fetch(url);
    if (!res.ok) {return null;}

    const data = await res.json();
    if (data.status !== 'OK' || !data.results?.length) {
      return null;
    }

    // Use the first result's formatted_address — full address, no truncation
    const full = data.results[0].formatted_address || '';
    return full || null;
  } catch {
    return nominatimReverseGeocode(latitude, longitude);
  }
}

/**
 * Google Distance Matrix API — straight-line distance between two coordinates.
 *
 * Returns distance in metres.
 * Falls back to Haversine formula if the API call fails or key is missing.
 *
 * WHY USE THIS OVER HAVERSINE:
 *   - Google Distance Matrix returns the precise distance using Google's
 *     road network data and accurate Earth model.
 *   - For the cross-verification use case (is user within N metres of QR?)
 *     both values are very close, but Google's value is authoritative.
 *   - If the API is unavailable, Haversine (pure JS) is used as fallback.
 *
 * @param {number} originLat       user's GPS latitude
 * @param {number} originLon       user's GPS longitude
 * @param {number} destLat         QR code's registered latitude
 * @param {number} destLon         QR code's registered longitude
 * @returns {Promise<{distanceMetres: number, source: 'google'|'haversine', distanceText: string}>}
 */
export async function googleDistanceBetween(
  originLat,
  originLon,
  destLat,
  destLon,
) {
  // Always compute Haversine as a reliable fallback
  const haversineMetres = haversineDistanceCalc(originLat, originLon, destLat, destLon);
  const haversineResult = {
    distanceMetres: haversineMetres,
    source: 'haversine',
    distanceText: formatDistance(haversineMetres),
  };

  if (!GOOGLE_API_KEY || GOOGLE_API_KEY === 'YOUR_GOOGLE_API_KEY_HERE') {
    return haversineResult;
  }

  try {
    const url =
      `https://maps.googleapis.com/maps/api/distancematrix/json` +
      `?origins=${originLat},${originLon}` +
      `&destinations=${destLat},${destLon}` +
      `&mode=walking` +          // walking gives straight-line-like distances for nearby points
      `&units=metric` +
      `&key=${GOOGLE_API_KEY}`;

    const res = await fetch(url);
    if (!res.ok) {return haversineResult;}

    const data = await res.json();

    if (
      data.status !== 'OK' ||
      data.rows?.[0]?.elements?.[0]?.status !== 'OK'
    ) {
      return haversineResult;
    }

    const element = data.rows[0].elements[0];
    return {
      distanceMetres: element.distance.value,
      source: 'google',
      distanceText: element.distance.text,
    };
  } catch {
    return haversineResult;
  }
}

// ── Internal helpers ──────────────────────────────────────────────────────────

/** Haversine formula — pure JS fallback, no API needed. */
function haversineDistanceCalc(lat1, lon1, lat2, lon2) {
  const R = 6_371_000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Format metres as "250 m" or "1.5 km". */
function formatDistance(metres) {
  if (metres >= 1000) {
    return `${(metres / 1000).toFixed(1)} km`;
  }
  return `${Math.round(metres)} m`;
}

/**
 * Nominatim reverse geocode — free fallback when no Google API key is set.
 * No API key required, but rate-limited to 1 req/second.
 * Returns the most complete address available — not just city/state.
 */
async function nominatimReverseGeocode(lat, lon) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
      {headers: {'User-Agent': 'QRScannerApp/1.0', 'Accept-Language': 'en'}},
    );
    if (!res.ok) {return null;}
    const data = await res.json();
    const a = data.address || {};

    // Build the most complete address possible — house number, road, area, city, state, pin, country
    const parts = [
      a.house_number && a.road
        ? `${a.house_number}, ${a.road}`
        : a.road || a.pedestrian || a.footway || a.path,
      a.neighbourhood || a.suburb || a.quarter,
      a.city_district,
      a.city || a.town || a.village || a.hamlet || a.county,
      a.state_district,
      a.state || a.region,
      a.postcode,
      a.country,
    ].filter(Boolean);

    return parts.length > 0 ? parts.join(', ') : data.display_name || null;
  } catch {
    return null;
  }
}
