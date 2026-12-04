/**
 * App.js
 *
 * QR Code Scanner with In-App WebView.
 *
 * Flow:
 *   Home  →  Scanner (camera + QR detection)
 *         →  scanned value
 *              ├─ http/https URL  → WebViewScreen (opens INSIDE the app)
 *              └─ plain text      → ResultScreen (with "open as link" option)
 *
 * Nothing ever opens in an external browser — all web content is rendered
 * by the in-app WebView.
 */

import React, {useCallback, useState} from 'react';
import {StatusBar} from 'react-native';

import HomeScreen from './src/screens/HomeScreen';
import ScannerScreen from './src/screens/ScannerScreen';
import WebViewScreen from './src/screens/WebViewScreen';
import ResultScreen from './src/screens/ResultScreen';

/** Force any bare value (e.g. "example.com") into a proper https URL. */
const toURL = value => {
  const trimmed = (value || '').trim();
  if (!trimmed) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  // Treat values that look like domains as links
  if (/^[\w-]+(\.[\w-]+)+/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
};

const App = () => {
  const [screen, setScreen] = useState('home'); // 'home' | 'scanner' | 'browser' | 'result'
  const [scannedValue, setScannedValue] = useState(null);
  const [openURL, setOpenURL] = useState(null);

  // ── navigation helpers ──────────────────────────────────────────────────
  const goHome = useCallback(() => {
    setScreen('home');
    setScannedValue(null);
    setOpenURL(null);
  }, []);

  const startScan = useCallback(() => {
    setScannedValue(null);
    setOpenURL(null);
    setScreen('scanner');
  }, []);

  // Called by the scanner exactly once per QR code.
  const handleScanned = useCallback(value => {
    setScannedValue(value);

    const url = toURL(value);
    if (url) {
      // It's a link → open in the in-app WebView
      setOpenURL(url);
      setScreen('browser');
    } else {
      // Plain text / other content → show it on a result screen
      setScreen('result');
    }
  }, []);

  // From the result screen: try opening the raw text as a link.
  const openScannedAsLink = useCallback(() => {
    const url = toURL(scannedValue);
    if (url) {
      setOpenURL(url);
      setScreen('browser');
    }
  }, [scannedValue]);

  // ── render ──────────────────────────────────────────────────────────────
  return (
    <>
      <StatusBar
        barStyle="light-content"
        backgroundColor="#121212"
      />

      {screen === 'home' && <HomeScreen onStartScan={startScan} />}

      {screen === 'scanner' && (
        <ScannerScreen onScanned={handleScanned} />
      )}

      {screen === 'browser' && openURL && (
        <WebViewScreen url={openURL} onClose={goHome} />
      )}

      {screen === 'result' && (
        <ResultScreen
          value={scannedValue}
          isLink={false}
          onOpenAsLink={openScannedAsLink}
          onScanAgain={startScan}
        />
      )}
    </>
  );
};

export default App;
