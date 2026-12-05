/**
 * ScannerScreen.js
 *
 * Full-screen QR code scanner — captures both the QR value AND the
 * device's current GPS location at the moment of scanning.
 *
 * Uses:
 *  - react-native-camera-kit  → camera preview + QR detection
 *  - @react-native-community/geolocation  → GPS coordinates
 *  - Nominatim reverse-geocoding (via useLocation hook)  → readable address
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
import Camera from 'react-native-camera-kit/dist/Camera.android';
import {CameraType} from 'react-native-camera-kit/dist/types';
import Geolocation from '@react-native-community/geolocation';

// Configure geolocation once
Geolocation.setRNConfiguration({
  skipPermissionRequests: false,
  authorizationLevel: 'whenInUse',
  locationProvider: 'auto',
});

// ─── reverse-geocode helper ───────────────────────────────────────────────────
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

// ─── component ────────────────────────────────────────────────────────────────

const ScannerScreen = ({onScanned}) => {
  const [cameraPermission, setCameraPermission] = useState('checking');
  const [locationReady, setLocationReady] = useState(false);
  const [locationLabel, setLocationLabel] = useState('Locating…');
  const locationRef = useRef(null); // holds coords + address without re-rendering
  const scanLock = useRef(false);

  // ── 1. Camera permission ──────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      if (Platform.OS === 'android') {
        try {
          const result = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.CAMERA,
            {
              title: 'Camera Permission',
              message: 'This app needs camera access to scan QR codes.',
              buttonPositive: 'Allow',
              buttonNegative: 'Deny',
            },
          );
          setCameraPermission(
            result === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied',
          );
        } catch {
          setCameraPermission('denied');
        }
      } else {
        setCameraPermission('granted');
      }
    })();
  }, []);

  // ── 2. Location permission + GPS fetch ───────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function fetchLocation() {
      // Android: request location permission
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title: 'Location Permission',
            message:
              'QR Scanner uses your location to tag each scan with where it happened.',
            buttonPositive: 'Allow',
            buttonNegative: 'Skip',
          },
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          if (!cancelled) {
            setLocationLabel('Location unavailable');
            setLocationReady(true);
          }
          return;
        }
      }

      // Get GPS coordinates
      Geolocation.getCurrentPosition(
        async pos => {
          if (cancelled) {
            return;
          }
          const {latitude, longitude, accuracy} = pos.coords;
          const address = await reverseGeocode(latitude, longitude);

          if (!cancelled) {
            locationRef.current = {latitude, longitude, accuracy, address};
            setLocationLabel(address || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`);
            setLocationReady(true);
          }
        },
        () => {
          if (!cancelled) {
            setLocationLabel('Location unavailable');
            setLocationReady(true);
          }
        },
        {enableHighAccuracy: true, timeout: 15000, maximumAge: 60000},
      );
    }

    fetchLocation();
    return () => {
      cancelled = true;
    };
  }, []);

  // ── 3. Open device settings ───────────────────────────────────────────────
  const openSettings = useCallback(() => {
    Platform.OS === 'ios'
      ? Linking.openURL('app-settings:')
      : Linking.openSettings();
  }, []);

  // ── 4. QR scan handler ────────────────────────────────────────────────────
  const handleReadCode = useCallback(
    event => {
      const value = event?.nativeEvent?.codeStringValue;
      if (!value || scanLock.current) {
        return;
      }
      scanLock.current = true;
      Vibration.vibrate(80);
      // Pass both the scanned value and the current location snapshot
      onScanned(value, locationRef.current);
    },
    [onScanned],
  );

  // ── 5. Render: checking permissions ──────────────────────────────────────
  if (cameraPermission === 'checking') {
    return (
      <View style={styles.centred}>
        <ActivityIndicator size="large" color="#00C853" />
        <Text style={styles.infoText}>Requesting permissions…</Text>
      </View>
    );
  }

  // ── 6. Render: camera denied ──────────────────────────────────────────────
  if (cameraPermission === 'denied') {
    return (
      <View style={styles.centred}>
        <Text style={styles.bigIcon}>🚫</Text>
        <Text style={styles.titleText}>Camera Access Denied</Text>
        <Text style={styles.infoText}>
          Please enable camera permission in your device settings to scan QR
          codes.
        </Text>
        <TouchableOpacity style={styles.settingsBtn} onPress={openSettings}>
          <Text style={styles.settingsBtnText}>Open Settings</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── 7. Render: live scanner ───────────────────────────────────────────────
  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#000" />

      {/* Camera preview */}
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
        {/* Top dark band */}
        <View style={styles.overlayTop} />

        {/* Middle row: dark | transparent window | dark */}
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

        {/* Bottom band: hint + location pill */}
        <View style={styles.overlayBottom}>
          <Text style={styles.hintText}>Point the camera at a QR code</Text>

          {/* Location pill — shown below the hint */}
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

const WINDOW_SIZE = 240;
const CORNER_SIZE = 24;
const CORNER_THICKNESS = 4;
const CORNER_COLOR = '#00C853';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },

  centred: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#121212',
    padding: 32,
  },
  bigIcon: {
    fontSize: 56,
    marginBottom: 16,
  },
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
    marginTop: 12,
    lineHeight: 22,
  },
  settingsBtn: {
    marginTop: 28,
    backgroundColor: '#00C853',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 10,
  },
  settingsBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },

  // overlay
  overlay: {
    ...StyleSheet.absoluteFillObject,
  },
  overlayTop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.60)',
  },
  overlayMiddle: {
    flexDirection: 'row',
    height: WINDOW_SIZE,
  },
  overlaySide: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.60)',
  },
  scanWindow: {
    width: WINDOW_SIZE,
    height: WINDOW_SIZE,
  },
  overlayBottom: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.60)',
    alignItems: 'center',
    paddingTop: 20,
    paddingHorizontal: 24,
  },
  hintText: {
    color: '#fff',
    fontSize: 15,
    letterSpacing: 0.3,
    marginBottom: 12,
  },

  // location pill shown below the hint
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
  locationIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  locationText: {
    color: '#fff',
    fontSize: 13,
    flexShrink: 1,
  },
  locationSpinner: {
    marginLeft: 8,
  },

  // corners
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: CORNER_COLOR,
  },
  cornerTL: {
    top: 0, left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    top: 0, right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    bottom: 0, left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    bottom: 0, right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 4,
  },
});

export default ScannerScreen;
