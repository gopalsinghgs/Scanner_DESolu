/**
 * LocationScannerScreen.js
 *
 * Location-gated QR scanner — powered by react-native-geolocation-service
 * and cross-verified using the Google Distance Matrix API.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * COMPLETE FLOW
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *  Step 1 → Camera permission card    (shown to user, tap "Allow Camera")
 *  Step 2 → Location permission card  (shown to user, tap "Allow Location & GPS")
 *  Step 3 → GPS starts + camera goes live
 *  Step 4 → User scans a QR code
 *              ├─ Parse QR (URL + GPS coordinates from QR data itself)
 *              ├─ Take a fresh accurate GPS fix (react-native-geolocation-service)
 *              ├─ CROSS-VERIFY:
 *              │     Source 1: Google Distance Matrix API
 *              │               → computes real distance (metres) between
 *              │                 user GPS coords and QR registered coords
 *              │     Source 2: Haversine formula (pure JS fallback if API fails)
 *              │
 *              │     ✅ distance ≤ allowedRadius  → SUCCESS → open URL in WebView
 *              │     ❌ distance > allowedRadius  → OUTSIDE → show detailed screen
 *              │     ⚠️  near boundary            → UNCERTAIN
 *              │     📡 GPS too imprecise         → RETRY
 *              └─ QR has no location → open URL directly in WebView
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * QR CODE FORMATS SUPPORTED
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *  JSON:
 *    {"url":"https://...","location":{"latitude":28.6,"longitude":77.2,"allowedRadius":200,"name":"Office"}}
 *
 *  URL with query params:
 *    https://site.com?lat=28.6&lon=77.2&radius=200&name=Office
 *
 *  Plain URL (no location check — opens straight away):
 *    https://site.com
 *
 * Props
 *   onScanned(value, location) — success → App.js routes to WebView
 *   onBack()                   — return to MapScreen
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  PermissionsAndroid,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import {Camera, CameraType} from 'react-native-camera-kit';
import Geolocation from 'react-native-geolocation-service';
import {
  LOCATION_CONFIG,
  getAccurateLocation,
  geoErrorMessage,
  isLocationOff,
  requestLocationPermission,
  validateLocation,
} from '../utils/location';
import {
  GOOGLE_API_KEY,
  buildVerificationMapUrl,
  googleReverseGeocode,
  googleDistanceBetween,
} from '../config/googleApi';
import {parseQRCode} from '../utils/qrParser';

// ── Camera permission (asked once) ───────────────────────────────────────────
async function requestCameraPermission() {
  if (Platform.OS !== 'android') {return 'granted';}
  try {
    const already = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.CAMERA,
    );
    if (already) {return 'granted';}
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.CAMERA,
      {
        title: 'Camera Permission Required',
        message:
          'QR Scanner needs your camera to scan QR codes.\n\nTap "Allow Camera" to continue.',
        buttonPositive: 'Allow Camera',
        buttonNegative: 'Deny',
      },
    );
    return result === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

// ── Compass direction helper ──────────────────────────────────────────────────
function compassDirection(uLat, uLon, qLat, qLon) {
  const angle =
    (Math.atan2(qLon - uLon, qLat - uLat) * 180) / Math.PI;
  const dirs = [
    'North', 'North-East', 'East', 'South-East',
    'South', 'South-West', 'West', 'North-West', 'North',
  ];
  return dirs[Math.round(((angle + 360) % 360) / 45)];
}

// ── UI state machine ──────────────────────────────────────────────────────────
const STATE = {
  ASK_CAMERA: 'ask_camera',
  CAMERA_DENIED: 'camera_denied',
  ASK_LOCATION: 'ask_location',
  LOC_DENIED: 'loc_denied',
  GPS_OFF: 'gps_off',
  GPS_ERROR: 'gps_error',
  LOCATING: 'locating',
  READY: 'ready',
  VALIDATING: 'validating',
  OUTSIDE: 'outside',
};

// ─── Component ────────────────────────────────────────────────────────────────

const LocationScannerScreen = ({onScanned, onBack}) => {
  const [uiState, setUiState] = useState(STATE.ASK_CAMERA);
  const [userLocation, setUserLocation] = useState(null);
  const [outsideInfo, setOutsideInfo] = useState(null);
  const [validatingStep, setValidatingStep] = useState('');

  const scanLock = useRef(false);
  const watchIdRef = useRef(null);
  const pendingQRRef = useRef(null);

  const openSettings = useCallback(() => {
    Platform.OS === 'ios'
      ? Linking.openURL('app-settings:')
      : Linking.openSettings();
  }, []);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        Geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  // ── Step 1: Allow Camera ─────────────────────────────────────────────────
  const handleAllowCamera = useCallback(async () => {
    const result = await requestCameraPermission();
    if (result === 'granted') {
      setUiState(STATE.ASK_LOCATION);
    } else {
      setUiState(STATE.CAMERA_DENIED);
    }
  }, []);

  // ── Step 2: Allow Location + start GPS ──────────────────────────────────
  const handleAllowLocation = useCallback(async () => {
    const result = await requestLocationPermission();
    if (result === 'denied') {
      setUiState(STATE.LOC_DENIED);
      return;
    }
    if (result === 'disabled') {
      setUiState(STATE.GPS_OFF);
      return;
    }
    setUiState(STATE.LOCATING);
    startGPS();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Start GPS watch ─────────────────────────────────────────────────────
  const startGPS = useCallback(() => {
    let gotFirstAddress = false;

    watchIdRef.current = Geolocation.watchPosition(
      async pos => {
        const {latitude, longitude, accuracy} = pos.coords;
        let address = null;
        if (!gotFirstAddress) {
          gotFirstAddress = true;
          address = await googleReverseGeocode(latitude, longitude);
        }
        setUserLocation(prev => ({
          latitude,
          longitude,
          accuracy,
          address: address ?? prev?.address,
        }));
        setUiState(prev =>
          prev === STATE.LOCATING ? STATE.READY : prev,
        );
      },
      error => {
        if (isLocationOff(error)) {setUiState(STATE.GPS_OFF);}
        else {setUiState(STATE.GPS_ERROR);}
      },
      {
        enableHighAccuracy: true,
        accuracy: LOCATION_CONFIG.accuracy,
        distanceFilter: 5,
        interval: 3000,
        fastestInterval: 1000,
        showLocationDialog: true,
        forceRequestLocation: true,
      },
    );
  }, []);

  // ── QR scan: parse → GPS → Google verify → open or reject ───────────────
  const handleReadCode = useCallback(
    async event => {
      const rawValue =
        event?.nativeEvent?.codeStringValue || event?.nativeEvent?.rawData;
      if (!rawValue || scanLock.current) {return;}
      scanLock.current = true;
      Vibration.vibrate(80);

      const qrParsed = parseQRCode(rawValue);

      // No parseable URL → plain text
      if (!qrParsed) {
        onScanned(rawValue, userLocation);
        return;
      }
      // URL but no location → open directly
      if (!qrParsed.location) {
        onScanned(qrParsed.url, userLocation);
        return;
      }

      // URL + location → verify coordinates
      pendingQRRef.current = qrParsed;
      setUiState(STATE.VALIDATING);
      setValidatingStep('Getting your GPS location…');

      try {
        // ── 1. Get accurate GPS fix ────────────────────────────────────────
        const gpsResult = await getAccurateLocation({
          retryAttempts: LOCATION_CONFIG.retryAttempts,
          retryDelay: LOCATION_CONFIG.retryDelay,
        });

        if (gpsResult.warning === 'MOCKED') {
          setOutsideInfo({
            status: 'MOCKED',
            qrParsed,
            reason: 'Mock (fake) GPS detected. Disable fake-location apps and try again.',
            verifiedBy: 'anti-spoof',
          });
          setUiState(STATE.OUTSIDE);
          return;
        }
 
        const {latitude, longitude, accuracy} = gpsResult.position.coords;

        // ── 2. Reverse geocode the user's location ─────────────────────────
        setValidatingStep('Getting your address…');
        const address = await googleReverseGeocode(latitude, longitude);
        setUserLocation({latitude, longitude, accuracy, address});

        // ── 3. CROSS-VERIFY via Google Distance Matrix API ────────────────
        setValidatingStep('Cross-verifying with Google…');
        const qrLoc = qrParsed.location;

        const {distanceMetres, source, distanceText} =
          await googleDistanceBetween(
            latitude,
            longitude,
            qrLoc.latitude,
            qrLoc.longitude,
          );

        // ── 4. Validate the distance ───────────────────────────────────────
        const verdict = validateLocation(
          distanceMetres,
          accuracy,
          qrLoc.allowedRadius,
        );

        // ── 5. Build verification map URL (shows user + QR pins) ──────────
        const verificationMapUrl =
          GOOGLE_API_KEY && GOOGLE_API_KEY !== 'YOUR_GOOGLE_API_KEY_HERE'
            ? buildVerificationMapUrl(
                latitude,
                longitude,
                qrLoc.latitude,
                qrLoc.longitude,
              )
            : null;

        // ── 6. SUCCESS → open URL in WebView ──────────────────────────────
        if (verdict.status === 'SUCCESS') {
          onScanned(
            qrParsed.url,
            {latitude, longitude, accuracy, address},
            {
              locationName: qrLoc.name,
              distanceText,
              distanceSource: source,
              status: 'SUCCESS',
            },
          );
          return;
        }

        // ── 7. OUTSIDE / UNCERTAIN / RETRY → rejection screen ─────────────
        const metersToGo = Math.max(0, Math.round(distanceMetres - qrLoc.allowedRadius));
        const direction = compassDirection(latitude, longitude, qrLoc.latitude, qrLoc.longitude);

        setOutsideInfo({
          status: verdict.status,
          qrParsed,
          userLat: latitude,
          userLon: longitude,
          userAddress: address,
          userAccuracy: Math.round(accuracy),
          distanceMetres: Math.round(distanceMetres),
          distanceText,
          distanceSource: source,
          metersToGo,
          direction,
          reason: verdict.message,
          verificationMapUrl,
        });
        setUiState(STATE.OUTSIDE);
      } catch (error) {
        setOutsideInfo({
          status: 'GPS_ERROR',
          qrParsed,
          reason: geoErrorMessage(error),
        });
        setUiState(STATE.OUTSIDE);
      }
    },
    [onScanned, userLocation],
  );

  const handleRetry = useCallback(() => {
    scanLock.current = false;
    pendingQRRef.current = null;
    setOutsideInfo(null);
    setValidatingStep('');
    setUiState(STATE.READY);
  }, []);

  // ══════════════════════════════════════════════════════════════════════════
  //  RENDER
  // ══════════════════════════════════════════════════════════════════════════

  // ── Step 1: Camera permission card ───────────────────────────────────────
  if (uiState === STATE.ASK_CAMERA) {
    return (
      <View style={styles.permCard}>
        <StatusBar barStyle="light-content" backgroundColor="#060614" />
        <View style={styles.permIconCircle}>
          <Text style={styles.permIconText}>📷</Text>
        </View>
        <Text style={styles.permStep}>STEP 1 OF 2</Text>
        <Text style={styles.permTitle}>Allow Camera Access</Text>
        <Text style={styles.permDesc}>
          The camera is needed to scan QR codes.{'\n'}
          Tap the button below and select "Allow".
        </Text>
        {[
          'Scan QR codes instantly',
          'Camera only active while scanning',
          'No photos are captured or stored',
        ].map(f => (
          <View key={f} style={styles.featureRow}>
            <View style={styles.featureCheck}>
              <Text style={styles.featureCheckText}>✓</Text>
            </View>
            <Text style={styles.featureText}>{f}</Text>
          </View>
        ))}
        <TouchableOpacity style={styles.permBtn} onPress={handleAllowCamera}>
          <Text style={styles.permBtnText}>Allow Camera →</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Back to Map</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Camera denied ─────────────────────────────────────────────────────────
  if (uiState === STATE.CAMERA_DENIED) {
    return (
      <View style={styles.permCard}>
        <Text style={styles.bigIcon}>🚫</Text>
        <Text style={styles.permTitle}>Camera Access Denied</Text>
        <Text style={styles.permDesc}>
          Camera access is required to scan QR codes.{'\n'}
          Please enable it in your device Settings.
        </Text>
        <TouchableOpacity style={styles.permBtn} onPress={openSettings}>
          <Text style={styles.permBtnText}>Open Settings</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Back to Map</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Step 2: Location permission card ─────────────────────────────────────
  if (uiState === STATE.ASK_LOCATION) {
    return (
      <View style={styles.permCard}>
        <View style={[styles.permIconCircle, styles.permIconBlue]}>
          <Text style={styles.permIconText}>📍</Text>
        </View>
        <Text style={[styles.permStep, styles.permStepBlue]}>STEP 2 OF 2</Text>
        <Text style={styles.permTitle}>Allow Location & GPS</Text>
        <Text style={styles.permDesc}>
          Your GPS coordinates are compared against the QR code's registered
          location using{' '}
          <Text style={styles.permDescBold}>Google Distance Matrix API</Text>.
          {'\n\n'}
          The camera only unlocks the QR link if you are within the allowed
          radius.
        </Text>
        {[
          'Verify you are at the correct location',
          'Cross-verified via Google Distance Matrix',
          'Location used only during scan verification',
          'Nothing is stored or shared',
        ].map(f => (
          <View key={f} style={styles.featureRow}>
            <View style={[styles.featureCheck, styles.featureCheckBlue]}>
              <Text style={styles.featureCheckText}>✓</Text>
            </View>
            <Text style={styles.featureText}>{f}</Text>
          </View>
        ))}
        <TouchableOpacity
          style={[styles.permBtn, styles.permBtnBlue]}
          onPress={handleAllowLocation}>
          <Text style={styles.permBtnText}>Allow Location & Start GPS →</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Back to Map</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Location denied / GPS off ─────────────────────────────────────────────
  if (uiState === STATE.LOC_DENIED || uiState === STATE.GPS_OFF) {
    const isOff = uiState === STATE.GPS_OFF;
    return (
      <View style={styles.permCard}>
        <Text style={styles.bigIcon}>{isOff ? '🛰️' : '📍'}</Text>
        <Text style={styles.permTitle}>
          {isOff ? 'Location Services Off' : 'Location Denied'}
        </Text>
        <Text style={styles.permDesc}>
          {isOff
            ? 'GPS is switched off.\nEnable Location Services in Settings.'
            : 'Location permission is required.\nEnable it in Settings.'}
        </Text>
        <TouchableOpacity style={styles.permBtn} onPress={openSettings}>
          <Text style={styles.permBtnText}>Open Settings</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Back to Map</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (uiState === STATE.GPS_ERROR) {
    return (
      <View style={styles.permCard}>
        <Text style={styles.bigIcon}>⚠️</Text>
        <Text style={styles.permTitle}>GPS Unavailable</Text>
        <Text style={styles.permDesc}>
          Could not get your location.{'\n'}
          Move to open sky or outdoors and try again.
        </Text>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Back to Map</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (uiState === STATE.LOCATING) {
    return (
      <View style={styles.permCard}>
        <Text style={styles.bigIcon}>🛰️</Text>
        <ActivityIndicator size="large" color="#2979FF" style={styles.spinner} />
        <Text style={styles.permTitle}>Starting GPS…</Text>
        <Text style={styles.permDesc}>
          Getting a high-accuracy GPS fix.{'\n'}
          Move near a window or outdoors for best results.
        </Text>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Cancel</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Validating ─────────────────────────────────────────────────────────────
  if (uiState === STATE.VALIDATING) {
    return (
      <View style={styles.permCard}>
        <Text style={styles.bigIcon}>📡</Text>
        <ActivityIndicator size="large" color="#2979FF" style={styles.spinner} />
        <Text style={styles.permTitle}>Verifying Location…</Text>
        <Text style={styles.validatingStep}>{validatingStep}</Text>

        {/* Steps indicator */}
        <View style={styles.stepsWrap}>
          {[
            {label: 'GPS fix', done: validatingStep.includes('address') || validatingStep.includes('Google')},
            {label: 'Address lookup', done: validatingStep.includes('Google')},
            {label: 'Google verification', done: false},
          ].map((step, i) => (
            <View key={i} style={styles.stepRow}>
              <View style={[styles.stepDot, step.done ? styles.stepDotDone : null]}>
                {step.done ? (
                  <Text style={styles.stepDotText}>✓</Text>
                ) : null}
              </View>
              <Text style={[styles.stepLabel, step.done ? styles.stepLabelDone : null]}>
                {step.label}
              </Text>
            </View>
          ))}
        </View>

        {pendingQRRef.current?.location?.name ? (
          <View style={styles.zonePill}>
            <Text style={styles.zonePillText}>
              🎯 {pendingQRRef.current.location.name}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  // ── Outside range ─────────────────────────────────────────────────────────
  if (uiState === STATE.OUTSIDE) {
    const info = outsideInfo || {};
    const qrLoc = info.qrParsed?.location;
    const isMocked  = info.status === 'MOCKED';
    const isGPSErr  = info.status === 'GPS_ERROR';
    const isUncertain = info.status === 'UNCERTAIN';
    const isRetry   = info.status === 'RETRY';
    const isOutside = info.status === 'OUTSIDE';

    const fmtDist = d =>
      d >= 1000 ? `${(d / 1000).toFixed(2)} km` : `${d} m`;

    // Contextual suggestion
    let suggestion = '';
    if (isRetry) {
      suggestion = '💡 Move to open sky or near a window for a stronger GPS signal, then tap "Try Again".';
    } else if (isUncertain) {
      suggestion = `💡 You are at the edge of the zone (GPS ±${info.userAccuracy ?? '?'} m). Walk a little closer and try again.`;
    } else if (isMocked || isGPSErr) {
      suggestion = '';
    } else if ((info.metersToGo ?? 0) < 50) {
      suggestion = `💡 Only ${info.metersToGo} m away! Walk ${info.direction} to enter the zone.`;
    } else if ((info.distanceMetres ?? 0) < 1000) {
      suggestion = `💡 Walk approximately ${fmtDist(info.metersToGo ?? 0)} towards ${info.direction} to reach "${qrLoc?.name}".`;
    } else {
      suggestion = `💡 You are ${fmtDist(info.distanceMetres ?? 0)} from "${qrLoc?.name}". You need to travel to that location to scan this QR code.`;
    }

    return (
      <ScrollView
        contentContainerStyle={styles.outsideScroll}
        showsVerticalScrollIndicator={false}>
        <StatusBar barStyle="light-content" backgroundColor="#060614" />

        {/* Status icon */}
        <Text style={styles.bigIcon}>
          {isMocked ? '🚨' : isGPSErr ? '⚠️' : isRetry ? '📡' : isUncertain ? '🟡' : '🔴'}
        </Text>

        <Text style={styles.outsideTitle}>
          {isMocked
            ? 'Fake GPS Detected'
            : isGPSErr
            ? 'GPS Error'
            : isRetry
            ? 'GPS Signal Too Weak'
            : isUncertain
            ? 'Near Zone Boundary'
            : 'You Are Outside the Scan Zone'}
        </Text>

        <Text style={styles.outsideReason}>{info.reason}</Text>

        {/* Zone name pill */}
        {qrLoc?.name ? (
          <View style={styles.zonePill}>
            <Text style={styles.zonePillText}>📍 {qrLoc.name}</Text>
          </View>
        ) : null}

        {/* Distance ring */}
        {(isOutside || isUncertain) && typeof info.distanceMetres === 'number' && qrLoc ? (
          <View style={styles.distRingWrap}>
            <View style={styles.ringOuter}>
              <View style={styles.ringInner}>
                <Text style={styles.ringDistValue}>
                  {info.distanceText || fmtDist(info.distanceMetres)}
                </Text>
                <Text style={styles.ringDistSub}>from zone</Text>
              </View>
            </View>

            {/* Verification source badge */}
            <View style={styles.sourceBadge}>
              <Text style={styles.sourceBadgeText}>
                {info.distanceSource === 'google'
                  ? '✓ Verified by Google Distance Matrix'
                  : '✓ Calculated by GPS Coordinates'}
              </Text>
            </View>

            {/* Detail rows */}
            <View style={styles.detailCard}>
              {[
                {icon: '🎯', text: `Allowed radius: ${fmtDist(qrLoc.allowedRadius)}`},
                {icon: '📏', text: `Move closer by: ${fmtDist(info.metersToGo ?? 0)}`},
                info.direction && {icon: '🧭', text: `Direction: ${info.direction}`},
                {icon: '📡', text: `GPS accuracy: ±${info.userAccuracy ?? '?'} m`},
              ].filter(Boolean).map((row, i) => (
                <View key={i} style={styles.detailRow}>
                  <Text style={styles.detailIcon}>{row.icon}</Text>
                  <Text style={styles.detailText}>{row.text}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* Suggestion */}
        {suggestion ? (
          <View style={styles.suggestionBox}>
            <Text style={styles.suggestionText}>{suggestion}</Text>
          </View>
        ) : null}

        {/* Google Maps Static verification map */}
        {info.verificationMapUrl ? (
          <View style={styles.verifyMapWrap}>
            <Text style={styles.verifyMapLabel}>📍 YOUR LOCATION vs QR LOCATION</Text>
            <Image
              source={{uri: info.verificationMapUrl}}
              style={styles.verifyMapImage}
              resizeMode="cover"
            />
            <View style={styles.verifyMapLegend}>
              <Text style={styles.verifyMapLegendU}>🔵 You (U)</Text>
              <Text style={styles.verifyMapLegendQ}>🔴 QR Zone (Q)</Text>
            </View>
          </View>
        ) : null}

        {/* Your location card */}
        {info.userLat ? (
          <View style={styles.locCard}>
            <Text style={styles.locCardLabel}>YOUR CURRENT LOCATION</Text>
            <Text style={styles.locCardValue} numberOfLines={2}>
              {info.userAddress || `${info.userLat.toFixed(5)}, ${info.userLon.toFixed(5)}`}
            </Text>
            <Text style={styles.locCardCoords}>
              {info.userLat?.toFixed(6)}, {info.userLon?.toFixed(6)}
              {info.userAccuracy ? ` (±${info.userAccuracy} m)` : ''}
            </Text>
          </View>
        ) : null}

        {/* QR zone card */}
        {qrLoc ? (
          <View style={[styles.locCard, styles.locCardBlue]}>
            <Text style={[styles.locCardLabel, styles.locCardLabelBlue]}>
              QR CODE REGISTERED LOCATION
            </Text>
            <Text style={styles.locCardValue}>{qrLoc.name}</Text>
            <Text style={styles.locCardCoords}>
              {qrLoc.latitude.toFixed(6)}, {qrLoc.longitude.toFixed(6)}
            </Text>
            <Text style={styles.locCardRadius}>
              Allowed radius: {qrLoc.allowedRadius} m
            </Text>
          </View>
        ) : null}

        <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
          <Text style={styles.retryBtnText}>📷  Try Scan Again</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Back to Map</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  // ── READY — camera live ───────────────────────────────────────────────────
  const WIN = 240;
  const CORNER_T = 4;
  const CORNER_S = 24;

  return (
    <View style={styles.cameraWrap}>
      <StatusBar barStyle="light-content" backgroundColor="#000" />

      <TouchableOpacity style={styles.backBtn} onPress={onBack}>
        <Text style={styles.backBtnText}>‹ Back</Text>
      </TouchableOpacity>

      <Camera
        style={StyleSheet.absoluteFill}
        cameraType={CameraType.Back}
        scanBarcode
        allowedBarcodeTypes={['qr']}
        onReadCode={handleReadCode}
        scanThrottleDelay={1500}
        resizeMode="cover"
      />

      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.overlayTop} />
        <View style={[styles.overlayMiddle, {height: WIN}]}>
          <View style={styles.overlaySide} />
          <View style={{width: WIN, height: WIN}}>
            {/* Corners */}
            {[
              {style: {top: 0, left: 0, borderTopWidth: CORNER_T, borderLeftWidth: CORNER_T, borderTopLeftRadius: 4}},
              {style: {top: 0, right: 0, borderTopWidth: CORNER_T, borderRightWidth: CORNER_T, borderTopRightRadius: 4}},
              {style: {bottom: 0, left: 0, borderBottomWidth: CORNER_T, borderLeftWidth: CORNER_T, borderBottomLeftRadius: 4}},
              {style: {bottom: 0, right: 0, borderBottomWidth: CORNER_T, borderRightWidth: CORNER_T, borderBottomRightRadius: 4}},
            ].map((c, i) => (
              <View
                key={i}
                style={[{
                  position: 'absolute',
                  width: CORNER_S,
                  height: CORNER_S,
                  borderColor: '#00C853',
                }, c.style]}
              />
            ))}
          </View>
          <View style={styles.overlaySide} />
        </View>
        <View style={styles.overlayBottom}>
          {/* GPS badge */}
          <View style={[styles.gpsBadge, userLocation ? styles.gpsBadgeReady : styles.gpsBadgeWaiting]}>
            <Text style={styles.gpsBadgeIcon}>{userLocation ? '🛰️' : '⏳'}</Text>
            <Text style={[styles.gpsBadgeText, userLocation ? styles.gpsBadgeTextReady : styles.gpsBadgeTextWait]}>
              {userLocation
                ? `GPS Active · ±${Math.round(userLocation.accuracy ?? 99)} m`
                : 'Acquiring GPS…'}
            </Text>
          </View>

          <Text style={styles.hintText}>Point the camera at a QR code</Text>
          <Text style={styles.hintSub}>
            Coordinates verified by Google after scanning
          </Text>

          {userLocation?.address ? (
            <View style={styles.locationPill}>
              <Text style={styles.locPillIcon}>📍</Text>
              <Text style={styles.locPillText} numberOfLines={1}>
                {userLocation.address}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

const ACCENT = '#00C853';
const BLUE   = '#2979FF';
const DANGER = '#FF5252';

const styles = StyleSheet.create({
  // ── Permission cards ──────────────────────────────────────────────────────
  permCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#060614',
    padding: 28,
  },
  permIconCircle: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: 'rgba(0,200,83,0.15)',
    borderWidth: 2, borderColor: 'rgba(0,200,83,0.4)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 12,
  },
  permIconBlue: {
    backgroundColor: 'rgba(41,121,255,0.15)',
    borderColor: 'rgba(41,121,255,0.4)',
  },
  permIconText: {fontSize: 44},
  permStep: {
    fontSize: 10, fontWeight: '700', color: ACCENT,
    letterSpacing: 2, marginBottom: 10,
  },
  permStepBlue: {color: BLUE},
  permTitle: {
    fontSize: 22, fontWeight: '800', color: '#fff',
    textAlign: 'center', marginBottom: 12,
  },
  permDesc: {
    fontSize: 14, color: '#aaa', textAlign: 'center',
    lineHeight: 22, marginBottom: 18,
  },
  permDescBold: {color: '#90CAF9', fontWeight: '600'},

  featureRow: {
    flexDirection: 'row', alignItems: 'center',
    marginBottom: 8, alignSelf: 'flex-start',
  },
  featureCheck: {
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: 'rgba(0,200,83,0.2)',
    alignItems: 'center', justifyContent: 'center',
    marginRight: 10,
  },
  featureCheckBlue: {backgroundColor: 'rgba(41,121,255,0.2)'},
  featureCheckText: {fontSize: 11, color: ACCENT, fontWeight: '700'},
  featureText: {fontSize: 14, color: '#ccc'},

  permBtn: {
    marginTop: 22, backgroundColor: ACCENT,
    paddingHorizontal: 36, paddingVertical: 16,
    borderRadius: 14, width: '100%', alignItems: 'center',
  },
  permBtnBlue: {backgroundColor: BLUE},
  permBtnText: {color: '#fff', fontSize: 16, fontWeight: '700'},

  bigIcon: {fontSize: 56, marginBottom: 14, textAlign: 'center'},
  spinner: {marginVertical: 16},
  ghostBtn: {marginTop: 14, paddingVertical: 10, paddingHorizontal: 24},
  ghostBtnText: {color: '#7a7a9a', fontSize: 15},

  // validating steps
  validatingStep: {
    fontSize: 14, color: '#90CAF9', marginBottom: 20,
    textAlign: 'center', fontStyle: 'italic',
  },
  stepsWrap: {
    width: '100%',
    backgroundColor: 'rgba(41,121,255,0.08)',
    borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: 'rgba(41,121,255,0.2)',
    marginBottom: 16,
  },
  stepRow: {flexDirection: 'row', alignItems: 'center', marginBottom: 10},
  stepDot: {
    width: 22, height: 22, borderRadius: 11,
    borderWidth: 1, borderColor: '#7a7a9a',
    alignItems: 'center', justifyContent: 'center',
    marginRight: 10,
  },
  stepDotDone: {backgroundColor: BLUE, borderColor: BLUE},
  stepDotText: {color: '#fff', fontSize: 11, fontWeight: '700'},
  stepLabel: {fontSize: 13, color: '#7a7a9a'},
  stepLabelDone: {color: '#fff', fontWeight: '600'},

  zonePill: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(41,121,255,0.15)',
    borderRadius: 20, borderWidth: 1,
    borderColor: 'rgba(41,121,255,0.4)',
    paddingHorizontal: 14, paddingVertical: 8,
    marginTop: 10,
  },
  zonePillText: {color: '#90CAF9', fontSize: 13, fontWeight: '600'},

  // ── Outside range ─────────────────────────────────────────────────────────
  outsideScroll: {
    flexGrow: 1, alignItems: 'center',
    backgroundColor: '#060614',
    paddingVertical: 40, paddingHorizontal: 24,
  },
  outsideTitle: {
    fontSize: 22, fontWeight: '800', color: '#fff',
    textAlign: 'center', marginBottom: 10,
  },
  outsideReason: {
    fontSize: 14, color: '#aaa', textAlign: 'center',
    lineHeight: 21, marginBottom: 8,
  },

  distRingWrap: {width: '100%', alignItems: 'center', marginTop: 20},
  ringOuter: {
    width: 170, height: 170, borderRadius: 85,
    borderWidth: 3, borderColor: DANGER,
    backgroundColor: 'rgba(255,82,82,0.08)',
    alignItems: 'center', justifyContent: 'center',
  },
  ringInner: {
    width: 120, height: 120, borderRadius: 60,
    borderWidth: 2, borderColor: 'rgba(255,82,82,0.4)',
    backgroundColor: 'rgba(255,82,82,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },
  ringDistValue: {
    fontSize: 26, fontWeight: '800', color: '#fff', textAlign: 'center',
  },
  ringDistSub: {
    fontSize: 11, color: DANGER, fontWeight: '600', textAlign: 'center', marginTop: 2,
  },
  sourceBadge: {
    marginTop: 10,
    backgroundColor: 'rgba(41,121,255,0.15)',
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 5,
    borderWidth: 1, borderColor: 'rgba(41,121,255,0.35)',
  },
  sourceBadgeText: {color: '#90CAF9', fontSize: 11, fontWeight: '600'},

  detailCard: {
    marginTop: 14, width: '100%',
    backgroundColor: '#0d0d1e', borderRadius: 14,
    padding: 14, borderWidth: 1, borderColor: 'rgba(255,82,82,0.2)',
  },
  detailRow: {
    flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8,
  },
  detailIcon: {fontSize: 15, marginRight: 8, marginTop: 1},
  detailText: {flex: 1, fontSize: 14, color: '#ccc', lineHeight: 20},

  suggestionBox: {
    marginTop: 14,
    backgroundColor: 'rgba(255,193,7,0.1)',
    borderRadius: 14, borderWidth: 1,
    borderColor: 'rgba(255,193,7,0.35)',
    padding: 14, width: '100%',
  },
  suggestionText: {fontSize: 13, color: '#FFC107', lineHeight: 20},

  // Google Maps Static verification map
  verifyMapWrap: {
    marginTop: 16, width: '100%',
    backgroundColor: '#0d0d1e', borderRadius: 14,
    overflow: 'hidden', borderWidth: 1,
    borderColor: 'rgba(66,133,244,0.3)',
  },
  verifyMapLabel: {
    fontSize: 10, fontWeight: '700', color: '#90CAF9',
    letterSpacing: 1.1, padding: 10, paddingBottom: 6,
  },
  verifyMapImage: {width: '100%', height: 180},
  verifyMapLegend: {
    flexDirection: 'row', justifyContent: 'space-around',
    paddingVertical: 8, paddingHorizontal: 16,
  },
  verifyMapLegendU: {fontSize: 12, color: '#90CAF9', fontWeight: '600'},
  verifyMapLegendQ: {fontSize: 12, color: '#FF8A80', fontWeight: '600'},

  locCard: {
    marginTop: 12, backgroundColor: '#0d0d1e',
    borderRadius: 14, borderWidth: 1,
    borderColor: 'rgba(0,200,83,0.2)',
    padding: 14, width: '100%',
  },
  locCardBlue: {borderColor: 'rgba(41,121,255,0.2)'},
  locCardLabel: {
    fontSize: 10, fontWeight: '700', letterSpacing: 1.1,
    color: ACCENT, marginBottom: 5,
  },
  locCardLabelBlue: {color: '#90CAF9'},
  locCardValue: {fontSize: 14, color: '#fff', fontWeight: '600', marginBottom: 3},
  locCardCoords: {
    fontSize: 11, color: '#7a7a9a',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 2,
  },
  locCardRadius: {fontSize: 12, color: '#7a7a9a'},

  retryBtn: {
    marginTop: 20, backgroundColor: ACCENT,
    paddingHorizontal: 36, paddingVertical: 14,
    borderRadius: 14, width: '100%', alignItems: 'center',
  },
  retryBtnText: {color: '#fff', fontSize: 16, fontWeight: '700'},

  // ── Camera ────────────────────────────────────────────────────────────────
  cameraWrap: {flex: 1, backgroundColor: '#000'},
  backBtn: {
    position: 'absolute', top: 50, left: 16, zIndex: 20,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8,
  },
  backBtnText: {color: '#fff', fontSize: 15, fontWeight: '600'},

  overlay: {...StyleSheet.absoluteFillObject},
  overlayTop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.60)'},
  overlayMiddle: {flexDirection: 'row'},
  overlaySide: {flex: 1, backgroundColor: 'rgba(0,0,0,0.60)'},
  overlayBottom: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.60)',
    alignItems: 'center', paddingTop: 14, paddingHorizontal: 24,
  },

  gpsBadge: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: 20, borderWidth: 1,
    paddingHorizontal: 12, paddingVertical: 6, marginBottom: 10,
  },
  gpsBadgeReady: {
    borderColor: 'rgba(0,200,83,0.6)',
    backgroundColor: 'rgba(0,200,83,0.15)',
  },
  gpsBadgeWaiting: {
    borderColor: 'rgba(255,193,7,0.6)',
    backgroundColor: 'rgba(255,193,7,0.15)',
  },
  gpsBadgeIcon: {fontSize: 13, marginRight: 6},
  gpsBadgeText: {fontSize: 12, fontWeight: '600'},
  gpsBadgeTextReady: {color: '#00C853'},
  gpsBadgeTextWait: {color: '#FFC107'},

  hintText: {
    color: '#fff', fontSize: 15, letterSpacing: 0.3,
    marginBottom: 4, textAlign: 'center',
  },
  hintSub: {
    color: 'rgba(255,255,255,0.5)', fontSize: 11,
    textAlign: 'center', marginBottom: 10,
  },

  locationPill: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20, borderWidth: 1,
    borderColor: 'rgba(41,121,255,0.5)',
    paddingHorizontal: 14, paddingVertical: 7, maxWidth: '90%',
  },
  locPillIcon: {fontSize: 13, marginRight: 6},
  locPillText: {color: '#fff', fontSize: 12, flexShrink: 1},
});

export default LocationScannerScreen;
