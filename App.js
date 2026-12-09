/**
 * App.js
 *
 * Root component — manual screen state machine (no navigation library).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * COMPLETE FLOW
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *   splash  ──(3s)──► map
 *
 *   map  ──(Scan QR Code)──► location-scanner
 *
 *   location-scanner
 *     ├─ Step 1: camera permission card
 *     ├─ Step 2: location permission card
 *     ├─ Camera live + GPS active
 *     └─ QR scanned → cross-verify user GPS vs QR GPS (Google Distance Matrix)
 *           ✅ inside radius  → browser  (WebView opens QR's URL)
 *           ❌ outside radius → map      (shows "last scanned QR zone" card)
 *           plain text        → result
 *
 *   browser  ──(close)──► map
 *   result   ──(scan again)──► location-scanner  |  ──(back)──► map
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * lastScannedQR shape (passed to MapScreen so the map card updates):
 * {
 *   url:            string,
 *   locationName:   string,
 *   distanceText:   string,   e.g. "1.2 km"
 *   distanceSource: 'google'|'haversine',
 *   status:         'SUCCESS'|'OUTSIDE'|'UNCERTAIN'|'RETRY'|'MOCKED'|'GPS_ERROR',
 * }
 * ─────────────────────────────────────────────────────────────────────────────
 */

import React, {useCallback, useState} from 'react';
import {StatusBar} from 'react-native';

import SplashScreen          from './src/screens/SplashScreen';
import MapScreen             from './src/screens/MapScreen';
import LocationScannerScreen from './src/screens/LocationScannerScreen';
import WebViewScreen         from './src/screens/WebViewScreen';
import ResultScreen          from './src/screens/ResultScreen';

/** Normalise any bare value into a proper https:// URL, or null. */
const toURL = value => {
  const trimmed = (value || '').trim();
  if (!trimmed) {return null;}
  if (/^https?:\/\//i.test(trimmed)) {return trimmed;}
  if (/^[\w-]+(\.[\w-]+)+/.test(trimmed)) {return `https://${trimmed}`;}
  return null;
};

const App = () => {
  // ── Screen state ──────────────────────────────────────────────────────────
  // 'splash' | 'map' | 'location-scanner' | 'browser' | 'result'
  const [screen, setScreen] = useState('splash');

  // ── Shared data ───────────────────────────────────────────────────────────
  const [scannedValue,    setScannedValue]    = useState(null);
  const [scannedLocation, setScannedLocation] = useState(null);
  const [openURL,         setOpenURL]         = useState(null);
  const [userLocation,    setUserLocation]    = useState(null);

  /**
   * lastScannedQR — shown in the MapScreen "last scanned zone" card.
   * Updated after every scan attempt (success or failure).
   */
  const [lastScannedQR, setLastScannedQR] = useState(null);

  // ── Navigation helpers ────────────────────────────────────────────────────

  const handleSplashFinish = useCallback(() => {
    setScreen('map');
  }, []);

  const goToScanner = useCallback(() => {
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
    setScreen('location-scanner');
  }, []);

  const goToMap = useCallback(() => {
    setScreen('map');
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
  }, []);

  /**
   * Called by LocationScannerScreen when a QR scan attempt is finished.
   *
   * On SUCCESS the value is a URL — we navigate to the WebView.
   * On plain-text QR — we navigate to ResultScreen.
   *
   * We also save enough info to populate the MapScreen "last scan" card.
   *
   * @param {string}      value     decoded QR string / URL
   * @param {object|null} location  { latitude, longitude, accuracy, address }
   * @param {object}      [scanMeta] optional — { locationName, distanceText,
   *                                              distanceSource, status }
   */
  const handleScanned = useCallback(
    (value, location, scanMeta) => {
      setScannedValue(value);
      setScannedLocation(location || null);

      if (location) {
        setUserLocation(location);
      }

      // Update the MapScreen zone card
      if (scanMeta || value) {
        setLastScannedQR({
          url: toURL(value) || value,
          locationName: scanMeta?.locationName || 'QR Location',
          distanceText: scanMeta?.distanceText || null,
          distanceSource: scanMeta?.distanceSource || 'haversine',
          status: scanMeta?.status || 'SUCCESS',
        });
      }

      const url = toURL(value);
      if (url) {
        setOpenURL(url);
        setScreen('browser');
      } else {
        setScreen('result');
      }
    },
    [],
  );

  const openScannedAsLink = useCallback(() => {
    const url = toURL(scannedValue);
    if (url) {
      setOpenURL(url);
      setScreen('browser');
    }
  }, [scannedValue]);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#060614" />

      {screen === 'splash' && (
        <SplashScreen onFinish={handleSplashFinish} />
      )}

      {screen === 'map' && (
        <MapScreen
          onScanPress={goToScanner}
          userLocation={userLocation}
          lastScannedQR={lastScannedQR}
        />
      )}

      {screen === 'location-scanner' && (
        <LocationScannerScreen
          onScanned={handleScanned}
          onBack={goToMap}
        />
      )}

      {screen === 'browser' && openURL && (
        <WebViewScreen
          url={openURL}
          onClose={goToMap}
        />
      )}

      {screen === 'result' && (
        <ResultScreen
          value={scannedValue}
          location={scannedLocation}
          onOpenAsLink={openScannedAsLink}
          onScanAgain={goToScanner}
          onBack={goToMap}
        />
      )}
    </>
  );
};

export default App;
