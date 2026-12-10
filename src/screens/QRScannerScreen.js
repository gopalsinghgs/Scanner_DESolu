/**
 * QRScannerScreen.js
 *
 * Minimal, direct QR scanner — camera opens immediately, NO permission
 * step cards, NO location step cards, NO zone-polygon screens.
 *
 * WHAT IT DOES
 * ─────────────
 *  1. Silently requests camera permission on mount.
 *     - Granted  → live camera view shown straight away.
 *     - Denied   → one small inline banner with an "Open Settings" link
 *                  (not a full-screen card).
 *
 *  2. Silently requests & gets the user's GPS position in the background
 *     while the camera is already live.
 *
 *  3. User points camera at a QR code → code is read → vibrate →
 *     onScanned(rawValue, gpsLocation) is called immediately.
 *     The map screen (MapScreen) handles all the location-matching
 *     logic and displays the result.
 *
 * Props
 *   onScanned(value: string, location: {latitude,longitude,accuracy}|null)
 *   onBack()
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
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
import { Camera, CameraType } from 'react-native-camera-kit';
import Geolocation from 'react-native-geolocation-service';

// ─────────────────────────────────────────────────────────────────────────────
//  Camera permission  (silent — no step screen shown)
// ─────────────────────────────────────────────────────────────────────────────
async function askCameraPermission() {
  if (Platform.OS !== 'android') { return true; }   // iOS: camera-kit handles it natively
  try {
    const already = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA);
    if (already) { return true; }
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.CAMERA,
      {
        title:          'Camera Permission',
        message:        'Allow the app to use your camera to scan QR codes.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      },
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch { return false; }
}

// ─────────────────────────────────────────────────────────────────────────────
//  GPS  (silent background fetch — does NOT block camera)
// ─────────────────────────────────────────────────────────────────────────────
async function fetchGPSSilent() {
  try {
    if (Platform.OS === 'android') {
      const already = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      if (!already) {
        const r = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title:          'Location Permission',
            message:        'Allow the app to record your GPS position with each scan.',
            buttonPositive: 'Allow',
            buttonNegative: 'Skip',
          },
        );
        if (r !== PermissionsAndroid.RESULTS.GRANTED) { return null; }
      }
    } else {
      const s = await Geolocation.requestAuthorization('whenInUse');
      if (s !== 'granted' && s !== 'restricted') { return null; }
    }

    return await new Promise(resolve => {
      Geolocation.getCurrentPosition(
        pos => resolve({
          latitude:  pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy:  pos.coords.accuracy,
        }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
      );
    });
  } catch { return null; }
}

// ─────────────────────────────────────────────────────────────────────────────
//  QRScannerScreen
// ─────────────────────────────────────────────────────────────────────────────
export default function QRScannerScreen({ onScanned, onBack }) {
  const [camGranted, setCamGranted] = useState(null);  // null=checking, true, false
  const gpsRef   = useRef(null);
  const scanLock = useRef(false);

  // ── On mount: request camera + GPS simultaneously ─────────────────────
  useEffect(() => {
    let cancelled = false;

    // Camera permission (shows system dialog if first time)
    askCameraPermission().then(ok => {
      if (!cancelled) { setCamGranted(ok); }
    });

    // GPS in background — doesn't block camera
    fetchGPSSilent().then(loc => {
      if (!cancelled) { gpsRef.current = loc; }
    });

    return () => { cancelled = true; };
  }, []);

  // ── QR code read ──────────────────────────────────────────────────────
  const handleRead = useCallback(event => {
    const value =
      event?.nativeEvent?.codeStringValue ||
      event?.nativeEvent?.rawData;

    if (!value || scanLock.current) { return; }
    scanLock.current = true;

    Vibration.vibrate(80);
    onScanned(value, gpsRef.current);
  }, [onScanned]);

  // ── While checking permission ─────────────────────────────────────────
  if (camGranted === null) {
    return (
      <View style={S.full}>
        <StatusBar barStyle="light-content" backgroundColor="#000" />
      </View>
    );
  }

  // ── Permission denied — tiny inline banner, camera NOT shown ──────────
  if (!camGranted) {
    return (
      <View style={S.deniedWrap}>
        <StatusBar barStyle="light-content" backgroundColor="#060614" />
        <Text style={S.deniedIcon}>📷</Text>
        <Text style={S.deniedTitle}>Camera permission required</Text>
        <Text style={S.deniedSub}>
          Please allow camera access in Settings to scan QR codes.
        </Text>
        <TouchableOpacity
          style={S.settingsBtn}
          onPress={() =>
            Platform.OS === 'ios'
              ? Linking.openURL('app-settings:')
              : Linking.openSettings()
          }>
          <Text style={S.settingsBtnTxt}>Open Settings</Text>
        </TouchableOpacity>
        <TouchableOpacity style={S.backBtn2} onPress={onBack}>
          <Text style={S.backBtn2Txt}>← Back to Map</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Camera live — full screen, no clutter ─────────────────────────────
  const WIN = 240;   // scan window size
  const CT  = 4;     // corner thickness
  const CS  = 24;    // corner size

  return (
    <View style={S.full}>
      <StatusBar barStyle="light-content" backgroundColor="#000" />

      {/* Back button */}
      <TouchableOpacity style={S.backBtn} onPress={onBack}>
        <Text style={S.backBtnTxt}>‹ Back</Text>
      </TouchableOpacity>

      {/* Camera */}
      <Camera
        style={StyleSheet.absoluteFill}
        cameraType={CameraType.Back}
        scanBarcode
        allowedBarcodeTypes={['qr']}
        onReadCode={handleRead}
        scanThrottleDelay={1500}
        resizeMode="cover"
      />

      {/* Overlay */}
      <View style={S.overlay} pointerEvents="none">
        {/* Dim top */}
        <View style={S.dimTop} />

        {/* Middle row */}
        <View style={[S.dimRow, { height: WIN }]}>
          <View style={S.dimSide} />

          {/* Scan window — four corner brackets */}
          <View style={{ width: WIN, height: WIN }}>
            {/* TL */}
            <View style={[S.corner, { top:0, left:0,
              borderTopWidth:CT, borderLeftWidth:CT, borderTopLeftRadius:4 }]} />
            {/* TR */}
            <View style={[S.corner, { top:0, right:0,
              borderTopWidth:CT, borderRightWidth:CT, borderTopRightRadius:4 }]} />
            {/* BL */}
            <View style={[S.corner, { bottom:0, left:0,
              borderBottomWidth:CT, borderLeftWidth:CT, borderBottomLeftRadius:4 }]} />
            {/* BR */}
            <View style={[S.corner, { bottom:0, right:0,
              borderBottomWidth:CT, borderRightWidth:CT, borderBottomRightRadius:4 }]} />
          </View>

          <View style={S.dimSide} />
        </View>

        {/* Dim bottom + hint */}
        <View style={S.dimBottom}>
          <Text style={S.hint}>Point camera at a QR code</Text>
          <Text style={S.hintSub}>
            Location will be matched automatically after scan
          </Text>
        </View>
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Styles
// ─────────────────────────────────────────────────────────────────────────────
const WIN = 240;
const CT  = 4;
const CS  = 24;
const GREEN = '#00C853';

