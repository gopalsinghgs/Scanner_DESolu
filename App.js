/**
 * App.js  —  Root navigator
 *
 * FLOW
 * ────
 *  Splash (3.5 s animated)
 *    └─► MapScreen          ← full-screen map opens straight after splash
 *           │
 *           └─► QRScannerScreen   ← "Scan QR Code" button tapped
 *                   │                Camera opens IMMEDIATELY — no step cards
 *                   │  QR scanned
 *                   │
 *                   ├─► Back to MapScreen
 *                   │     • QR location shown as green pin on map
 *                   │     • Distance & zone info in bottom sheet
 *                   │     • "Open Website" or tap a nearby pin
 *                   │
 *                   └─► WebViewScreen   ← user taps "Open Website"
 */

import React, { useCallback, useState } from 'react';
import { StatusBar }                    from 'react-native';

import SplashScreen      from './src/screens/SplashScreen';
import MapScreen         from './src/screens/MapScreen';
import QRScannerScreen   from './src/screens/QRScannerScreen';   // ← direct scanner, no step cards
import WebViewScreen     from './src/screens/WebViewScreen';
import ResultScreen      from './src/screens/ResultScreen';

/** Returns the string as an https URL if it looks like one, otherwise null. */
const toURL = val => {
  const t = (val || '').trim();
  if (!t) { return null; }
  if (/^https?:\/\//i.test(t)) { return t; }
  if (/^[\w-]+(\.[\w-]+)+/.test(t)) { return `https://${t}`; }
  return null;
};

export default function App() {
  const [screen, setScreen]           = useState('splash');
  const [openURL, setOpenURL]         = useState(null);
  const [scannedValue, setScannedValue]       = useState(null);
  const [scannedLocation, setScannedLocation] = useState(null);
  const [userLocation, setUserLocation]       = useState(null);
  // Raw QR string forwarded to MapScreen so it can place the green location pin
  const [lastRawQR, setLastRawQR]     = useState(null);

  // ── Splash → Map ──────────────────────────────────────────────────────────
  const handleSplashFinish = useCallback(() => setScreen('map'), []);

  // ── Map "Scan QR Code" button → camera ───────────────────────────────────
  const goToScanner = useCallback(() => {
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
    setScreen('scanner');
  }, []);

  // ── QR scan completed ─────────────────────────────────────────────────────
  const handleScanned = useCallback((value, location) => {
    setScannedValue(value);
    setScannedLocation(location || null);
    setLastRawQR(value);        // → MapScreen places the green QR pin

    if (location) { setUserLocation(location); }

    const url = toURL(value);
    if (url) {
      // QR contains a URL → go directly to WebView
      setOpenURL(url);
      setScreen('browser');
    } else {
      // Plain text QR → show result screen
      setScreen('result');
    }
  }, []);

  // ── Back to map (from any screen) ─────────────────────────────────────────
  const goToMap = useCallback(() => {
    setScreen('map');
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
    // Note: lastRawQR is kept so MapScreen still shows the green QR pin.
    // It is cleared when the user dismisses the QR result sheet.
  }, []);

  // ── MapScreen "Open Website" CTA → WebView ────────────────────────────────
  const handleOpenURL = useCallback(url => {
    if (!url) { return; }
    setOpenURL(url);
    setScreen('browser');
  }, []);

  // ── User dismissed the QR result sheet → clear the QR pin ────────────────
  const handleQRDismissed = useCallback(() => setLastRawQR(null), []);

  // ── Open scanned plain-text as a link (ResultScreen) ─────────────────────
  const openScannedAsLink = useCallback(() => {
    const url = toURL(scannedValue);
    if (url) { setOpenURL(url); setScreen('browser'); }
  }, [scannedValue]);

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* 1 ── Splash */}
      {screen === 'splash' && (
        <SplashScreen onFinish={handleSplashFinish} />
      )}

      {/* 2 ── Map */}
      {screen === 'map' && (
        <MapScreen
          onScanPress={goToScanner}
          onOpenURL={handleOpenURL}
          userLocation={userLocation}
          lastRawQR={lastRawQR}
          onQRResultDismissed={handleQRDismissed}
        />
      )}

      {/* 3 ── QR camera  (direct, no step permission cards) */}
      {screen === 'scanner' && (
        <QRScannerScreen
          onScanned={handleScanned}
          onBack={goToMap}
        />
      )}

      {/* 4 ── WebView */}
      {screen === 'browser' && openURL && (
        <WebViewScreen url={openURL} onClose={goToMap} />
      )}

      {/* 5 ── Plain-text QR result */}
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
}
