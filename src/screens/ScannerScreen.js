/**
 * ScannerScreen.js
 *
 * Full-screen QR code scanner using react-native-camera-kit.
 *
 * Works on both Android and iOS.
 * - Requests camera permission at runtime (Android 6+ / iOS).
 * - <Camera scanBarcode onReadCode> handles everything natively.
 * - scanLock prevents duplicate fires for the same code.
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Alert,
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
// Import Camera and CameraType directly from their dist files.
// The main package export wraps Camera in React.lazy() (Metro can't bundle
// dynamic import()), and CameraType lives in dist/types — importing from
// the top-level package causes both to be undefined at runtime.
import Camera from 'react-native-camera-kit/dist/Camera.android';
import {CameraType} from 'react-native-camera-kit/dist/types';

// ─── component ────────────────────────────────────────────────────────────────

const ScannerScreen = ({onScanned}) => {
  const [permissionStatus, setPermissionStatus] = useState('checking'); // 'checking' | 'granted' | 'denied'
  const scanLock = useRef(false);

  // ── 1. Request camera permission ─────────────────────────────────────────
  useEffect(() => {
    (async () => {
      if (Platform.OS === 'android') {
        try {
          const result = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.CAMERA,
            {
              title: 'Camera Permission',
              message:
                'This app needs camera access to scan QR codes.',
              buttonPositive: 'Allow',
              buttonNegative: 'Deny',
            },
          );
          if (result === PermissionsAndroid.RESULTS.GRANTED) {
            setPermissionStatus('granted');
          } else {
            setPermissionStatus('denied');
          }
        } catch {
          setPermissionStatus('denied');
        }
      } else {
        // iOS: camera-kit handles the native permission prompt itself
        setPermissionStatus('granted');
      }
    })();
  }, []);

  // ── 2. Open device settings when permanently denied ──────────────────────
  const openSettings = useCallback(() => {
    if (Platform.OS === 'ios') {
      Linking.openURL('app-settings:');
    } else {
      Linking.openSettings();
    }
  }, []);

  // ── 3. QR code read handler ──────────────────────────────────────────────
  const handleReadCode = useCallback(
    event => {
      const value = event?.nativeEvent?.codeStringValue;
      if (!value || scanLock.current) {
        return;
      }
      scanLock.current = true;
      Vibration.vibrate(80);
      onScanned(value);
    },
    [onScanned],
  );

  // ── 4. Render: waiting for permission ────────────────────────────────────
  if (permissionStatus === 'checking') {
    return (
      <View style={styles.centred}>
        <Text style={styles.icon}>📷</Text>
        <Text style={styles.infoText}>Requesting camera permission…</Text>
      </View>
    );
  }

  // ── 5. Render: permission denied ─────────────────────────────────────────
  if (permissionStatus === 'denied') {
    return (
      <View style={styles.centred}>
        <Text style={styles.icon}>🚫</Text>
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

  // ── 6. Render: live scanner ───────────────────────────────────────────────
  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#000" />

      {/* Camera with built-in QR scanning */}
      <Camera
        style={StyleSheet.absoluteFill}
        cameraType={CameraType.Back}
        // Enable barcode / QR scanning
        scanBarcode
        allowedBarcodeTypes={['qr']}
        onReadCode={handleReadCode}
        // Throttle so the same QR doesn't fire 30 times/sec
        scanThrottleDelay={1500}
        // Show camera preview fullscreen
        resizeMode="cover"
      />

      {/* Dark overlay with transparent scan window */}
      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.overlayTop} />

        <View style={styles.overlayMiddle}>
          <View style={styles.overlaySide} />
          {/* Transparent window — camera shows through */}
          <View style={styles.scanWindow}>
            {/* Green corner markers */}
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
          </View>
          <View style={styles.overlaySide} />
        </View>

        <View style={styles.overlayBottom}>
          <Text style={styles.hintText}>Point the camera at a QR code</Text>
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

  // ── permission / loading screens ─────────────────────────────────────────
  centred: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#121212',
    padding: 32,
  },
  icon: {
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

  // ── overlay ──────────────────────────────────────────────────────────────
  overlay: {
    ...StyleSheet.absoluteFillObject,
  },
  overlayTop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  overlayMiddle: {
    flexDirection: 'row',
    height: WINDOW_SIZE,
  },
  overlaySide: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  scanWindow: {
    width: WINDOW_SIZE,
    height: WINDOW_SIZE,
    // transparent — camera shows through
  },
  overlayBottom: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 24,
  },
  hintText: {
    color: '#fff',
    fontSize: 15,
    letterSpacing: 0.3,
  },

  // ── corner decorations ────────────────────────────────────────────────────
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: CORNER_COLOR,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 4,
  },
});

export default ScannerScreen;
