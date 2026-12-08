/**
 * useLocation.js
 *
 * Convenience hook around src/utils/location.js (react-native-geolocation-service).
 *
 * Requests permission once, then obtains a HIGH-ACCURACY GPS fix
 * (with retry + accuracy-threshold logic) and reverse-geocodes it.
 *
 * Returns:
 *   {
 *     location: { latitude, longitude, accuracy, address } | null,
 *     locationError: string | null,
 *     locationLoading: boolean,
 *     accuracyWarning: string | null,  // set when the best fix was still imprecise
 *   }
 */

import {useEffect, useState} from 'react';
import {
  getAccurateLocation,
  geoErrorMessage,
  requestLocationPermission,
} from '../utils/location';

async function reverseGeocode(lat, lon) {
  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse` +
      `?format=json&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1`;
    const res = await fetch(url, {
      headers: {'User-Agent': 'QRScannerApp/1.0', 'Accept-Language': 'en'},
    });
    if (!res.ok) {
      return null;
    }
    const data = await res.json();
    const a = data.address || {};
    const parts = [
      a.city || a.town || a.village || a.county || a.municipality,
      a.state,
      a.country,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : data.display_name || null;
  } catch {
    return null;
  }
}

export default function useLocation() {
  const [location, setLocation] = useState(null);
  const [locationError, setLocationError] = useState(null);
  const [accuracyWarning, setAccuracyWarning] = useState(null);
  const [locationLoading, setLocationLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      // 1 — permission (asked once)
      const perm = await requestLocationPermission();
      if (cancelled) {
        return;
      }
      if (perm !== 'granted') {
        setLocationError('Location permission denied');
        setLocationLoading(false);
        return;
      }

      // 2 — high-accuracy fix with retries
      try {
        const result = await getAccurateLocation();
        if (cancelled) {
          return;
        }

        if (result.warning === 'MOCKED') {
          setLocationError('Mock (fake) GPS location detected');
          setLocationLoading(false);
          return;
        }

        const {latitude, longitude, accuracy} = result.position.coords;
        setAccuracyWarning(result.warning);

        // 3 — readable address
        const address = await reverseGeocode(latitude, longitude);
        if (!cancelled) {
          setLocation({latitude, longitude, accuracy, address});
          setLocationLoading(false);
        }
      } catch (error) {
        if (!cancelled) {
          setLocationError(geoErrorMessage(error));
          setLocationLoading(false);
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, []);

  return {location, locationError, accuracyWarning, locationLoading};
}
