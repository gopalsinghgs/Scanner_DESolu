/**
 * ScannerScreen.js
 *
 * Plain QR code scanner — no location restriction.
 *
 * Permission behaviour
 *   • Camera  : asked once; if already granted it is never re-asked.
 *   • Location: also asked once here so the scan result can be tagged with
 *               where the scan happened, but it is NOT used to block scanning.
 *               If the user denies location the scan still works — location
 *               data on the result screen will just show "Not available".
 *
 * Props
 *   onScanned(value: string, location: object|null) — called on a successful scan
 *   onBack()                                        — go back to HomeScreen
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Linking,
  PermissionsAndroid,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import {Camera, CameraType} from 'react-native-camera-kit';
import {
  getAccurateLocation,
  requestLocationPermission,
} from '../utils/location';

// ── Reverse-geocode (Nominatim, free, no key) ─────────────────────────────────
async function reverseGeocode(lat, lon) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1`,
      {headers: {'User-Agent': 'QRScannerApp/1.0', 'Accept-Language': 'en'}},
    );
    if (!res.ok) {
      return null;
    }
    const data = await res.json();
    const a = data.address || {};
    const parts = [
      a.city || a.town || a.village || a.county,
      a.state,
      a.country,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : data.display_name || null;
  } catch {
    return null;
  }
}

// ── requestCameraPermission ───────────────────────────────────────────────────
// Returns 'granted' | 'denied'.
// On Android  : uses PermissionsAndroid — won't pop the dialog again if already
//               decided (RESULTS.GRANTED / RESULTS.NEVER_ASK_AGAIN).
// On iOS      : camera-kit triggers the system dialog automatically; we just
//               return 'granted' here and let the native module handle it.
async function requestCameraPermission() {
  if (Platform.OS !== 'android') {
    return 'granted';
  }
  try {
    const status = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.CAMERA,
    );
    if (status) {
      return 'granted';
    }
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.CAMERA,
      {
        title: 'Camera Permission Required',
        message:
          'QR Scanner needs access to your camera to scan QR codes.\n\nPlease tap "Allow" to continue.',
        buttonPositive: 'Allow Camera',
        buttonNegative: 'Deny',
      },
    );
    return result === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

// ─── component ────────────────────────────────────────────────────────────────

const ScannerScreen = ({onScanned, onBack}) => {
  const [cameraPermission, setCameraPermission] = useState('checking'); // 'checking' | 'granted' | 'denied'
  const [locationReady, setLocationReady] = useState(false);
  const [locationLabel, setLocationLabel] = useState('Locating…');
  const locationRef = useRef(null);
  const scanLock = useRef(false);

  // ── 1. Permissions + high-accuracy location fetch on mount ────────────────
  useEffect(() => {
    let cancelled = false;

    async function init() {
      // Camera permission first (blocks scanning if denied)
      const camPerm = await requestCameraPermission();
      if (!cancelled) {
        setCameraPermission(camPerm);
      }

      // Location permission (optional — only used to TAG the scan)
      const locPerm = await requestLocationPermission();
      if (locPerm !== 'granted') {
        if (!cancelled) {
          setLocationLabel('Location not available');
          setLocationReady(true);
        }
        return;
      }

      // High-accuracy GPS fix (retry loop, keeps the best reading)
      try {
        const result = await getAccurateLocation();
        if (cancelled) {
          return;
        }
        const {latitude, longitude, accuracy} = result.position.coords;
        const address = await reverseGeocode(latitude, longitude);
        if (!cancelled) {
          locationRef.current = {latitude, longitude, accuracy, address};
          setLocationLabel(
            address || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
          );
          setLocationReady(true);
        }
      } catch (error) {
        if (!cancelled) {
          setLocationLabel('Location unavailable');
          setLocationReady(true);
        }
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, []);

  // ── 2. Open device settings ───────────────────────────────────────────────
  const openSettings = useCallback(() => {
    Platform.OS === 'ios'
      ? Linking.openURL('app-settings:')
      : Linking.openSettings();
  }, []);

  // ── 3. QR scan handler ────────────────────────────────────────────────────
  const handleReadCode = useCallback(
    event => {
      const value =
        event?.nativeEvent?.codeStringValue || event?.nativeEvent?.rawData;
      if (!value || scanLock.current) {
        return;
      }
      scanLock.current = true;
      Vibration.vibrate(80);
      onScanned(value, locationRef.current);
    },
    [onScanned],
  );

  // ── Render: checking ──────────────────────────────────────────────────────
  if (cameraPermission === 'checking') {
    return (
      <View style={styles.centred}>
        <ActivityIndicator size="large" color="#00C853" />
        <Text style={styles.infoText}>Checking permissions…</Text>
      </View>
    );
  }

  // ── Render: camera denied ─────────────────────────────────────────────────
  if (cameraPermission === 'denied') {
    return (
      <View style={styles.centred}>
        <Text style={styles.bigIcon}>🚫</Text>
        <Text style={styles.titleText}>Camera Permission Required</Text>
        <Text style={styles.infoText}>
          Please enable camera access in your device settings so QR Scanner can
          scan codes.
        </Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={openSettings}>
          <Text style={styles.primaryBtnText}>Open Settings</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Render: live scanner ──────────────────────────────────────────────────
  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#000" />

      {/* Back button */}
      <TouchableOpacity style={styles.backBtn} onPress={onBack}>
        <Text style={styles.backBtnText}>‹ Back</Text>
      </TouchableOpacity>

      {/* Camera */}
      <Camera
        style={StyleSheet.absoluteFill}
        cameraType={CameraType.Back}
        scanBarcode
        allowedBarcodeTypes={['qr']}
        onReadCode={handleReadCode}
        scanThrottleDelay={1500}
        resizeMode="cover"
      />

      {/* Overlay */}
      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.overlayTop} />

        <View style={styles.overlayMiddle}>
          <View style={styles.overlaySide} />
          <View style={styles.scanWindow}>
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
          </View>
          <View style={styles.overlaySide} />
        </View>

        <View style={styles.overlayBottom}>
          <Text style={styles.hintText}>Point the camera at a QR code</Text>

          <View style={styles.locationPill}>
            <Text style={styles.locationIcon}>📍</Text>
            <Text style={styles.locationText} numberOfLines={1}>
              {locationReady ? locationLabel : 'Locating…'}
            </Text>
            {!locationReady && (
              <ActivityIndicator
                size="small"
                color="#00C853"
                style={styles.locationSpinner}
              />
            )}
          </View>
        </View>
      </View>
    </View>
  );
};

