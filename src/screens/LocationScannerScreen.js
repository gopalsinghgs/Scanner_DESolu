/**
 * LocationScannerScreen.js
 *
 * Location-based QR scanner — powered by react-native-geolocation-service.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * HOW IT WORKS
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Every location and allowed-radius value comes DIRECTLY from the QR code
 * itself — nothing is hardcoded in this file.
 *
 * SUPPORTED QR FORMATS  (see src/utils/qrParser.js for full details)
 *
 *   ① JSON (recommended)
 *      {
 *        "url": "https://your-site.com/page",
 *        "location": {
 *          "latitude": 28.6139,
 *          "longitude": 77.2090,
 *          "allowedRadius": 100,
 *          "name": "Restaurant Entrance"
 *        }
 *      }
 *
 *   ② URL with query params
 *      https://your-site.com?lat=28.6139&lon=77.2090&radius=100&name=Restaurant
 *
 *   ③ Plain URL  (no location check — opens immediately in WebView)
 *      https://your-site.com
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SCAN RESULT FLOW
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *  QR has location?
 *   YES →  get fresh high-accuracy GPS fix (retry up to 3×)
 *           → 3-state accuracy-aware validation:
 *                SUCCESS   → open URL in WebView
 *                OUTSIDE   → show distance + "move Xm closer" suggestion
 *                UNCERTAIN → near boundary, ask to try again
 *                RETRY     → GPS accuracy too low, ask to move outdoors
 *   NO  →  open URL in WebView directly
 *
 *  QR has NO url?
 *   → show plain text result screen (same as regular scan mode)
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Props
 *   onScanned(value, location) — called on success; App.js routes to WebView
 *   onBack()                   — return to HomeScreen
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Dimensions,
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
import {haversineDistance} from '../utils/haversine';
import {parseQRCode} from '../utils/qrParser';

const {width: SCREEN_W} = Dimensions.get('window');

// ── Reverse-geocode (Nominatim) ───────────────────────────────────────────────
async function reverseGeocode(lat, lon) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=14&addressdetails=1`,
      {headers: {'User-Agent': 'QRScannerApp/1.0', 'Accept-Language': 'en'}},
    );
    if (!res.ok) {
      return null;
    }
    const data = await res.json();
    const a = data.address || {};
    const parts = [
      a.road || a.suburb,
      a.city || a.town || a.village || a.county,
      a.state,
      a.country,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : data.display_name || null;
  } catch {
    return null;
  }
}

// ── Camera permission (asked once) ───────────────────────────────────────────
async function requestCameraPermission() {
  if (Platform.OS !== 'android') {
    return 'granted';
  }
  try {
    const already = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.CAMERA,
    );
    if (already) {
      return 'granted';
    }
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

// ── UI state machine ──────────────────────────────────────────────────────────
const STATE = {
  INIT: 'init',             // requesting permissions
  CAM_DENIED: 'cam_denied',
  LOC_DENIED: 'loc_denied',
  GPS_OFF: 'gps_off',
  GPS_ERROR: 'gps_error',
  LOCATING: 'locating',     // waiting for first GPS fix
  READY: 'ready',           // camera is live, waiting to scan
  VALIDATING: 'validating', // QR scanned, getting fresh fix
  OUTSIDE: 'outside',       // user is outside the QR's allowed radius
  UNCERTAIN: 'uncertain',   // near boundary or GPS imprecise
};

// ─── Component ────────────────────────────────────────────────────────────────

const LocationScannerScreen = ({onScanned, onBack}) => {
  const [uiState, setUiState] = useState(STATE.INIT);
  const [userLocation, setUserLocation] = useState(null); // {lat, lon, accuracy, address}
  const [outsideInfo, setOutsideInfo] = useState(null);   // set when OUTSIDE or UNCERTAIN
  /*
   * outsideInfo shape:
   * {
   *   status: 'OUTSIDE' | 'UNCERTAIN' | 'RETRY' | 'MOCKED' | 'GPS_ERROR',
   *   qrParsed: { url, location: { latitude, longitude, allowedRadius, name } },
   *   userLat, userLon, userAccuracy,
   *   distance: number,          // metres
   *   metersToGo: number,        // how much closer to move
   *   direction: string,         // e.g. "2.5 km north-east"
   *   reason: string,
   * }
   */

  const scanLock = useRef(false);
  const watchIdRef = useRef(null);
  const pendingQRRef = useRef(null); // stores parsed QR during VALIDATING

  const openSettings = useCallback(() => {
    Platform.OS === 'ios'
      ? Linking.openURL('app-settings:')
      : Linking.openSettings();
  }, []);

  // ── Compute compass direction from user to QR location ────────────────────
  const getDirection = useCallback((userLat, userLon, qrLat, qrLon) => {
    const dLat = qrLat - userLat;
    const dLon = qrLon - userLon;
    const angle = (Math.atan2(dLon, dLat) * 180) / Math.PI;
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N'];
    const idx = Math.round(((angle + 360) % 360) / 45);
    return directions[idx];
  }, []);

  // ── Main init effect ───────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function init() {
      // 1. Camera permission
      const camPerm = await requestCameraPermission();
      if (cancelled) {
        return;
      }
      if (camPerm === 'denied') {
        setUiState(STATE.CAM_DENIED);
        return;
      }

      // 2. Location permission (asked ONCE — never re-prompts if already set)
      const locPerm = await requestLocationPermission();
      if (cancelled) {
        return;
      }
      if (locPerm === 'denied') {
        setUiState(STATE.LOC_DENIED);
        return;
      }
      if (locPerm === 'disabled') {
        setUiState(STATE.GPS_OFF);
        return;
      }

      // 3. Start high-accuracy GPS watch
      setUiState(STATE.LOCATING);

      watchIdRef.current = Geolocation.watchPosition(
        async pos => {
          if (cancelled) {
            return;
          }
          const {latitude, longitude, accuracy} = pos.coords;

          // Keep userLocation updated for the VALIDATING phase
          const address = userLocation
            ? userLocation.address
            : await reverseGeocode(latitude, longitude);

          if (!cancelled) {
            setUserLocation({latitude, longitude, accuracy, address});
            // Once we have ANY fix → camera becomes ready
            setUiState(prev =>
              prev === STATE.LOCATING ? STATE.READY : prev,
            );
          }
        },
        error => {
          if (cancelled) {
            return;
          }
          if (isLocationOff(error)) {
            setUiState(STATE.GPS_OFF);
          } else {
            setUiState(STATE.GPS_ERROR);
          }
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
    }

    init();

    return () => {
      cancelled = true;
      if (watchIdRef.current !== null) {
        Geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── QR scan handler ───────────────────────────────────────────────────────
  const handleReadCode = useCallback(
    async event => {
      const rawValue =
        event?.nativeEvent?.codeStringValue || event?.nativeEvent?.rawData;
      if (!rawValue || scanLock.current) {
        return;
      }
      scanLock.current = true;
      Vibration.vibrate(80);

      // Parse the QR — extract URL + optional location
      const qrParsed = parseQRCode(rawValue);

      if (!qrParsed) {
        // Not a valid URL-based QR — treat as plain text via regular scan flow
        onScanned(rawValue, userLocation);
        return;
      }

      // ── QR has NO location → open immediately in WebView ─────────────────
      if (!qrParsed.location) {
        onScanned(qrParsed.url, userLocation);
        return;
      }

      // ── QR HAS location → take a fresh GPS fix and validate ───────────────
      pendingQRRef.current = qrParsed;
      setUiState(STATE.VALIDATING);

      try {
        // getAccurateLocation: retries up to 3×, maximumAge 0, forceRequest
        const result = await getAccurateLocation({
          retryAttempts: LOCATION_CONFIG.retryAttempts,
          retryDelay: LOCATION_CONFIG.retryDelay,
        });

        // Anti-spoofing: reject mock GPS (Android `mocked` flag)
        if (result.warning === 'MOCKED') {
          setOutsideInfo({
            status: 'MOCKED',
            qrParsed,
            reason:
              'A mock (fake) GPS location was detected. Please disable any fake-location apps and try again.',
          });
          setUiState(STATE.OUTSIDE);
          return;
        }

        const {latitude, longitude, accuracy} = result.position.coords;
        const address = await reverseGeocode(latitude, longitude);

        // Update running location ref
        setUserLocation({latitude, longitude, accuracy, address});

        const qrLoc = qrParsed.location;
        const dist = haversineDistance(
          latitude,
          longitude,
          qrLoc.latitude,
          qrLoc.longitude,
        );

        const verdict = validateLocation(dist, accuracy, qrLoc.allowedRadius);

        if (verdict.status === 'SUCCESS') {
          // ✅ User is inside the zone → open the URL in WebView
          onScanned(qrParsed.url, {latitude, longitude, accuracy, address});
          return;
        }

        // ❌ Outside / Uncertain / Retry
        const metersToGo = Math.max(0, Math.round(dist - qrLoc.allowedRadius));
        const direction = getDirection(latitude, longitude, qrLoc.latitude, qrLoc.longitude);

        setOutsideInfo({
          status: verdict.status,
          qrParsed,
          userLat: latitude,
          userLon: longitude,
          userAccuracy: Math.round(accuracy),
          distance: Math.round(dist),
          metersToGo,
          direction,
          reason: verdict.message,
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
    [onScanned, userLocation, getDirection],
  );

  // ── Retry after rejection ─────────────────────────────────────────────────
  const handleRetry = useCallback(() => {
    scanLock.current = false;
    pendingQRRef.current = null;
    setOutsideInfo(null);
    setUiState(STATE.READY);
  }, []);

  // ── Shared permission-denied layout ───────────────────────────────────────
  const renderPermDenied = (icon, title, msg) => (
    <ScrollView contentContainerStyle={styles.centred}>
      <Text style={styles.bigIcon}>{icon}</Text>
      <Text style={styles.titleText}>{title}</Text>
      <Text style={styles.infoText}>{msg}</Text>
      <TouchableOpacity style={styles.primaryBtn} onPress={openSettings}>
        <Text style={styles.primaryBtnText}>Open Settings</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
        <Text style={styles.ghostBtnText}>← Go Back</Text>
      </TouchableOpacity>
    </ScrollView>
  );

  // ══════════════════════════════════════════════════════════════════════════
  //  RENDER
  // ══════════════════════════════════════════════════════════════════════════

  if (uiState === STATE.INIT) {
    return (
      <View style={styles.centred}>
        <ActivityIndicator size="large" color="#2979FF" />
        <Text style={styles.infoText}>Requesting permissions…</Text>
      </View>
    );
  }

  if (uiState === STATE.CAM_DENIED) {
    return renderPermDenied(
      '🚫',
      'Camera Permission Required',
      'QR Scanner needs camera access to scan codes.\nPlease enable it in Settings.',
    );
  }

  if (uiState === STATE.LOC_DENIED) {
    return renderPermDenied(
      '📍',
      'Location Permission Required',
      'Location-based QR scanning needs GPS to verify you are within the allowed zone.\nPlease enable Location in Settings.',
    );
  }

  if (uiState === STATE.GPS_OFF) {
    return renderPermDenied(
      '🛰️',
      'Location Services Are Off',
      'GPS is switched off. Please turn on Location in your device settings, then come back.',
    );
  }

  if (uiState === STATE.GPS_ERROR) {
    return (
      <View style={styles.centred}>
        <Text style={styles.bigIcon}>⚠️</Text>
        <Text style={styles.titleText}>GPS Unavailable</Text>
        <Text style={styles.infoText}>
          Could not get your location. Move to open sky and try again.
        </Text>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (uiState === STATE.LOCATING) {
    return (
      <View style={styles.centred}>
        <Text style={styles.bigIcon}>🛰️</Text>
        <ActivityIndicator
          size="large"
          color="#2979FF"
          style={styles.locatingSpinner}
        />
        <Text style={styles.titleText}>Getting Your Location</Text>
        <Text style={styles.infoText}>
          Waiting for a high-accuracy GPS fix…{'\n'}Move near a window or
          outdoors for best results.
        </Text>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (uiState === STATE.VALIDATING) {
    return (
      <View style={styles.centred}>
        <Text style={styles.bigIcon}>📡</Text>
        <ActivityIndicator
          size="large"
          color="#2979FF"
          style={styles.locatingSpinner}
        />
        <Text style={styles.titleText}>Verifying Your Location</Text>
        <Text style={styles.infoText}>
          Getting a fresh GPS reading and checking if you are within the
          allowed zone…
        </Text>
        {pendingQRRef.current?.location?.name ? (
          <View style={styles.qrZonePill}>
            <Text style={styles.qrZonePillText}>
              🎯 {pendingQRRef.current.location.name}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  // ── OUTSIDE / UNCERTAIN / RETRY / MOCKED / GPS_ERROR after scan ───────────
  if (uiState === STATE.OUTSIDE) {
    const info = outsideInfo || {};
    const qrLoc = info.qrParsed?.location;
    const isMocked = info.status === 'MOCKED';
    const isGPSErr = info.status === 'GPS_ERROR';
    const isUncertain = info.status === 'UNCERTAIN';
    const isRetry = info.status === 'RETRY';

    // ── Distance ring visual ──────────────────────────────────────────────
    // Outer ring = user position, inner ring = QR zone radius
    const renderDistanceRing = () => {
      if (!info.distance || !qrLoc) {
        return null;
      }
      const dist = info.distance;
      const radius = qrLoc.allowedRadius;
      const metersToGo = info.metersToGo;

      // Convert meters to a readable label
      const fmtDist = d =>
        d >= 1000 ? `${(d / 1000).toFixed(2)} km` : `${d} m`;

      return (
        <View style={styles.ringWrap}>
          {/* Outer ring — user's current distance */}
          <View style={styles.ringOuter}>
            <View style={styles.ringInner}>
              <Text style={styles.ringDistValue}>{fmtDist(dist)}</Text>
              <Text style={styles.ringDistLabel}>from QR zone</Text>
            </View>
          </View>

          {/* Info rows below the ring */}
          <View style={styles.ringInfo}>
            <View style={styles.ringInfoRow}>
              <Text style={styles.ringInfoIcon}>🎯</Text>
              <Text style={styles.ringInfoText}>
                Allowed radius: {fmtDist(radius)}
              </Text>
            </View>
            <View style={styles.ringInfoRow}>
              <Text style={styles.ringInfoIcon}>📏</Text>
              <Text style={styles.ringInfoText}>
                You need to move{' '}
                <Text style={styles.ringInfoBold}>{fmtDist(metersToGo)} closer</Text>
              </Text>
            </View>
            {info.direction ? (
              <View style={styles.ringInfoRow}>
                <Text style={styles.ringInfoIcon}>🧭</Text>
                <Text style={styles.ringInfoText}>
                  Head{' '}
                  <Text style={styles.ringInfoBold}>{info.direction}</Text>
                  {' '}towards the QR location
                </Text>
              </View>
            ) : null}
            {info.userAccuracy ? (
              <View style={styles.ringInfoRow}>
                <Text style={styles.ringInfoIcon}>📡</Text>
                <Text style={styles.ringInfoText}>
                  GPS accuracy: ±{info.userAccuracy} m
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      );
    };

    // ── Suggestion banner ─────────────────────────────────────────────────
    const renderSuggestion = () => {
      if (!qrLoc || isMocked || isGPSErr) {
        return null;
      }
      const dist = info.distance ?? 0;
      const metersToGo = info.metersToGo ?? 0;
      const dir = info.direction ?? '';

      let suggestion;
      if (isRetry) {
        suggestion =
          '💡 Tip: Move to open sky or near a window for a better GPS signal, then tap "Try Again".';
      } else if (isUncertain) {
        suggestion =
          `💡 You are very close to the zone boundary (±${info.userAccuracy ?? '?'} m GPS accuracy). Move a little closer to "${qrLoc.name}" and try again.`;
      } else if (metersToGo < 50) {
        suggestion = `💡 You are only ${metersToGo} m away! Walk ${dir} and you should enter the zone.`;
      } else if (dist < 500) {
        suggestion = `💡 Walk approximately ${metersToGo} m ${dir} to reach the allowed zone around "${qrLoc.name}".`;
      } else {
        const km = (dist / 1000).toFixed(1);
        suggestion = `💡 You are ${km} km away. The QR zone is at "${qrLoc.name}". You need to travel there before scanning.`;
      }
      return (
        <View style={styles.suggestionBanner}>
          <Text style={styles.suggestionText}>{suggestion}</Text>
        </View>
      );
    };

    return (
      <ScrollView
        contentContainerStyle={styles.outsideContainer}
        showsVerticalScrollIndicator={false}>
        {/* Header */}
        <Text style={styles.bigIcon}>
          {isMocked ? '🔴' : isGPSErr ? '⚠️' : isRetry ? '📡' : isUncertain ? '🟡' : '🔴'}
        </Text>
        <Text style={styles.titleText}>
          {isMocked
            ? 'Fake GPS Detected'
            : isGPSErr
            ? 'GPS Error'
            : isRetry
            ? 'GPS Signal Weak'
            : isUncertain
            ? 'Near Zone Boundary'
            : 'Outside the Scan Zone'}
        </Text>
        <Text style={styles.infoText}>{info.reason}</Text>

        {/* QR zone name */}
        {qrLoc?.name ? (
          <View style={styles.qrZonePill}>
            <Text style={styles.qrZonePillText}>📍 {qrLoc.name}</Text>
          </View>
        ) : null}

        {/* Distance ring with directions */}
        {renderDistanceRing()}

        {/* Suggestion */}
        {renderSuggestion()}

        {/* User location */}
        {info.userLat && info.userLon ? (
          <View style={styles.userLocCard}>
            <Text style={styles.userLocLabel}>YOUR CURRENT LOCATION</Text>
            <Text style={styles.userLocValue}>
              {userLocation?.address
                ? userLocation.address
                : `${info.userLat.toFixed(5)}, ${info.userLon.toFixed(5)}`}
            </Text>
            <Text style={styles.userLocCoords}>
              {info.userLat.toFixed(6)}, {info.userLon.toFixed(6)}{' '}
              {info.userAccuracy ? `(±${info.userAccuracy} m)` : ''}
            </Text>
          </View>
        ) : null}

        {/* QR zone location (the target) */}
        {qrLoc ? (
          <View style={styles.qrLocCard}>
            <Text style={styles.qrLocLabel}>QR REGISTERED LOCATION</Text>
            <Text style={styles.qrLocValue}>{qrLoc.name}</Text>
            <Text style={styles.qrLocCoords}>
              {qrLoc.latitude.toFixed(6)}, {qrLoc.longitude.toFixed(6)}
            </Text>
            <Text style={styles.qrLocRadius}>
              Allowed radius: {qrLoc.allowedRadius} m
            </Text>
          </View>
        ) : null}

        {/* Buttons */}
        <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
          <Text style={styles.retryBtnText}>📷  Try Scan Again</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Go Back</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  // ── READY — camera is live ────────────────────────────────────────────────
  return (
    <View style={styles.container}>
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
          {/* GPS status badge */}
          <View
            style={[
              styles.gpsBadge,
              userLocation ? styles.gpsBadgeReady : styles.gpsBadgeWaiting,
            ]}>
            <Text style={styles.gpsBadgeIcon}>
              {userLocation ? '🛰️' : '⏳'}
            </Text>
            <Text
              style={[
                styles.gpsBadgeText,
                userLocation ? styles.gpsBadgeTextReady : styles.gpsBadgeTextWaiting,
              ]}>
              {userLocation
                ? `GPS ready · ±${Math.round(userLocation.accuracy ?? 99)} m`
                : 'Waiting for GPS…'}
            </Text>
          </View>

          <Text style={styles.hintText}>
            Point the camera at a location-based QR code
          </Text>

          {userLocation?.address ? (
            <View style={styles.locationPill}>
              <Text style={styles.locationIcon}>📍</Text>
              <Text style={styles.locationText} numberOfLines={1}>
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

const WIN = 240;
const CORNER = 24;
const CORNER_T = 4;
const ACCENT = '#2979FF';
const DANGER = '#FF5252';
const SUCCESS_COLOR = '#00C853';

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},

  centred: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0d0d18',
    padding: 28,
  },
  outsideContainer: {
    flexGrow: 1,
    alignItems: 'center',
    backgroundColor: '#0d0d18',
    paddingVertical: 40,
    paddingHorizontal: 24,
  },

  bigIcon: {fontSize: 56, marginBottom: 12},
  titleText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 10,
    textAlign: 'center',
  },
  infoText: {
    fontSize: 15,
    color: '#aaa',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 8,
  },
  locatingSpinner: {marginVertical: 16},

  primaryBtn: {
    marginTop: 24,
    backgroundColor: ACCENT,
    paddingHorizontal: 36,
    paddingVertical: 14,
    borderRadius: 12,
  },
  primaryBtnText: {color: '#fff', fontSize: 16, fontWeight: '700'},
  ghostBtn: {marginTop: 14, paddingVertical: 10, paddingHorizontal: 24},
  ghostBtnText: {color: '#7a7a9a', fontSize: 15},
  retryBtn: {
    marginTop: 20,
    backgroundColor: ACCENT,
    paddingHorizontal: 36,
    paddingVertical: 14,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
  },
  retryBtnText: {color: '#fff', fontSize: 16, fontWeight: '700'},

  // ── QR zone pill ──────────────────────────────────────────────────────────
  qrZonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(41,121,255,0.15)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(41,121,255,0.5)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginTop: 10,
    marginBottom: 4,
  },
  qrZonePillText: {color: '#90CAF9', fontSize: 13, fontWeight: '600'},

  // ── Distance ring ─────────────────────────────────────────────────────────
  ringWrap: {
    marginTop: 20,
    marginBottom: 4,
    alignItems: 'center',
    width: '100%',
  },
  ringOuter: {
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 3,
    borderColor: DANGER,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,82,82,0.08)',
  },
  ringInner: {
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 2,
    borderColor: 'rgba(255,82,82,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,82,82,0.06)',
  },
  ringDistValue: {
    fontSize: 26,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
  },
  ringDistLabel: {
    fontSize: 11,
    color: DANGER,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 2,
  },
  ringInfo: {
    marginTop: 16,
    width: '100%',
    backgroundColor: '#16162a',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,82,82,0.2)',
  },
  ringInfoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  ringInfoIcon: {fontSize: 16, marginRight: 8, marginTop: 1},
  ringInfoText: {flex: 1, fontSize: 14, color: '#ccc', lineHeight: 20},
  ringInfoBold: {fontWeight: '700', color: '#fff'},

  // ── Suggestion banner ─────────────────────────────────────────────────────
  suggestionBanner: {
    marginTop: 16,
    backgroundColor: 'rgba(255,193,7,0.12)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,193,7,0.4)',
    padding: 14,
    width: '100%',
  },
  suggestionText: {
    fontSize: 13,
    color: '#FFC107',
    lineHeight: 20,
    textAlign: 'left',
  },

  // ── User location card ────────────────────────────────────────────────────
  userLocCard: {
    marginTop: 14,
    backgroundColor: '#16162a',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,200,83,0.25)',
    padding: 14,
    width: '100%',
  },
  userLocLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: SUCCESS_COLOR,
    marginBottom: 5,
  },
  userLocValue: {fontSize: 14, color: '#fff', fontWeight: '600', marginBottom: 3},
  userLocCoords: {
    fontSize: 11,
    color: '#7a7a9a',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  // ── QR registered location card ───────────────────────────────────────────
  qrLocCard: {
    marginTop: 10,
    backgroundColor: '#16162a',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(41,121,255,0.25)',
    padding: 14,
    width: '100%',
  },
  qrLocLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: '#90CAF9',
    marginBottom: 5,
  },
  qrLocValue: {fontSize: 14, color: '#fff', fontWeight: '600', marginBottom: 3},
  qrLocCoords: {
    fontSize: 11,
    color: '#7a7a9a',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 3,
  },
  qrLocRadius: {fontSize: 12, color: '#7a7a9a'},

  // ── Back button (live camera) ─────────────────────────────────────────────
  backBtn: {
    position: 'absolute',
    top: 50,
    left: 16,
    zIndex: 20,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  backBtnText: {color: '#fff', fontSize: 15, fontWeight: '600'},

  // ── Overlay ───────────────────────────────────────────────────────────────
  overlay: {...StyleSheet.absoluteFillObject},
  overlayTop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.60)'},
  overlayMiddle: {flexDirection: 'row', height: WIN},
  overlaySide: {flex: 1, backgroundColor: 'rgba(0,0,0,0.60)'},
  scanWindow: {width: WIN, height: WIN},
  overlayBottom: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.60)',
    alignItems: 'center',
    paddingTop: 14,
    paddingHorizontal: 24,
  },

  // GPS badge
  gpsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 10,
  },
  // GPS badge variants
  gpsBadgeReady: {
    borderColor: 'rgba(0,200,83,0.6)',
    backgroundColor: 'rgba(0,200,83,0.15)',
  },
  gpsBadgeWaiting: {
    borderColor: 'rgba(255,193,7,0.6)',
    backgroundColor: 'rgba(255,193,7,0.15)',
  },
  gpsBadgeTextReady: {color: '#00C853'},
  gpsBadgeTextWaiting: {color: '#FFC107'},
  gpsBadgeText: {fontSize: 12, fontWeight: '600'},

  hintText: {
    color: '#fff',
    fontSize: 14,
    letterSpacing: 0.3,
    marginBottom: 10,
    textAlign: 'center',
  },

  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(41,121,255,0.5)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    maxWidth: SCREEN_W - 48,
  },
  locationIcon: {fontSize: 13, marginRight: 6},
  locationText: {color: '#fff', fontSize: 12, flexShrink: 1},

  // ── Scanner corners ───────────────────────────────────────────────────────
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

export default LocationScannerScreen;
