/**
 * App.js  —  Root navigator
 *
 * ADMIN CONFIGURATION FLOW (6 steps, runs at first launch / when admin taps "Configure"):
 * ─────────────────────────────────────────────────────────────────────────────
 *  Step 1 · AdminLoginScreen      Login with Admin Access
 *  Step 2 · HospitalSelectScreen  Select Hospital Location
 *  Step 3 · MapSearchScreen       Open Map & Search Location
 *  Step 4 · DrawPolygonScreen     Tap on Map to Draw Polygon  (10–30 pts)
 *  Step 5 · ReviewPolygonScreen   Review Polygon & Save
 *  Step 6 · SuccessScreen         Configuration Saved Successfully
 *
 * After the admin flow the app continues to the regular user flow:
 *  UnitSelectScreen → MapScreen (QR scan geo-fence)
 */

import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar }  from 'react-native';

// ── Admin 6-step flow ────────────────────────────────────────────────────────
import AdminLoginScreen      from './src/screens/AdminLoginScreen';
import HospitalSelectScreen  from './src/screens/HospitalSelectScreen';
import MapSearchScreen       from './src/screens/MapSearchScreen';
import DrawPolygonScreen     from './src/screens/DrawPolygonScreen';
import ReviewPolygonScreen   from './src/screens/ReviewPolygonScreen';
import SuccessScreen         from './src/screens/SuccessScreen';

// ── Regular user flow ────────────────────────────────────────────────────────
import LoginScreen           from './src/screens/LoginScreen';
import UnitSelectScreen      from './src/screens/UnitSelectScreen';
import MapScreen             from './src/screens/MapScreen';
import QRScannerScreen       from './src/screens/QRScannerScreen';
import WebViewScreen         from './src/screens/WebViewScreen';
import ResultScreen          from './src/screens/ResultScreen';

import { clearSession }                       from './src/services/AuthService';
import { startBackgroundGPS, stopBackgroundGPS } from './src/services/BackgroundGPS';



