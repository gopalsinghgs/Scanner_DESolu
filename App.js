/**
 * App.js  —  Root component, screen state machine.
 *
 * FLOW:
 *   SplashScreen (3s animated)
 *       └──► MapScreen (full-screen Google Maps, tap anywhere to detect location)
 *
 * Part 2 screens (scanner, zone, result, browser) are wired up and ready;
 * they are reached from MapScreen via the floating action button.
 */

import React, {useCallback, useState} from 'react';
import {StatusBar} from 'react-native';

import SplashScreen          from './src/screens/SplashScreen';
import MapScreen             from './src/screens/MapScreen';
import CoordinatePickerScreen from './src/screens/CoordinatePickerScreen';
import ZoneConfirmScreen     from './src/screens/ZoneConfirmScreen';
import LocationScannerScreen from './src/screens/LocationScannerScreen';
import WebViewScreen         from './src/screens/WebViewScreen';
import ResultScreen          from './src/screens/ResultScreen';

/** Detect if a string looks like a URL. */
const toURL = value => {
  const t = (value || '').trim();
  if (!t) {return null;}
  if (/^https?:\/\//i.test(t)) {return t;}
  if (/^[\w-]+(\.[\w-]+)+/.test(t)) {return `https://${t}`;}
  return null;
};

const App = () => {
  // ── Screen state ─────────────────────────────────────────────────────────
  const [screen, setScreen]               = useState('splash');
  const [zoneJSON, setZoneJSON]           = useState(null);
  const [scannedValue, setScannedValue]   = useState(null);
  const [scannedLocation, setScannedLocation] = useState(null);
  const [openURL, setOpenURL]             = useState(null);
  const [userLocation, setUserLocation]   = useState(null);
  const [lastScannedQR, setLastScannedQR] = useState(null);

  // ── Navigation ────────────────────────────────────────────────────────────

  const handleSplashFinish = useCallback(() => {
    setScreen('map');
  }, []);

  const handleZoneSaved = useCallback(json => {
    setZoneJSON(json);
    setScreen('zone-confirm');
  }, []);

  const handleZoneConfirmed = useCallback(() => {
    setScreen('location-scanner');
  }, []);

  const goToCoordinatePicker = useCallback(() => {
    setScreen('coordinate-picker');
  }, []);

  const goToScanner = useCallback(() => {
    if (zoneJSON) {
      setScannedValue(null);
      setScannedLocation(null);
      setOpenURL(null);
      setScreen('location-scanner');
    } else {
      setScreen('coordinate-picker');
    }
  }, [zoneJSON]);

  const goToMap = useCallback(() => {
    setScreen('map');
    setScannedValue(null);
    setScannedLocation(null);
    setOpenURL(null);
  }, []);

  const handleScanned = useCallback((value, location, scanMeta) => {
    setScannedValue(value);
    setScannedLocation(location || null);

    if (location) {
      setUserLocation(location);
    }
    if (scanMeta || value) {
      setLastScannedQR({
        url: toURL(value) || value,
        locationName:  scanMeta?.locationName  || 'QR Location',
        distanceText:  scanMeta?.distanceText  || null,
        distanceSource: scanMeta?.distanceSource || 'polygon',
        status:        scanMeta?.status         || 'SUCCESS',
      });
    }

    const url = toURL(value);
    if (url) {
      setOpenURL(url);
      setScreen('browser');
    } else {
      setScreen('result');
    }
  }, []);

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
      <StatusBar
        barStyle="light-content"
        backgroundColor="transparent"
        translucent
      />

      {screen === 'splash' && (
        <SplashScreen onFinish={handleSplashFinish} />
      )}

      {screen === 'map' && (
        <MapScreen
          onScanPress={goToScanner}
          userLocation={userLocation}
          lastScannedQR={lastScannedQR}
          zoneJSON={zoneJSON}
        />
      )}

      {screen === 'coordinate-picker' && (
        <CoordinatePickerScreen
          onZoneSaved={handleZoneSaved}
          onBack={goToMap}
        />
      )}

      {screen === 'zone-confirm' && zoneJSON && (
        <ZoneConfirmScreen
          zoneJSON={zoneJSON}
          onConfirm={handleZoneConfirmed}
          onBack={goToCoordinatePicker}
        />
      )}

      {screen === 'location-scanner' && (
        <LocationScannerScreen
          onScanned={handleScanned}
          onBack={goToMap}
          zoneJSON={zoneJSON}
        />
      )}

      {screen === 'browser' && openURL && (
        <WebViewScreen url={openURL} onClose={goToMap} />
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
