/**
 * App.js
 *
 * Root component — manual screen state machine (no navigation library).
 *
 * Screens / flow:
 *
 *   home
 *     ├─ "Scan QR Code"          → scanner          (camera only)
 *     └─ "Scan QR by Location"   → location-scanner (camera + GPS radius)
 *
 *   scanner / location-scanner
 *     └─ QR scanned (value + location)
 *           ├─ value looks like a URL   → browser
 *           └─ plain text              → result
 *
 *   browser   → close → home
 *   result    → scan again → scanner  |  open as link → browser  |  back → home
 */

import React, {useCallback, useState} from 'react';
import {StatusBar} from 'react-native';

import HomeScreen          from './src/screens/HomeScreen';
import ScannerScreen       from './src/screens/ScannerScreen';
import LocationScannerScreen from './src/screens/LocationScannerScreen';
import WebViewScreen       from './src/screens/WebViewScreen';
import ResultScreen        from './src/screens/ResultScreen';

/** Normalise any bare value into a proper https:// URL, or return null. */
const toURL = value => {
  const trimmed = (value || '').trim();
  if (!trimmed) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^[\w-]+(\.[\w-]+)+/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
};

const App = () => {
  // 'home' | 'scanner' | 'location-scanner' | 'browser' | 'result'
  const [screen, setScreen] = useState('home');
  const [scannedValue,    setScannedValue]    = useState(null);
  const [scannedLocation, setScannedLocation] = useState(null);
  const [openURL,         setOpenURL]         = useState(null);

  // ── navigation helpers ────────────────────────────────────────────────────

  const goHome = useCallback(() => {
    setScreen('home');
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
  }, []);

  /** Plain QR scan — no location restriction */
  const startScan = useCallback(() => {
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
    setScreen('scanner');
  }, []);

  /** Location-based QR scan — camera unlocks only when inside the allowed radius */
  const startLocationScan = useCallback(() => {
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
    setScreen('location-scanner');
  }, []);

  /**
   * Called by both ScannerScreen and LocationScannerScreen when a QR code
   * has been successfully decoded.
   *
   * @param {string}      value    decoded QR string
   * @param {object|null} location { latitude, longitude, accuracy, address }
   */
  const handleScanned = useCallback((value, location) => {
    setScannedValue(value);
    setScannedLocation(location || null);

    const url = toURL(value);
    if (url) {
      setOpenURL(url);
      setScreen('browser');
    } else {
      setScreen('result');
    }
  }, []);

  /** From ResultScreen: treat the raw text as a URL and open it in the browser */
  const openScannedAsLink = useCallback(() => {
    const url = toURL(scannedValue);
    if (url) {
      setOpenURL(url);
      setScreen('browser');
    }
  }, [scannedValue]);

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#0d0d18" />

      {screen === 'home' && (
        <HomeScreen
          onStartScan={startScan}
          onStartLocationScan={startLocationScan}
        />
      )}

      {screen === 'scanner' && (
        <ScannerScreen
          onScanned={handleScanned}
          onBack={goHome}
        />
      )}

      {screen === 'location-scanner' && (
        <LocationScannerScreen
          onScanned={handleScanned}
          onBack={goHome}
        />
      )}

      {screen === 'browser' && openURL && (
        <WebViewScreen
          url={openURL}
          onClose={goHome}
        />
      )}

      {screen === 'result' && (
        <ResultScreen
          value={scannedValue}
          location={scannedLocation}
          onOpenAsLink={openScannedAsLink}
          onScanAgain={startScan}
          onBack={goHome}
        />
      )}
    </>
  );
};

export default App;