const toURL = val => {
  const t = (val || '').trim();
  if (!t)                           { return null; }
  if (/^https?:\/\//i.test(t))      { return t; }
  if (/^[\w-]+(\.[\w-]+)+/.test(t)) { return `https://${t}`; }
  return null;
};

export default function App() {
  // ── Admin flow state ───────────────────────────────────────────────────────
  const [screen,     setScreen]     = useState('adminLogin');  // start with admin flow
  const [adminSess,  setAdminSess]  = useState(null);
  const [selHosp,    setSelHosp]    = useState(null);     // chosen hospital object
  const [mapCenter,  setMapCenter]  = useState(null);     // { lat, lon, label }
  const [rawCoords,  setRawCoords]  = useState([]);       // [[lat,lon],...]
  const [savedGeo,   setSavedGeo]   = useState(null);     // saved GeoJSON
  const [configIds,  setConfigIds]  = useState([]);       // already-configured hospital ids

  // ── User flow state ────────────────────────────────────────────────────────
  const [session,  setSession]  = useState(null);
  const [access,   setAccess]   = useState(null);
  const [openURL,  setOpenURL]  = useState(null);
  const [scannedValue,   setScannedValue]   = useState(null);
  const [scannedLocation,setScannedLocation]= useState(null);
  const [lastRawQR,      setLastRawQR]      = useState(null);

  // ── GPS: only while map is active ─────────────────────────────────────────
  useEffect(() => {
    if (screen === 'map') {
      startBackgroundGPS();
      return () => stopBackgroundGPS();
    }
  }, [screen]);

  // ── ADMIN FLOW ─────────────────────────────────────────────────────────────

  // Step 1 → 2
  const onAdminLogin = useCallback(sess => {
    setAdminSess(sess);
    setScreen('selectHospital');
  }, []);

  // Step 2 → 3
  const onHospitalSelect = useCallback(hosp => {
    setSelHosp(hosp);
    setScreen('mapSearch');
  }, []);

  // Step 3 → 4
  const onLocationConfirm = useCallback((lat, lon, label) => {
    setMapCenter({ lat, lon, label });
    setScreen('drawPolygon');
  }, []);

  // Step 4 → 5
  const onPolygonSave = useCallback(coords => {
    setRawCoords(coords);
    setScreen('reviewPolygon');
  }, []);

  // Step 5 "Edit" → 4
  const onEditPolygon = useCallback(() => setScreen('drawPolygon'), []);

  // Step 5 "Save" → 6
  const onReviewSave = useCallback(geo => {
    setSavedGeo(geo);
    setConfigIds(prev => prev.includes(selHosp?.id) ? prev : [...prev, selHosp?.id]);
    setScreen('success');
  }, [selHosp]);

  // Step 6 "Done" → back to select hospital (admin can configure next hospital)
  const onSuccessDone = useCallback(() => {
    setSelHosp(null);
    setMapCenter(null);
    setRawCoords([]);
    setScreen('selectHospital');
  }, []);

  // Step 6 "View Polygon" → review
  const onViewPolygon = useCallback(() => setScreen('reviewPolygon'), []);

  // ── USER FLOW ──────────────────────────────────────────────────────────────
  const handleLoginSuccess = useCallback(sess => { setSession(sess); setScreen('units'); }, []);
  const handleAccessDone   = useCallback(acc  => { setAccess(acc);   setScreen('map');   }, []);
  const handleLogout       = useCallback(() => {
    setSession(null); setAccess(null); clearSession(); setScreen('login');
  }, []);

  const goToScanner = useCallback(() => {
    setScannedValue(null); setScannedLocation(null); setOpenURL(null); setScreen('scanner');
  }, []);

  const handleScanned = useCallback(raw => {
    setScannedValue(raw); setLastRawQR(raw);
    const url = (raw || '').trim();
    setScreen(/^https?:\/\//i.test(url) ? 'map' : 'result');
  }, []);

  const goToMap = useCallback(() => {
    setScreen('map'); setScannedValue(null); setScannedLocation(null); setOpenURL(null);
  }, []);

  const handleOpenURL = useCallback(url => { if (url) { setOpenURL(url); setScreen('browser'); } }, []);
  const handleQRDismissed = useCallback(() => setLastRawQR(null), []);
  const openAsLink = useCallback(() => {
    const url = scannedValue?.trim();
    if (url) { setOpenURL(/^https?:\/\//i.test(url) ? url : `https://${url}`); setScreen('browser'); }
  }, [scannedValue]);

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* ── ADMIN FLOW (Steps 1–6) ─────────────────────────────────────── */}
      {screen === 'adminLogin' && (
        <AdminLoginScreen onLoginSuccess={onAdminLogin} />
      )}
      {screen === 'selectHospital' && (
        <HospitalSelectScreen
          onSelect={onHospitalSelect}
          configuredIds={configIds}
        />
      )}
      {screen === 'mapSearch' && (
        <MapSearchScreen
          hospital={selHosp}
          onConfirm={onLocationConfirm}
          onBack={() => setScreen('selectHospital')}
        />
      )}
      {screen === 'drawPolygon' && (
        <DrawPolygonScreen
          hospital={selHosp}
          center={mapCenter}
          onSave={onPolygonSave}
          onBack={() => setScreen('mapSearch')}
        />
      )}
      {screen === 'reviewPolygon' && (
        <ReviewPolygonScreen
          hospital={selHosp}
          coords={rawCoords}
          onSave={onReviewSave}
          onEdit={onEditPolygon}
          onBack={() => setScreen('drawPolygon')}
        />
      )}
      {screen === 'success' && (
        <SuccessScreen
          hospital={selHosp}
          geoJSON={savedGeo}
          onDone={onSuccessDone}
          onViewPolygon={onViewPolygon}
        />
      )}

      {/* ── USER FLOW ──────────────────────────────────────────────────── */}
      {screen === 'login' && (
        <LoginScreen onLoginSuccess={handleLoginSuccess} />
      )}
      {screen === 'units' && (
        <UnitSelectScreen
          session={session}
          onDone={handleAccessDone}
          onLogout={handleLogout}
        />
      )}
      {screen === 'map' && (
        <MapScreen
          onScanPress={goToScanner}
          onOpenURL={handleOpenURL}
          lastRawQR={lastRawQR}
          onQRResultDismissed={handleQRDismissed}
          accessRole={access?.role ?? null}
          accessUnits={access?.units ?? []}
        />
      )}
      {screen === 'scanner' && (
        <QRScannerScreen onScanned={handleScanned} onBack={goToMap} />
      )}
      {screen === 'browser' && openURL && (
        <WebViewScreen url={openURL} onClose={goToMap} />
      )}
      {screen === 'result' && (
        <ResultScreen
          value={scannedValue}
          location={scannedLocation}
          onOpenAsLink={openAsLink}
          onScanAgain={goToScanner}
          onBack={goToMap}
        />
      )}
    </>
  );
}





// import React from 'react';
// import {
//   View,
//   StyleSheet,
//   StatusBar,
//   SafeAreaView,
// } from 'react-native';

// import WebView from 'react-native-webview';

// const App = () => {
//   const mapUrl =
//     'https://www.google.com/maps/d/u/1/embed?mid=1LBf5nNiOqlz6lwRIUpzq6Jka4jyxixQy';

//   return (
//     <SafeAreaView style={styles.container}>
//       <StatusBar
//         backgroundColor="#ffffff"
//         barStyle="dark-content"
//       />

//       <View style={styles.mapContainer}>
//         <WebView
//           source={{ uri: mapUrl }}
//           style={styles.webview}
//           javaScriptEnabled={true}
//           domStorageEnabled={true}
//           scalesPageToFit={true}
//           startInLoadingState={true}
//           allowsFullscreenVideo={true}
//           mixedContentMode="always"
//           originWhitelist={['*']}
//           setSupportMultipleWindows={false}
//         />
//       </View>
//     </SafeAreaView>
//   );
// };

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     backgroundColor: '#ffffff',
//   },

//   mapContainer: {
//     flex: 1,
//     margin: 10,
//     borderRadius: 12,
//     overflow: 'hidden',

//     elevation: 4,

//     shadowColor: '#000',
//     shadowOffset: {
//       width: 0,
//       height: 2,
//     },
//     shadowOpacity: 0.15,
//     shadowRadius: 4,
//   },

//   webview: {
//     flex: 1,
//     backgroundColor: '#ffffff',
//   },
// });

// export default App;

