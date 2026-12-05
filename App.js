/**
 * App.js
 *
 * QR Code Scanner + In-App WebView + Location tagging.
 *
 * Flow:
 *   Home
 *     → Scanner  (camera + GPS running simultaneously)
 *         → scanned value + location snapshot
 *              ├─ http/https or bare domain  → WebViewScreen (in-app browser)
 *              └─ plain text                → ResultScreen (shows value + location)
 */

import React, {useCallback, useState} from 'react';
import {StatusBar} from 'react-native';

import HomeScreen from './src/screens/HomeScreen';
import ScannerScreen from './src/screens/ScannerScreen';
import WebViewScreen from './src/screens/WebViewScreen';
import ResultScreen from './src/screens/ResultScreen';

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
  const [screen, setScreen] = useState('home'); // 'home'|'scanner'|'browser'|'result'
  const [scannedValue, setScannedValue] = useState(null);
  const [scannedLocation, setScannedLocation] = useState(null); // { latitude, longitude, accuracy, address }
  const [openURL, setOpenURL] = useState(null);

  // ── navigation ────────────────────────────────────────────────────────────
  const goHome = useCallback(() => {
    setScreen('home');
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
  }, []);

  const startScan = useCallback(() => {
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
    setScreen('scanner');
  }, []);

  /**
   * Called by ScannerScreen with the decoded QR value AND the location
   * snapshot at the moment of scanning.
   *
   * @param {string} value        - decoded QR string
   * @param {object|null} location - { latitude, longitude, accuracy, address }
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

  // From ResultScreen: open the raw text as a link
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
      <StatusBar barStyle="light-content" backgroundColor="#121212" />

      {screen === 'home' && (
        <HomeScreen onStartScan={startScan} />
      )}

      {screen === 'scanner' && (
        <ScannerScreen onScanned={handleScanned} />
      )}

      {screen === 'browser' && openURL && (
        <WebViewScreen url={openURL} onClose={goHome} />
      )}

      {screen === 'result' && (
        <ResultScreen
          value={scannedValue}
          location={scannedLocation}
          onOpenAsLink={openScannedAsLink}
          onScanAgain={startScan}
        />
      )}
    </>
  );
};

export default App;