const S = StyleSheet.create({
  full: { flex: 1, backgroundColor: '#000' },

  // ── Back button ──────────────────────────────────────────────────────
  backBtn: {
    position: 'absolute', top: 50, left: 16, zIndex: 30,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8,
  },
  backBtnTxt: { color: '#fff', fontSize: 16, fontWeight: '600' },

  // ── Overlay ───────────────────────────────────────────────────────────
  overlay: { ...StyleSheet.absoluteFillObject },
  dimTop:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.60)' },
  dimRow:    { flexDirection: 'row' },
  dimSide:   { flex: 1, backgroundColor: 'rgba(0,0,0,0.60)' },
  dimBottom: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.60)',
    alignItems: 'center', justifyContent: 'center',
    paddingTop: 24, paddingHorizontal: 28,
  },

  // ── Corner brackets ───────────────────────────────────────────────────
  corner: {
    position: 'absolute',
    width: CS, height: CS,
    borderColor: GREEN,
  },

  // ── Hints ─────────────────────────────────────────────────────────────
  hint: {
    color: '#fff', fontSize: 16, fontWeight: '600',
    letterSpacing: 0.3, marginBottom: 8, textAlign: 'center',
  },
  hintSub: {
    color: 'rgba(255,255,255,0.65)', fontSize: 12,
    textAlign: 'center', lineHeight: 18,
  },

  // ── Permission denied view ────────────────────────────────────────────
  deniedWrap: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#060614', padding: 32,
  },
  deniedIcon:  { fontSize: 56, marginBottom: 16 },
  deniedTitle: { fontSize: 20, fontWeight: '700', color: '#fff', marginBottom: 8, textAlign: 'center' },
  deniedSub:   { fontSize: 14, color: '#7a7a9a', textAlign: 'center', lineHeight: 22, marginBottom: 28 },
  settingsBtn: {
    backgroundColor: GREEN, paddingHorizontal: 36, paddingVertical: 14,
    borderRadius: 12, marginBottom: 12,
  },
  settingsBtnTxt: { color: '#fff', fontSize: 16, fontWeight: '700' },
  backBtn2: { paddingVertical: 10, paddingHorizontal: 24 },
  backBtn2Txt: { color: '#7a7a9a', fontSize: 15 },
});
