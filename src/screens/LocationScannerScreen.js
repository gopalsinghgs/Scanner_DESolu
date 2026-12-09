/**
 * LocationScannerScreen.js
 *
 * Location-gated QR scanner — validates that the user is INSIDE the
 * polygon zone saved in CoordinatePickerScreen before opening the QR URL.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * FLOW
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *  Step 1 → Camera permission card
 *  Step 2 → Location permission card
 *  Step 3 → GPS starts + camera goes live
 *  Step 4 → User scans a QR code
 *              ├─ Parse QR value
 *              ├─ Take a fresh accurate GPS fix
 *              ├─ Reverse-geocode the user's position (FULL address)
 *              ├─ POLYGON CHECK:
 *              │     isPointInPolygon(userLat, userLon, zoneCoordinates)?
 *              │        ✅  YES → SUCCESS → open URL in WebView
 *              │        ❌  NO  → OUTSIDE → show detailed rejection screen
 *              └─ QR has no URL → plain text result
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SUPPORTED QR FORMATS
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *  JSON:  {"url":"https://...","location":{...}}
 *  URL with params: https://site.com?lat=28.6&lon=77.2&radius=200
 *  Plain URL: https://site.com
 *
 * Props
 *   onScanned(value, location, scanMeta) — success callback
 *   onBack()                             — return to MapScreen
 *   zoneJSON                             — zone config JSON string
 */

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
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
} from '../utils/location';
import {
  GOOGLE_API_KEY,
  googleReverseGeocode,
  googleDistanceBetween,
} from '../config/googleApi';
import {parseQRCode} from '../utils/qrParser';
import {isPointInPolygon, polygonCentroid} from '../utils/polygonValidator';
import {haversineDistance} from '../utils/haversine';

// ── Camera permission ─────────────────────────────────────────────────────────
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
        message: 'QR Scanner needs your camera to scan QR codes.',
        buttonPositive: 'Allow Camera',
        buttonNegative: 'Deny',
      },
    );
    return result === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

// ── Full-address reverse geocoder ─────────────────────────────────────────────
async function fullAddressLookup(lat, lon) {
  // Try Google first
  const googleAddr = await googleReverseGeocode(lat, lon);
  if (googleAddr && googleAddr.length > 15) {
    return googleAddr;
  }
  // Fallback to Nominatim with full detail
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse` +
        `?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
      {
        headers: {
          'User-Agent': 'QRScannerApp/1.0',
          'Accept-Language': 'en',
        },
      },
    );
    if (!res.ok) {return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;}
    const data = await res.json();
    const a = data.address || {};
    const parts = [
      a.house_number && a.road
        ? `${a.house_number}, ${a.road}`
        : a.road || a.pedestrian || a.footway,
      a.neighbourhood || a.suburb || a.quarter,
      a.city_district,
      a.city || a.town || a.village || a.hamlet || a.county,
      a.state_district,
      a.state,
      a.postcode,
      a.country,
    ]
      .filter(Boolean)
      .join(', ');
    return parts || data.display_name || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  } catch {
    return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  }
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

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────

