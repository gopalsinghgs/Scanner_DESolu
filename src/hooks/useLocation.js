/**
 * useLocation.js
 *
 * Custom hook that:
 * 1. Requests location permission at runtime (Android + iOS).
 * 2. Fetches the device's current GPS coordinates once on mount.
 * 3. Reverse-geocodes the coordinates to a human-readable city/country
 *    string using the free nominatim.openstreetmap.org API (no API key
 *    needed).
 *
 * Returns:
 *   {
 *     location: {
 *       latitude:  number,
 *       longitude: number,
 *       accuracy:  number,          // metres
 *       address:   string,          // "Ahmedabad, Gujarat, India"
 *     } | null,
 *     locationError: string | null, // human-readable error
 *     locationLoading: boolean,
 *   }
 */

import {useEffect, useState} from 'react';
import {PermissionsAndroid, Platform} from 'react-native';
import Geolocation from '@react-native-community/geolocation';

// ── Configure the native module once ─────────────────────────────────────────
Geolocation.setRNConfiguration({
  skipPermissionRequests: false,       // let the hook handle permissions
  authorizationLevel: 'whenInUse',     // iOS: only while the app is open
  locationProvider: 'auto',           // Android: best available provider
});

// ── Reverse-geocode using Nominatim ──────────────────────────────────────────
async function reverseGeocode(lat, lon) {
  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse` +
      `?format=json&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1`;

    const res = await fetch(url, {
      headers: {
        // Nominatim requires a descriptive User-Agent
        'User-Agent': 'QRScannerApp/1.0',
        'Accept-Language': 'en',
      },
    });

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    const a = data.address || {};

    // Build a short readable address: City, State, Country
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

// ── Hook ─────────────────────────────────────────────────────────────────────
export default function useLocation() {
  const [location, setLocation] = useState(null);
  const [locationError, setLocationError] = useState(null);
  const [locationLoading, setLocationLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      // ── 1. Request permission ─────────────────────────────────────────────
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title: 'Location Permission',
            message:
              'QR Scanner uses your location to record where each code was scanned.',
            buttonPositive: 'Allow',
            buttonNegative: 'Skip',
          },
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          if (!cancelled) {
            setLocationError('Location permission denied');
            setLocationLoading(false);
          }
          return;
        }
      }
      // iOS: Geolocation.getCurrentPosition will trigger the system prompt
      // automatically when skipPermissionRequests is false.

      // ── 2. Get coordinates ────────────────────────────────────────────────
      Geolocation.getCurrentPosition(
        async pos => {
          if (cancelled) {
            return;
          }
          const {latitude, longitude, accuracy} = pos.coords;

          // ── 3. Reverse-geocode ──────────────────────────────────────────
          const address = await reverseGeocode(latitude, longitude);

          if (!cancelled) {
            setLocation({latitude, longitude, accuracy, address});
            setLocationLoading(false);
          }
        },
        err => {
          if (!cancelled) {
            setLocationError(err.message || 'Could not get location');
            setLocationLoading(false);
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 60000, // accept a cached position up to 1 minute old
        },
      );
    }

    run();
    return () => {
      cancelled = true;
    };
  }, []);

  return {location, locationError, locationLoading};
}
