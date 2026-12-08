/**
 * qrParser.js
 *
 * Parse QR codes that contain:
 *   • A URL to open (required)
 *   • GPS coordinates (latitude, longitude, allowedRadius)
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SUPPORTED QR FORMATS
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * 1. JSON format (recommended):
 *    {
 *      "url": "https://example.com/page",
 *      "location": {
 *        "latitude": 28.6139,
 *        "longitude": 77.2090,
 *        "allowedRadius": 100,
 *        "name": "Restaurant Entrance"
 *      }
 *    }
 *
 * 2. URL with query params:
 *    https://example.com/page?lat=28.6139&lon=77.2090&radius=100&name=Restaurant
 *
 * 3. Plain URL (no location restriction):
 *    https://example.com/page
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * @param {string} qrValue — decoded QR string
 * @returns {{
 *   url: string,
 *   location: {latitude: number, longitude: number, allowedRadius: number, name: string} | null,
 *   format: 'json' | 'url-params' | 'plain-url'
 * } | null}
 */
export function parseQRCode(qrValue) {
  if (!qrValue || typeof qrValue !== 'string') {
    return null;
  }

  const trimmed = qrValue.trim();

  // ── 1. Try JSON format ─────────────────────────────────────────────────────
  if (trimmed.startsWith('{')) {
    try {
      const data = JSON.parse(trimmed);
      if (!data.url || typeof data.url !== 'string') {
        return null;
      }

      const loc = data.location;
      if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
        return {
          url: data.url,
          location: {
            latitude: loc.latitude,
            longitude: loc.longitude,
            allowedRadius: typeof loc.allowedRadius === 'number' ? loc.allowedRadius : 100,
            name: loc.name || 'QR Location',
          },
          format: 'json',
        };
      }

      // JSON with URL only (no location)
      return {url: data.url, location: null, format: 'json'};
    } catch {
      return null;
    }
  }

  // ── 2. Try URL format (with or without location params) ───────────────────
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const lat = parsed.searchParams.get('lat');
      const lon = parsed.searchParams.get('lon');
      const radius = parsed.searchParams.get('radius');
      const name = parsed.searchParams.get('name');

      if (lat && lon) {
        const latitude = parseFloat(lat);
        const longitude = parseFloat(lon);
        if (!isNaN(latitude) && !isNaN(longitude)) {
          return {
            url: trimmed,
            location: {
              latitude,
              longitude,
              allowedRadius: radius && !isNaN(parseFloat(radius)) ? parseFloat(radius) : 100,
              name: name || 'QR Location',
            },
            format: 'url-params',
          };
        }
      }

      // URL without location params
      return {url: trimmed, location: null, format: 'plain-url'};
    } catch {
      return null;
    }
  }

  // ── 3. Try bare domain → convert to https:// ──────────────────────────────
  if (/^[\w-]+(\.[\w-]+)+/.test(trimmed)) {
    return {url: `https://${trimmed}`, location: null, format: 'plain-url'};
  }

  return null;
}

/**
 * Generate sample QR codes for testing.
 */
export const SAMPLE_QR_CODES = {
  // JSON format with location
  restaurantJSON: JSON.stringify({
    url: 'https://restaurant-menu.example.com',
    location: {
      latitude: 28.6139,
      longitude: 77.2090,
      allowedRadius: 100,
      name: 'Restaurant Entrance',
    },
  }),

  // URL format with location params
  officeURL:
    'https://office-portal.example.com/checkin?lat=23.0225&lon=72.5714&radius=50&name=Office Reception',

  // Plain URL (no location restriction)
  plainURL: 'https://www.google.com',
};