const LocationScannerScreen = ({onScanned, onBack, zoneJSON}) => {
  const [uiState, setUiState] = useState(STATE.ASK_CAMERA);
  const [userLocation, setUserLocation] = useState(null);
  const [outsideInfo, setOutsideInfo] = useState(null);
  const [validatingStep, setValidatingStep] = useState('');

  const scanLock = useRef(false);
  const watchIdRef = useRef(null);

  // Parse zone coordinates from JSON once
  const zoneCoords = useMemo(() => {
    try {
      const parsed = JSON.parse(zoneJSON || '{}');
      const list = parsed.coordinates || [];
      if (list.length >= 8) {
        return list.map(c => ({latitude: c.latitude, longitude: c.longitude}));
      }
      return null;
    } catch {
      return null;
    }
  }, [zoneJSON]);

  // Zone centroid — used for distance display when outside
  const zoneCentroid = useMemo(
    () => (zoneCoords ? polygonCentroid(zoneCoords) : null),
    [zoneCoords],
  );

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

  // ── Step 1: Allow Camera ──────────────────────────────────────────────────
  const handleAllowCamera = useCallback(async () => {
    const result = await requestCameraPermission();
    setUiState(result === 'granted' ? STATE.ASK_LOCATION : STATE.CAMERA_DENIED);
  }, []);

  // ── Step 2: Allow Location + start GPS ───────────────────────────────────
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

  // ── Start GPS watch ──────────────────────────────────────────────────────
  const startGPS = useCallback(() => {
    let gotFirstAddress = false;

    watchIdRef.current = Geolocation.watchPosition(
      async pos => {
        const {latitude, longitude, accuracy} = pos.coords;
        let address = null;
        if (!gotFirstAddress) {
          gotFirstAddress = true;
          address = await fullAddressLookup(latitude, longitude);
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

  // ── QR scan: parse → GPS → polygon check → open or reject ───────────────
  const handleReadCode = useCallback(
    async event => {
      const rawValue =
        event?.nativeEvent?.codeStringValue || event?.nativeEvent?.rawData;
      if (!rawValue || scanLock.current) {return;}
      scanLock.current = true;
      Vibration.vibrate(80);

      const qrParsed = parseQRCode(rawValue);

      // No parseable URL → plain text result
      if (!qrParsed) {
        onScanned(rawValue, userLocation);
        return;
      }

      // URL but no zone defined → open directly
      if (!zoneCoords) {
        onScanned(qrParsed.url, userLocation, {
          locationName: 'No Zone',
          distanceText: 'N/A',
          distanceSource: 'polygon',
          status: 'SUCCESS',
        });
        return;
      }

      // ── Zone check mode ──────────────────────────────────────────────────
      setUiState(STATE.VALIDATING);
      setValidatingStep('Getting your GPS location…');

      try {
        // 1. Get accurate GPS fix
        const gpsResult = await getAccurateLocation({
          retryAttempts: LOCATION_CONFIG.retryAttempts,
          retryDelay: LOCATION_CONFIG.retryDelay,
        });

        if (gpsResult.warning === 'MOCKED') {
          setOutsideInfo({
            status: 'MOCKED',
            qrParsed,
            reason:
              'Mock (fake) GPS detected. Disable fake-location apps and try again.',
          });
          setUiState(STATE.OUTSIDE);
          return;
        }

        const {latitude, longitude, accuracy} = gpsResult.position.coords;

        // 2. Full address lookup
        setValidatingStep('Getting your full address…');
        const address = await fullAddressLookup(latitude, longitude);
        setUserLocation({latitude, longitude, accuracy, address});

        // 3. POLYGON CHECK — primary validation
        setValidatingStep('Checking zone coordinates…');
        const insidePolygon = isPointInPolygon(latitude, longitude, zoneCoords);

        // 4. Distance to zone centroid (for display purposes only)
        let distanceMetres = 0;
        let distanceText = '';
        let distanceSource = 'haversine';
        if (zoneCentroid) {
          const hDist = haversineDistance(
            latitude,
            longitude,
            zoneCentroid.latitude,
            zoneCentroid.longitude,
          );
          // Try Google Distance Matrix for accuracy
          const googleResult = await googleDistanceBetween(
            latitude,
            longitude,
            zoneCentroid.latitude,
            zoneCentroid.longitude,
          );
          distanceMetres = googleResult.distanceMetres;
          distanceText = googleResult.distanceText;
          distanceSource = googleResult.source;
          void hDist; // suppress unused var warning
        }

        // 5. SUCCESS — user is inside the polygon
        if (insidePolygon) {
          onScanned(
            qrParsed.url,
            {latitude, longitude, accuracy, address},
            {
              locationName: 'Zone Verified',
              distanceText,
              distanceSource,
              status: 'SUCCESS',
            },
          );
          return;
        }

        // 6. OUTSIDE — user is not in the polygon
        setOutsideInfo({
          status: 'OUTSIDE',
          qrParsed,
          userLat: latitude,
          userLon: longitude,
          userAddress: address,
          userAccuracy: Math.round(accuracy),
          distanceMetres: Math.round(distanceMetres),
          distanceText,
          distanceSource,
          reason:
            'Your GPS position is outside the defined zone polygon. ' +
            'You must be physically within the zone to scan this QR code.',
          zoneCoords,
          coordinateCount: zoneCoords.length,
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
    [onScanned, userLocation, zoneCoords, zoneCentroid],
  );

  const handleRetry = useCallback(() => {
    scanLock.current = false;
    setOutsideInfo(null);
    setValidatingStep('');
    setUiState(STATE.READY);
  }, []);

  // ══════════════════════════════════════════════════════════════════════════
  //  RENDER
  // ══════════════════════════════════════════════════════════════════════════

  // Step 1: Camera permission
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
          Tap "Allow Camera" to continue.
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
          <Text style={styles.ghostBtnText}>← Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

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
          <Text style={styles.ghostBtnText}>← Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Step 2: Location permission
  if (uiState === STATE.ASK_LOCATION) {
    return (
      <View style={styles.permCard}>
        <View style={[styles.permIconCircle, styles.permIconBlue]}>
          <Text style={styles.permIconText}>📍</Text>
        </View>
        <Text style={[styles.permStep, styles.permStepBlue]}>STEP 2 OF 2</Text>
        <Text style={styles.permTitle}>Allow Location & GPS</Text>
        <Text style={styles.permDesc}>
          Your GPS coordinates will be checked against the{' '}
          <Text style={styles.permDescBold}>
            {zoneCoords ? zoneCoords.length : 0}-coordinate zone polygon
          </Text>{' '}
          you defined. The QR link opens only if you are inside the zone.
        </Text>
        {[
          'Verify you are physically inside the zone',
          'GPS check is instant — no network needed',
          'Location only used during scan verification',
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
          <Text style={styles.ghostBtnText}>← Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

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
          <Text style={styles.ghostBtnText}>← Back</Text>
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
          Move to open sky and try again.
        </Text>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostBtnText}>← Back</Text>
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

  // Validating
  if (uiState === STATE.VALIDATING) {
    return (
      <View style={styles.permCard}>
        <Text style={styles.bigIcon}>📡</Text>
        <ActivityIndicator size="large" color="#2979FF" style={styles.spinner} />
        <Text style={styles.permTitle}>Verifying Location…</Text>
        <Text style={styles.validatingStep}>{validatingStep}</Text>

        <View style={styles.stepsWrap}>
          {[
            {
              label: 'GPS fix',
              done:
                validatingStep.includes('address') ||
                validatingStep.includes('zone'),
            },
            {
              label: 'Full address lookup',
              done: validatingStep.includes('zone'),
            },
            {label: 'Zone polygon check', done: false},
          ].map((step, i) => (
            <View key={i} style={styles.stepRow}>
              <View
                style={[
                  styles.stepDot,
                  step.done ? styles.stepDotDone : null,
                ]}>
                {step.done ? (
                  <Text style={styles.stepDotText}>✓</Text>
                ) : null}
              </View>
              <Text
                style={[
                  styles.stepLabel,
                  step.done ? styles.stepLabelDone : null,
                ]}>
                {step.label}
              </Text>
            </View>
          ))}
        </View>

        {zoneCoords ? (
          <View style={styles.zonePill}>
            <Text style={styles.zonePillText}>
              🗺️ {zoneCoords.length}-coordinate polygon zone active
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  // ── Outside range ─────────────────────────────────────────────────────────
  if (uiState === STATE.OUTSIDE) {
    const info = outsideInfo || {};
    const isMocked = info.status === 'MOCKED';
    const isGPSErr = info.status === 'GPS_ERROR';
    const isOutside = info.status === 'OUTSIDE';

    const fmtDist = d =>
      d >= 1000 ? `${(d / 1000).toFixed(2)} km` : `${d} m`;

    return (
      <ScrollView
        contentContainerStyle={styles.outsideScroll}
        showsVerticalScrollIndicator={false}>
        <StatusBar barStyle="light-content" backgroundColor="#060614" />

        <Text style={styles.bigIcon}>
          {isMocked ? '🚨' : isGPSErr ? '⚠️' : '🔴'}
        </Text>

        <Text style={styles.outsideTitle}>
          {isMocked
            ? 'Fake GPS Detected'
            : isGPSErr
            ? 'GPS Error'
            : 'Outside the Zone'}
        </Text>

        <Text style={styles.outsideReason}>{info.reason}</Text>

        {/* Distance to zone centroid */}
        {isOutside && typeof info.distanceMetres === 'number' && (
          <View style={styles.distRingWrap}>
            <View style={styles.ringOuter}>
              <View style={styles.ringInner}>
                <Text style={styles.ringDistValue}>
                  {info.distanceText || fmtDist(info.distanceMetres)}
                </Text>
                <Text style={styles.ringDistSub}>to zone centre</Text>
              </View>
            </View>

            <View style={styles.sourceBadge}>
              <Text style={styles.sourceBadgeText}>
                {info.distanceSource === 'google'
                  ? '✓ Verified by Google Distance Matrix'
                  : '✓ Calculated by GPS Coordinates'}
              </Text>
            </View>

            <View style={styles.detailCard}>
              {[
                {
                  icon: '🗺️',
                  text: `Zone has ${info.coordinateCount ?? (zoneCoords?.length ?? '?')} coordinate pins`,
                },
                {
                  icon: '📏',
                  text: `Distance to zone centre: ${info.distanceText || fmtDist(info.distanceMetres)}`,
                },
                {
                  icon: '📡',
                  text: `GPS accuracy: ±${info.userAccuracy ?? '?'} m`,
                },
              ].map((row, i) => (
                <View key={i} style={styles.detailRow}>
                  <Text style={styles.detailIcon}>{row.icon}</Text>
                  <Text style={styles.detailText}>{row.text}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Suggestion box */}
        {isOutside && (
          <View style={styles.suggestionBox}>
            <Text style={styles.suggestionText}>
              💡 You must physically travel to and stand within the zone
              defined by{' '}
              {info.coordinateCount ?? zoneCoords?.length ?? '?'} coordinate
              pins. Then scan the QR code again.
            </Text>
          </View>
        )}

        {/* User location card */}
        {info.userLat ? (
          <View style={styles.locCard}>
            <Text style={styles.locCardLabel}>YOUR CURRENT LOCATION</Text>
            <Text style={styles.locCardValue} numberOfLines={3}>
              {info.userAddress ||
                `${info.userLat.toFixed(5)}, ${info.userLon.toFixed(5)}`}
            </Text>
            <Text style={styles.locCardCoords}>
              {info.userLat?.toFixed(6)}, {info.userLon?.toFixed(6)}
              {info.userAccuracy ? ` (±${info.userAccuracy} m)` : ''}
            </Text>
          </View>
        ) : null}

        {/* Zone info card */}
        {zoneCoords && (
          <View style={[styles.locCard, styles.locCardBlue]}>
            <Text style={[styles.locCardLabel, styles.locCardLabelBlue]}>
              REQUIRED ZONE
            </Text>
            <Text style={styles.locCardValue}>
              {zoneCoords.length}-Coordinate Polygon Zone
            </Text>
            <Text style={styles.locCardCoords}>
              Defined by {zoneCoords.length} GPS pins · Ray-casting polygon
              check
            </Text>
          </View>
        )}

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

      {/* Zone status indicator */}
      {zoneCoords && (
        <View style={styles.zoneIndicator}>
          <Text style={styles.zoneIndicatorText}>
            🗺️ {zoneCoords.length}-pin zone active
          </Text>
        </View>
      )}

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
            {[
              {
                style: {
                  top: 0,
                  left: 0,
                  borderTopWidth: CORNER_T,
                  borderLeftWidth: CORNER_T,
                  borderTopLeftRadius: 4,
                },
              },
              {
                style: {
                  top: 0,
                  right: 0,
                  borderTopWidth: CORNER_T,
                  borderRightWidth: CORNER_T,
                  borderTopRightRadius: 4,
                },
              },
              {
                style: {
                  bottom: 0,
                  left: 0,
                  borderBottomWidth: CORNER_T,
                  borderLeftWidth: CORNER_T,
                  borderBottomLeftRadius: 4,
                },
              },
              {
                style: {
                  bottom: 0,
                  right: 0,
                  borderBottomWidth: CORNER_T,
                  borderRightWidth: CORNER_T,
                  borderBottomRightRadius: 4,
                },
              },
            ].map((c, i) => (
              <View
                key={i}
                style={[
                  {
                    position: 'absolute',
                    width: CORNER_S,
                    height: CORNER_S,
                    borderColor: '#00C853',
                  },
                  c.style,
                ]}
              />
            ))}
          </View>
          <View style={styles.overlaySide} />
        </View>
        <View style={styles.overlayBottom}>
          {/* GPS badge */}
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
                userLocation
                  ? styles.gpsBadgeTextReady
                  : styles.gpsBadgeTextWait,
              ]}>
              {userLocation
                ? `GPS Active · ±${Math.round(userLocation.accuracy ?? 99)} m`
                : 'Acquiring GPS…'}
            </Text>
          </View>

          <Text style={styles.hintText}>Point the camera at a QR code</Text>
          <Text style={styles.hintSub}>
            {zoneCoords
              ? `Zone: ${zoneCoords.length} coordinate polygon · GPS verified`
              : 'GPS coordinates verified on scan'}
          </Text>

          {userLocation?.address ? (
            <View style={styles.locationPill}>
              <Text style={styles.locPillIcon}>📍</Text>
              <Text style={styles.locPillText} numberOfLines={2}>
                {userLocation.address}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────

const ACCENT = '#00C853';
const BLUE = '#2979FF';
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
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(0,200,83,0.15)',
    borderWidth: 2,
    borderColor: 'rgba(0,200,83,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  permIconBlue: {
    backgroundColor: 'rgba(41,121,255,0.15)',
    borderColor: 'rgba(41,121,255,0.4)',
  },
  permIconText: {fontSize: 44},
  permStep: {
    fontSize: 10,
    fontWeight: '700',
    color: ACCENT,
    letterSpacing: 2,
    marginBottom: 10,
  },
  permStepBlue: {color: BLUE},
  permTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 12,
  },
  permDesc: {
    fontSize: 14,
    color: '#aaa',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 18,
  },
  permDescBold: {color: '#90CAF9', fontWeight: '600'},

  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    alignSelf: 'flex-start',
  },
  featureCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,200,83,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  featureCheckBlue: {backgroundColor: 'rgba(41,121,255,0.2)'},
  featureCheckText: {fontSize: 11, color: ACCENT, fontWeight: '700'},
  featureText: {fontSize: 14, color: '#ccc'},

  permBtn: {
    marginTop: 22,
    backgroundColor: ACCENT,
    paddingHorizontal: 36,
    paddingVertical: 16,
    borderRadius: 14,
    width: '100%',
    alignItems: 'center',
  },
  permBtnBlue: {backgroundColor: BLUE},
  permBtnText: {color: '#fff', fontSize: 16, fontWeight: '700'},

  bigIcon: {fontSize: 56, marginBottom: 14, textAlign: 'center'},
  spinner: {marginVertical: 16},
  ghostBtn: {marginTop: 14, paddingVertical: 10, paddingHorizontal: 24},
  ghostBtnText: {color: '#7a7a9a', fontSize: 15},

  // ── Validating ────────────────────────────────────────────────────────────
  validatingStep: {
    fontSize: 14,
    color: '#90CAF9',
    marginBottom: 20,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  stepsWrap: {
    width: '100%',
    backgroundColor: 'rgba(41,121,255,0.08)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(41,121,255,0.2)',
    marginBottom: 16,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#7a7a9a',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  stepDotDone: {backgroundColor: BLUE, borderColor: BLUE},
  stepDotText: {color: '#fff', fontSize: 11, fontWeight: '700'},
  stepLabel: {fontSize: 13, color: '#7a7a9a'},
  stepLabelDone: {color: '#fff', fontWeight: '600'},

  zonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(41,121,255,0.15)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(41,121,255,0.4)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 10,
  },
  zonePillText: {color: '#90CAF9', fontSize: 13, fontWeight: '600'},

  // ── Outside range ─────────────────────────────────────────────────────────
  outsideScroll: {
    flexGrow: 1,
    alignItems: 'center',
    backgroundColor: '#060614',
    paddingVertical: 40,
    paddingHorizontal: 24,
  },
  outsideTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 10,
  },
  outsideReason: {
    fontSize: 14,
    color: '#aaa',
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 8,
  },

  distRingWrap: {width: '100%', alignItems: 'center', marginTop: 20},
  ringOuter: {
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 3,
    borderColor: DANGER,
    backgroundColor: 'rgba(255,82,82,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 2,
    borderColor: 'rgba(255,82,82,0.4)',
    backgroundColor: 'rgba(255,82,82,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringDistValue: {
    fontSize: 26,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
  },
  ringDistSub: {
    fontSize: 11,
    color: DANGER,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 2,
  },
  sourceBadge: {
    marginTop: 10,
    backgroundColor: 'rgba(41,121,255,0.15)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(41,121,255,0.35)',
  },
  sourceBadgeText: {color: '#90CAF9', fontSize: 11, fontWeight: '600'},

  detailCard: {
    marginTop: 14,
    width: '100%',
    backgroundColor: '#0d0d1e',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,82,82,0.2)',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  detailIcon: {fontSize: 15, marginRight: 8, marginTop: 1},
  detailText: {flex: 1, fontSize: 14, color: '#ccc', lineHeight: 20},

  suggestionBox: {
    marginTop: 14,
    backgroundColor: 'rgba(255,193,7,0.1)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,193,7,0.35)',
    padding: 14,
    width: '100%',
  },
  suggestionText: {fontSize: 13, color: '#FFC107', lineHeight: 20},

  locCard: {
    marginTop: 12,
    backgroundColor: '#0d0d1e',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,200,83,0.2)',
    padding: 14,
    width: '100%',
  },
  locCardBlue: {borderColor: 'rgba(41,121,255,0.2)'},
  locCardLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: ACCENT,
    marginBottom: 5,
  },
  locCardLabelBlue: {color: '#90CAF9'},
  locCardValue: {
    fontSize: 14,
    color: '#fff',
    fontWeight: '600',
    marginBottom: 3,
    lineHeight: 20,
  },
  locCardCoords: {
    fontSize: 11,
    color: '#7a7a9a',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 2,
  },

  retryBtn: {
    marginTop: 20,
    backgroundColor: ACCENT,
    paddingHorizontal: 36,
    paddingVertical: 14,
    borderRadius: 14,
    width: '100%',
    alignItems: 'center',
  },
  retryBtnText: {color: '#fff', fontSize: 16, fontWeight: '700'},

  // ── Camera ────────────────────────────────────────────────────────────────
  cameraWrap: {flex: 1, backgroundColor: '#000'},

  backBtn: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 54 : 20,
    left: 16,
    zIndex: 20,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 20,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  backBtnText: {color: '#fff', fontSize: 15, fontWeight: '600'},

  zoneIndicator: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 54 : 20,
    right: 16,
    zIndex: 20,
    backgroundColor: 'rgba(0,200,83,0.2)',
    borderRadius: 20,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,200,83,0.5)',
  },
  zoneIndicatorText: {color: ACCENT, fontSize: 11, fontWeight: '700'},

  // ── Scan overlay ──────────────────────────────────────────────────────────
  overlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'column',
  },
  overlayTop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  overlayMiddle: {
    flexDirection: 'row',
  },
  overlaySide: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  overlayBottom: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 24,
    paddingHorizontal: 24,
  },

  gpsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 14,
    marginBottom: 14,
    gap: 6,
    borderWidth: 1,
  },
  gpsBadgeReady: {
    backgroundColor: 'rgba(0,200,83,0.15)',
    borderColor: 'rgba(0,200,83,0.4)',
  },
  gpsBadgeWaiting: {
    backgroundColor: 'rgba(255,193,7,0.1)',
    borderColor: 'rgba(255,193,7,0.3)',
  },
  gpsBadgeIcon: {fontSize: 15},
  gpsBadgeText: {fontSize: 12, fontWeight: '600'},
  gpsBadgeTextReady: {color: ACCENT},
  gpsBadgeTextWait: {color: '#FFC107'},

  hintText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 4,
  },
  hintSub: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 10,
  },

  locationPill: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 20,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,200,83,0.3)',
    maxWidth: '95%',
    gap: 6,
  },
  locPillIcon: {fontSize: 13, marginTop: 1},
  locPillText: {
    flex: 1,
    color: '#d0ead0',
    fontSize: 12,
    lineHeight: 17,
  },
});

export default LocationScannerScreen;