// ─── styles ───────────────────────────────────────────────────────────────────

const WIN = 240;
const CORNER = 24;
const CORNER_T = 4;
const ACCENT = '#00C853';

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},

  centred: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0d0d18',
    padding: 32,
  },
  bigIcon: {fontSize: 56, marginBottom: 16},
  titleText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
    textAlign: 'center',
  },
  infoText: {
    fontSize: 15,
    color: '#aaa',
    textAlign: 'center',
    lineHeight: 22,
    marginTop: 10,
  },
  primaryBtn: {
    marginTop: 28,
    backgroundColor: ACCENT,
    paddingHorizontal: 36,
    paddingVertical: 14,
    borderRadius: 12,
  },
  primaryBtnText: {color: '#fff', fontSize: 16, fontWeight: '700'},
  ghostBtn: {marginTop: 14, paddingVertical: 10, paddingHorizontal: 24},
  ghostBtnText: {color: '#7a7a9a', fontSize: 15},

  // back button (live camera view)
  backBtn: {
    position: 'absolute',
    top: 50,
    left: 16,
    zIndex: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  backBtnText: {color: '#fff', fontSize: 15, fontWeight: '600'},

  // overlay
  overlay: {...StyleSheet.absoluteFillObject},
  overlayTop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.60)'},
  overlayMiddle: {flexDirection: 'row', height: WIN},
  overlaySide: {flex: 1, backgroundColor: 'rgba(0,0,0,0.60)'},
  scanWindow: {width: WIN, height: WIN},
  overlayBottom: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.60)',
    alignItems: 'center',
    paddingTop: 20,
    paddingHorizontal: 24,
  },
  hintText: {color: '#fff', fontSize: 15, letterSpacing: 0.3, marginBottom: 12},

  // location pill
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,200,83,0.5)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    maxWidth: '90%',
  },
  locationIcon: {fontSize: 14, marginRight: 6},
  locationText: {color: '#fff', fontSize: 13, flexShrink: 1},
  locationSpinner: {marginLeft: 8},

  // corners
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: ACCENT,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_T,
    borderLeftWidth: CORNER_T,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_T,
    borderRightWidth: CORNER_T,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_T,
    borderLeftWidth: CORNER_T,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_T,
    borderRightWidth: CORNER_T,
    borderBottomRightRadius: 4,
  },
});

export default ScannerScreen;
