/**
 * MapScreen.js
 *
 * Home screen shown after the splash screen.
 *
 * Map features:
 *   • Full-width, tall map card — looks like a real map application
 *   • Two-finger pinch to Zoom In / Zoom Out  (PanResponder, no extra lib)
 *   • One-finger drag to Pan after zooming in
 *   • Tap the + / − buttons to zoom with animation
 *   • Double-tap to quickly zoom to 100 %
 *   • Pulsing GPS pin centred on India
 *   • Live device location name in the bottom strip
 *
 * Props
 *   onScanPress()   — navigate to the location-based scanner
 *   userLocation    — { latitude, longitude, accuracy, address } | null
 *   lastScannedQR   — { url, locationName, distanceText, distanceSource,
 *                       status } | null
 */

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  PanResponder,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {buildIndiaMapUrl, GOOGLE_API_KEY} from '../config/googleApi';

// ─────────────────────────────────────────────────────────────────────────────
// Layout constants
// ─────────────────────────────────────────────────────────────────────────────

const {width: SW, height: SH} = Dimensions.get('window');

// Map takes full screen width; height is 55 % of screen height so it feels
// like a real map application while still showing the button below.
const MAP_W = SW;
const MAP_H = Math.round(SH * 0.52);

// Zoom limits
const ZOOM_MIN = 1.0;
const ZOOM_MAX = 5.0;
const ZOOM_STEP = 0.6; // amount added/removed by + / − buttons

// ─────────────────────────────────────────────────────────────────────────────
// Fallback India polygon map
// ─────────────────────────────────────────────────────────────────────────────

const INDIA_POINTS = [
  [0.35, 0.00], [0.42, 0.02], [0.52, 0.00], [0.60, 0.04], [0.68, 0.02],
  [0.74, 0.07], [0.80, 0.05], [0.85, 0.10], [0.88, 0.17], [0.90, 0.25],
  [0.95, 0.30], [1.00, 0.33], [0.97, 0.40], [0.92, 0.42], [0.88, 0.48],
  [0.90, 0.55], [0.86, 0.60], [0.80, 0.62], [0.75, 0.68], [0.72, 0.75],
  [0.65, 0.80], [0.60, 0.88], [0.55, 0.95], [0.50, 1.00], [0.45, 0.95],
  [0.42, 0.88], [0.38, 0.80], [0.32, 0.75], [0.28, 0.68], [0.22, 0.65],
  [0.18, 0.58], [0.12, 0.55], [0.08, 0.48], [0.05, 0.40], [0.00, 0.35],
  [0.03, 0.28], [0.08, 0.22], [0.12, 0.15], [0.18, 0.10], [0.22, 0.05],
  [0.28, 0.02], [0.35, 0.00],
];

const FilledPolygon = ({points, fillColor, w, h}) => {
  if (!points || points.length < 3) {return null;}
  const px = points.map(([nx, ny]) => ({x: nx * w, y: ny * h}));
  const rows = [];
  const step = 2;
  let minY = Infinity;
  let maxY = -Infinity;
  px.forEach(p => {
    if (p.y < minY) {minY = p.y;}
    if (p.y > maxY) {maxY = p.y;}
  });
  for (let y = Math.floor(minY); y < Math.ceil(maxY); y += step) {
    const xs = [];
    for (let i = 0; i < px.length; i++) {
      const a = px[i];
      const b = px[(i + 1) % px.length];
      if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
        xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    }
    xs.sort((a, b) => a - b);
    for (let j = 0; j < xs.length - 1; j += 2) {
      if (xs[j + 1] > xs[j]) {
        rows.push({y, x: xs[j], width: xs[j + 1] - xs[j]});
      }
    }
  }
  return (
    <>
      {rows.map((row, i) => (
        <View
          key={i}
          style={[styles.polyRow, {
            left: row.x,
            top: row.y,
            width: row.width,
            backgroundColor: fillColor,
          }]}
        />
      ))}
    </>
  );
};

const FallbackMap = ({w, h}) => (
  <View style={[styles.fallbackRoot, {width: w, height: h}]}>
    <FilledPolygon points={INDIA_POINTS} fillColor="rgba(0,200,83,0.22)" w={w} h={h} />
    {[0.25, 0.5, 0.75].map(f => (
      <React.Fragment key={f}>
        <View style={[styles.gridH, {top: f * h}]} />
        <View style={[styles.gridV, {left: f * w}]} />
      </React.Fragment>
    ))}
    {[
      {nx: 0.47, ny: 0.26}, {nx: 0.37, ny: 0.52}, {nx: 0.60, ny: 0.55},
      {nx: 0.52, ny: 0.72}, {nx: 0.42, ny: 0.60}, {nx: 0.37, ny: 0.65},
    ].map((c, i) => (
      <View key={i} style={[styles.cityDot, {left: c.nx * w - 3, top: c.ny * h - 3}]} />
    ))}
    <View style={styles.fallbackBadge}>
      <Text style={styles.fallbackBadgeText}>INDIA</Text>
    </View>
  </View>
);

// ─────────────────────────────────────────────────────────────────────────────
// Pulsing GPS pin
// ─────────────────────────────────────────────────────────────────────────────

const PulsingPin = () => {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0.65)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(scale, {toValue: 2.6, duration: 950, useNativeDriver: true}),
          Animated.timing(opacity, {toValue: 0, duration: 950, useNativeDriver: true}),
        ]),
        Animated.parallel([
          Animated.timing(scale, {toValue: 1, duration: 0, useNativeDriver: true}),
          Animated.timing(opacity, {toValue: 0.65, duration: 0, useNativeDriver: true}),
        ]),
      ]),
    ).start();
  }, [scale, opacity]);

  return (
    <View style={styles.pinWrap}>
      <Animated.View style={[styles.pinRing, {transform: [{scale}], opacity}]} />
      <View style={styles.pinDotOuter}>
        <View style={styles.pinDotInner} />
      </View>
    </View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Last-scanned QR zone card
// ─────────────────────────────────────────────────────────────────────────────

const LastScanCard = ({lastScannedQR}) => {
  const slideIn = useRef(new Animated.Value(30)).current;
  const fadeIn = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(slideIn, {toValue: 0, duration: 400, useNativeDriver: true}),
      Animated.timing(fadeIn, {toValue: 1, duration: 400, useNativeDriver: true}),
    ]).start();
  }, [slideIn, fadeIn]);

  if (!lastScannedQR) {return null;}

  const isSuccess = lastScannedQR.status === 'SUCCESS';
  const accent = isSuccess ? '#00C853' : '#FF5252';

  return (
    <Animated.View
      style={[
        styles.lastScanCard,
        {borderColor: accent + '55', transform: [{translateY: slideIn}], opacity: fadeIn},
      ]}>
      <View style={styles.lastScanRow}>
        <Text style={styles.lastScanBigIcon}>{isSuccess ? '✅' : '📍'}</Text>
        <View style={styles.lastScanTextWrap}>
          <Text style={styles.lastScanLabel}>LAST SCANNED QR ZONE</Text>
          <Text style={styles.lastScanName} numberOfLines={1}>
            {lastScannedQR.locationName || 'Unknown Location'}
          </Text>
        </View>
        <View style={[styles.lastScanStatusPill,
          {backgroundColor: accent + '22', borderColor: accent + '55'}]}>
          <Text style={[styles.lastScanStatusText, {color: accent}]}>
            {isSuccess ? 'Verified' : 'Out of range'}
          </Text>
        </View>
      </View>

      <View style={styles.lastScanMetaRow}>
        <View style={styles.lastScanMeta}>
          <Text style={styles.lastScanMetaIcon}>📏</Text>
          <Text style={styles.lastScanMetaText}>
            Distance: <Text style={styles.lastScanMetaBold}>{lastScannedQR.distanceText || '—'}</Text>
          </Text>
        </View>
        <View style={styles.lastScanMeta}>
          <Text style={styles.lastScanMetaIcon}>
            {lastScannedQR.distanceSource === 'google' ? '🌐' : '📡'}
          </Text>
          <Text style={styles.lastScanMetaText}>
            {lastScannedQR.distanceSource === 'google' ? 'Google API' : 'GPS Calc'}
          </Text>
        </View>
      </View>

      {lastScannedQR.url ? (
        <View style={styles.lastScanUrlRow}>
          <Text style={styles.lastScanUrlIcon}>🔗</Text>
          <Text style={styles.lastScanUrl} numberOfLines={1}>{lastScannedQR.url}</Text>
        </View>
      ) : null}
    </Animated.View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// ZoomableMap — pinch-to-zoom + pan + zoom buttons
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Wraps any map content in a PanResponder-based pinch/pan gesture handler.
 * Renders the content inside an Animated.View that applies scale + translate.
 *
 * Gesture logic:
 *   1 touch  → pan (only when zoomed in)
 *   2 touches → pinch to zoom
 *   double-tap → reset to zoom 1×
 */
const ZoomableMap = ({width, height, gpsAddress, children}) => {
  // Current committed values (not animated — used to clamp)
  const zoomRef = useRef(1);
  const panXRef = useRef(0);
  const panYRef = useRef(0);

  // Animated values driven by gestures
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  // Zoom level displayed in the badge
  const [zoomPct, setZoomPct] = useState(100);

  // ── Helper: clamp pan so the map never reveals blank space ────────────────
  const clampPan = useCallback((x, y, z) => {
    const maxX = (width  * (z - 1)) / 2;
    const maxY = (height * (z - 1)) / 2;
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  }, [width, height]);

  // ── Animate to target zoom + pan ─────────────────────────────────────────
  const animateTo = useCallback((z, x, y, duration = 250) => {
    const clamped = clampPan(x, y, z);
    zoomRef.current = z;
    panXRef.current = clamped.x;
    panYRef.current = clamped.y;
    setZoomPct(Math.round(z * 100));
    Animated.parallel([
      Animated.timing(scale, {toValue: z, duration, useNativeDriver: true}),
      Animated.timing(translateX, {toValue: clamped.x, duration, useNativeDriver: true}),
      Animated.timing(translateY, {toValue: clamped.y, duration, useNativeDriver: true}),
    ]).start();
  }, [clampPan, scale, translateX, translateY]);

  // ── Zoom button handlers ──────────────────────────────────────────────────
  const handleZoomIn = useCallback(() => {
    const newZ = Math.min(ZOOM_MAX, zoomRef.current + ZOOM_STEP);
    animateTo(newZ, panXRef.current, panYRef.current);
  }, [animateTo]);

  const handleZoomOut = useCallback(() => {
    const newZ = Math.max(ZOOM_MIN, zoomRef.current - ZOOM_STEP);
    // Reset pan when back at 1×
    animateTo(newZ, panXRef.current, panYRef.current);
  }, [animateTo]);

  const handleReset = useCallback(() => {
    animateTo(ZOOM_MIN, 0, 0);
  }, [animateTo]);

  // ── PanResponder ──────────────────────────────────────────────────────────
  // Tracks the last pinch distance and last pan position per gesture.
  const lastPinchDistRef = useRef(null);
  const lastPanRef = useRef({x: 0, y: 0});
  const lastTapRef = useRef(0);

  const panResponder = useMemo(() => {
    const dist = (t1, t2) =>
      Math.sqrt(
        (t1.pageX - t2.pageX) ** 2 + (t1.pageY - t2.pageY) ** 2,
      );

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: evt => {
        const touches = evt.nativeEvent.touches;

        if (touches.length === 2) {
          // Start of pinch — record initial distance
          lastPinchDistRef.current = dist(touches[0], touches[1]);
        } else {
          // Start of pan — record where the finger landed
          lastPanRef.current = {x: panXRef.current, y: panYRef.current};
        }
      },
      onPanResponderMove: evt => {
        const touches = evt.nativeEvent.touches;

        if (touches.length === 2) {
          // ── Pinch gesture ─────────────────────────────────────────────
          const currentDist = dist(touches[0], touches[1]);
          if (lastPinchDistRef.current == null) {
            lastPinchDistRef.current = currentDist;
            return;
          }
          const ratio = currentDist / lastPinchDistRef.current;
          lastPinchDistRef.current = currentDist;

          const newZ = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoomRef.current * ratio));
          zoomRef.current = newZ;
          setZoomPct(Math.round(newZ * 100));
          scale.setValue(newZ);

          // Keep pan within bounds as zoom changes
          const clamped = clampPan(panXRef.current, panYRef.current, newZ);
          panXRef.current = clamped.x;
          panYRef.current = clamped.y;
          translateX.setValue(clamped.x);
          translateY.setValue(clamped.y);
        } else if (touches.length === 1 && zoomRef.current > 1.05) {
          // ── Pan gesture (only when zoomed in) ────────────────────────
          const dx = evt.nativeEvent.dx;
          const dy = evt.nativeEvent.dy;
          const newX = lastPanRef.current.x + dx;
          const newY = lastPanRef.current.y + dy;
          const clamped = clampPan(newX, newY, zoomRef.current);
          translateX.setValue(clamped.x);
          translateY.setValue(clamped.y);
        }
      },
      onPanResponderRelease: evt => {
        lastPinchDistRef.current = null;

        // Commit pan position
        if (evt.nativeEvent.touches.length === 0) {
          panXRef.current = Number(JSON.stringify(translateX)) || panXRef.current;
          panYRef.current = Number(JSON.stringify(translateY)) || panYRef.current;
        }

        // Double-tap detection → reset zoom
        const now = Date.now();
        if (now - lastTapRef.current < 300) {
          animateTo(ZOOM_MIN, 0, 0, 300);
        }
        lastTapRef.current = now;
      },
      onPanResponderTerminate: () => {
        lastPinchDistRef.current = null;
      },
    });
  }, [scale, translateX, translateY, clampPan, animateTo]);

  // Keep pan committed after gesture ends using a listener
  useEffect(() => {
    const idX = translateX.addListener(({value}) => { panXRef.current = value; });
    const idY = translateY.addListener(({value}) => { panYRef.current = value; });
    return () => {
      translateX.removeListener(idX);
      translateY.removeListener(idY);
    };
  }, [translateX, translateY]);

  return (
    <View style={[styles.zoomableContainer, {width, height}]}>
      {/* Gesture receiver layer */}
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.zoomableInner,
          {
            width,
            height,
            transform: [
              {translateX},
              {translateY},
              {scale},
            ],
          },
        ]}>
        {children}
      </Animated.View>

      {/* ── Overlay UI (not zoomed) ── */}

      {/* Coordinate strip — bottom of map */}
      <View style={styles.mapCoordStrip}>
        {gpsAddress ? (
          <>
            <View style={styles.coordPulse} />
            <Text style={styles.mapCoordText} numberOfLines={1}>
              📍  {gpsAddress}
            </Text>
          </>
        ) : (
          <Text style={styles.mapCoordTextWaiting}>
            🛰  Waiting for device location…
          </Text>
        )}
      </View>

      {/* Zoom level badge — top-left */}
      <View style={styles.zoomBadge}>
        <Text style={styles.zoomBadgeText}>{zoomPct}%</Text>
      </View>

      {/* Zoom controls — right side */}
      <View style={styles.zoomControls}>
        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={handleZoomIn}
          activeOpacity={0.75}>
          <Text style={styles.zoomBtnText}>＋</Text>
        </TouchableOpacity>

        <View style={styles.zoomBtnDivider} />

        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={handleZoomOut}
          activeOpacity={0.75}>
          <Text style={styles.zoomBtnText}>－</Text>
        </TouchableOpacity>
      </View>

      {/* Reset button — only visible when zoomed */}
      {zoomPct > 110 ? (
        <TouchableOpacity
          style={styles.resetBtn}
          onPress={handleReset}
          activeOpacity={0.75}>
          <Text style={styles.resetBtnText}>⊡  Reset</Text>
        </TouchableOpacity>
      ) : null}

      {/* Pinch hint — fades in on first open */}
      {zoomPct <= 101 ? (
        <View style={styles.pinchHint}>
          <Text style={styles.pinchHintText}>⟨‖⟩  Pinch to zoom · Drag to pan</Text>
        </View>
      ) : null}
    </View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Main MapScreen component
// ─────────────────────────────────────────────────────────────────────────────

const MapScreen = ({onScanPress, userLocation, lastScannedQR}) => {
  const btnAnim = useRef(new Animated.Value(1)).current;
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapError, setMapError] = useState(false);

  const hasApiKey =
    !!GOOGLE_API_KEY && GOOGLE_API_KEY !== 'YOUR_GOOGLE_API_KEY_HERE';

  // @2x pixel density for crisp display
  const mapUrl = hasApiKey ? buildIndiaMapUrl(MAP_W * 2, MAP_H * 2) : null;

  const gpsAddress = userLocation
    ? userLocation.address ||
      `${userLocation.latitude.toFixed(4)}, ${userLocation.longitude.toFixed(4)}`
    : null;

  // Button breathing animation
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(btnAnim, {
          toValue: 1.025, duration: 1300,
          easing: Easing.inOut(Easing.ease), useNativeDriver: true,
        }),
        Animated.timing(btnAnim, {
          toValue: 1, duration: 1300,
          easing: Easing.inOut(Easing.ease), useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [btnAnim]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#060614" />

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        bounces={false}
        // Disable vertical scroll while user is touching the map
        scrollEnabled>

        {/* ── Header ── */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.headerIcon}>
              <Text style={styles.headerIconText}>▣</Text>
            </View>
            <View>
              <Text style={styles.headerTitle}>QR Scanner</Text>
              <Text style={styles.headerSub}>Location-Based Verification</Text>
            </View>
          </View>
          <View style={styles.headerGpsDot}>
            <View
              style={[
                styles.headerGpsDotInner,
                gpsAddress ? styles.headerGpsDotActive : styles.headerGpsDotWaiting,
              ]}
            />
          </View>
        </View>

        {/* ── Map card — full width, no horizontal margin ── */}
        <View style={styles.mapCard}>

          {/* Card header */}
          <View style={styles.mapCardHeader}>
            <View style={styles.mapCardHeaderLeft}>
              <View style={styles.mapLabelDot} />
              <Text style={styles.mapLabel}>INDIA — LOCATION MAP</Text>
            </View>
            {hasApiKey ? (
              <View style={styles.poweredBadge}>
                <Text style={styles.poweredIcon}>G</Text>
                <Text style={styles.poweredText}>Google Maps</Text>
              </View>
            ) : (
              <View style={styles.offlineBadge}>
                <Text style={styles.offlineText}>Offline Map</Text>
              </View>
            )}
          </View>

          {/* ── Zoomable map area ── */}
          <ZoomableMap
            width={MAP_W}
            height={MAP_H}
            gpsAddress={gpsAddress}>

            {/* Google Static Map */}
            {hasApiKey && !mapError ? (
              <>
                <Image
                  source={{uri: mapUrl}}
                  style={[styles.mapImage, {width: MAP_W, height: MAP_H}]}
                  resizeMode="cover"
                  onLoad={() => setMapLoaded(true)}
                  onError={() => setMapError(true)}
                />
                {!mapLoaded && (
                  <View style={styles.mapOverlay}>
                    <FallbackMap w={MAP_W} h={MAP_H} />
                  </View>
                )}
              </>
            ) : (
              <FallbackMap w={MAP_W} h={MAP_H} />
            )}

            {/* Pulsing GPS pin centred on India */}
            <View style={styles.pinContainer}>
              <PulsingPin />
            </View>

          </ZoomableMap>

          {/* Legend */}
          <View style={styles.mapLegend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotGreen]} />
              <Text style={styles.legendText}>Scan Zones</Text>
            </View>
            <View style={styles.legendSep} />
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotRed]} />
              <Text style={styles.legendText}>Your Location</Text>
            </View>
            <View style={styles.legendSep} />
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotBlue]} />
              <Text style={styles.legendText}>QR Target</Text>
            </View>
          </View>

        </View>
        {/* END map card */}

        {/* ── Last scanned QR zone ── */}
        {lastScannedQR ? (
          <LastScanCard lastScannedQR={lastScannedQR} />
        ) : null}

        {/* ── GPS pill ── */}
        <View style={[styles.gpsPill, gpsAddress ? styles.gpsPillActive : null]}>
          <View style={styles.gpsPillLeft}>
            <Text style={styles.gpsPillIcon}>{gpsAddress ? '🛰️' : '📡'}</Text>
            <View style={styles.gpsPillTextWrap}>
              <Text style={styles.gpsPillTitle}>
                {gpsAddress ? 'GPS Ready' : 'GPS activates when you scan'}
              </Text>
              <Text style={styles.gpsPillSub} numberOfLines={1}>
                {gpsAddress
                  ? gpsAddress
                  : 'Your coordinates will be matched to the QR location'}
              </Text>
            </View>
          </View>
          {gpsAddress ? (
            <View style={styles.gpsPillBadge}>
              <Text style={styles.gpsPillBadgeText}>Live</Text>
            </View>
          ) : null}
        </View>

        {/* ── Scan button ── */}
        <Animated.View style={[styles.scanBtnWrap, {transform: [{scale: btnAnim}]}]}>
          <TouchableOpacity
            style={styles.scanBtn}
            onPress={onScanPress}
            activeOpacity={0.82}>
            <View style={styles.scanBtnIconCircle}>
              <Text style={styles.scanBtnIcon}>📷</Text>
            </View>
            <View style={styles.scanBtnTextBlock}>
              <Text style={styles.scanBtnTitle}>Scan QR Code</Text>
              <Text style={styles.scanBtnSub}>Camera + GPS · Verified by Google</Text>
            </View>
            <View style={styles.scanBtnArrowWrap}>
              <Text style={styles.scanBtnArrow}>›</Text>
            </View>
          </TouchableOpacity>
        </Animated.View>

        {/* Footnote */}
        <View style={styles.footnoteRow}>
          <Text style={styles.footnoteText}>
            🌐 Coordinates cross-verified via Google Distance Matrix API
          </Text>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────

const ACCENT  = '#00C853';
const DANGER  = '#FF5252';
const BLUE    = '#2979FF';
const BG      = '#060614';
const CARD_BG = '#0d1a2e';

const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: BG},
  scroll: {paddingBottom: 24},

  // ── Header ────────────────────────────────────────────────────────────────
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
  },
  headerLeft: {flexDirection: 'row', alignItems: 'center'},
  headerIcon: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: 'rgba(0,200,83,0.15)',
    borderWidth: 1, borderColor: 'rgba(0,200,83,0.35)',
    alignItems: 'center', justifyContent: 'center',
    marginRight: 12,
  },
  headerIconText: {fontSize: 20, color: ACCENT},
  headerTitle: {fontSize: 22, fontWeight: '800', color: '#fff', letterSpacing: 0.3},
  headerSub: {
    fontSize: 10, color: ACCENT, letterSpacing: 1.4,
    textTransform: 'uppercase', marginTop: 1,
  },
  headerGpsDot: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center', justifyContent: 'center',
  },
  headerGpsDotInner: {width: 10, height: 10, borderRadius: 5},
  headerGpsDotActive: {backgroundColor: ACCENT},
  headerGpsDotWaiting: {backgroundColor: '#FFC107'},

  // ── Map card ──────────────────────────────────────────────────────────────
  mapCard: {
    // No horizontal margin — map goes full width
    backgroundColor: CARD_BG,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(0,200,83,0.2)',
    overflow: 'hidden',
    // Subtle shadow
    shadowColor: ACCENT,
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 3},
    elevation: 6,
  },
  mapCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 11,
    paddingBottom: 9,
  },
  mapCardHeaderLeft: {flexDirection: 'row', alignItems: 'center'},
  mapLabelDot: {
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: ACCENT, marginRight: 7,
  },
  mapLabel: {fontSize: 10, fontWeight: '700', color: ACCENT, letterSpacing: 1.6},
  poweredBadge: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(66,133,244,0.15)',
    borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: 'rgba(66,133,244,0.35)',
  },
  poweredIcon: {fontSize: 10, fontWeight: '900', color: '#4285F4', marginRight: 4},
  poweredText: {fontSize: 9, color: '#90CAF9', fontWeight: '600'},
  offlineBadge: {
    backgroundColor: 'rgba(255,193,7,0.15)',
    borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: 'rgba(255,193,7,0.3)',
  },
  offlineText: {fontSize: 9, color: '#FFC107', fontWeight: '600'},

  mapImage: {},
  mapOverlay: {...StyleSheet.absoluteFillObject},

  // Polygon fallback
  fallbackRoot: {backgroundColor: '#071020', overflow: 'hidden'},
  polyRow: {position: 'absolute', height: 3},
  gridH: {
    position: 'absolute', left: 0, right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(0,200,83,0.1)',
  },
  gridV: {
    position: 'absolute', top: 0, bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(0,200,83,0.1)',
  },
  cityDot: {
    position: 'absolute',
    width: 7, height: 7, borderRadius: 3.5,
    backgroundColor: 'rgba(255,255,255,0.4)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.65)',
  },
  fallbackBadge: {
    position: 'absolute', top: 10, right: 12,
    backgroundColor: 'rgba(0,200,83,0.15)',
    borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2,
    borderWidth: 1, borderColor: 'rgba(0,200,83,0.35)',
  },
  fallbackBadgeText: {fontSize: 9, color: ACCENT, fontWeight: '700', letterSpacing: 1.5},

  // GPS pin
  pinContainer: {
    position: 'absolute',
    top: '28%',
    left: '44%',
  },
  pinWrap: {width: 32, height: 32, alignItems: 'center', justifyContent: 'center'},
  pinRing: {
    position: 'absolute',
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,82,82,0.35)',
    borderWidth: 1, borderColor: '#FF5252',
  },
  pinDotOuter: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,82,82,0.25)',
    alignItems: 'center', justifyContent: 'center',
  },
  pinDotInner: {
    width: 16, height: 16, borderRadius: 8, backgroundColor: '#FF5252',
  },

  // ── ZoomableMap ───────────────────────────────────────────────────────────
  zoomableContainer: {
    overflow: 'hidden',
    backgroundColor: '#071020',
  },
  zoomableInner: {
    overflow: 'hidden',
  },

  // Coordinate strip (overlays map, not zoomed)
  mapCoordStrip: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    backgroundColor: 'rgba(6,6,20,0.82)',
    paddingVertical: 7, paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0,200,83,0.3)',
  },
  coordPulse: {
    width: 7, height: 7, borderRadius: 3.5,
    backgroundColor: ACCENT, marginRight: 8,
  },
  mapCoordText: {
    flex: 1, fontSize: 12, color: '#fff', fontWeight: '600', letterSpacing: 0.1,
  },
  mapCoordTextWaiting: {
    flex: 1, fontSize: 11, color: 'rgba(255,255,255,0.4)', fontStyle: 'italic',
  },

  // Zoom level badge (top-left)
  zoomBadge: {
    position: 'absolute',
    top: 10, left: 12,
    backgroundColor: 'rgba(6,6,20,0.72)',
    borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  zoomBadgeText: {
    fontSize: 10, color: 'rgba(255,255,255,0.7)', fontWeight: '700', letterSpacing: 0.5,
  },

  // Zoom controls (right side, stacked)
  zoomControls: {
    position: 'absolute',
    right: 12,
    top: '50%',
    marginTop: -44,
    backgroundColor: 'rgba(6,6,20,0.82)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  zoomBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomBtnText: {
    fontSize: 22, color: '#fff', fontWeight: '300', lineHeight: 26,
  },
  zoomBtnDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },

  // Reset button
  resetBtn: {
    position: 'absolute',
    top: 10, right: 60,
    backgroundColor: 'rgba(6,6,20,0.82)',
    borderRadius: 10,
    paddingHorizontal: 10, paddingVertical: 5,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
  },
  resetBtnText: {fontSize: 11, color: 'rgba(255,255,255,0.75)', fontWeight: '600'},

  // Pinch hint
  pinchHint: {
    position: 'absolute',
    bottom: 36,
    alignSelf: 'center',
    left: 50,
    right: 50,
    backgroundColor: 'rgba(6,6,20,0.65)',
    borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 5,
    alignItems: 'center',
  },
  pinchHintText: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.5)',
    letterSpacing: 0.3,
    textAlign: 'center',
  },

  // ── Legend ────────────────────────────────────────────────────────────────
  mapLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11, paddingHorizontal: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  legendItem: {flexDirection: 'row', alignItems: 'center'},
  legendDot: {width: 8, height: 8, borderRadius: 4, marginRight: 5},
  legendDotGreen: {backgroundColor: ACCENT},
  legendDotRed: {backgroundColor: DANGER},
  legendDotBlue: {backgroundColor: BLUE},
  legendText: {fontSize: 11, color: '#7a7a9a', marginRight: 4},
  legendSep: {
    width: 1, height: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginHorizontal: 10,
  },

  // ── Last scanned QR card ──────────────────────────────────────────────────
  lastScanCard: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: CARD_BG,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: {width: 0, height: 3},
    elevation: 4,
  },
  lastScanRow: {flexDirection: 'row', alignItems: 'center', marginBottom: 10},
  lastScanBigIcon: {fontSize: 20, marginRight: 10},
  lastScanTextWrap: {flex: 1},
  lastScanLabel: {
    fontSize: 9, fontWeight: '700', color: '#555577',
    letterSpacing: 1.1, textTransform: 'uppercase', marginBottom: 3,
  },
  lastScanName: {fontSize: 14, fontWeight: '700', color: '#fff'},
  lastScanStatusPill: {
    borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1,
  },
  lastScanStatusText: {fontSize: 10, fontWeight: '700'},
  lastScanMetaRow: {
    flexDirection: 'row', gap: 16, marginBottom: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  lastScanMeta: {flexDirection: 'row', alignItems: 'center'},
  lastScanMetaIcon: {fontSize: 12, marginRight: 5},
  lastScanMetaText: {fontSize: 12, color: '#7a7a9a'},
  lastScanMetaBold: {color: '#ccc', fontWeight: '600'},
  lastScanUrlRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7,
  },
  lastScanUrlIcon: {fontSize: 11, marginRight: 6},
  lastScanUrl: {flex: 1, fontSize: 11, color: '#7a9aff', textDecorationLine: 'underline'},

  // ── GPS pill ──────────────────────────────────────────────────────────────
  gpsPill: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: 16, marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 14, paddingVertical: 11,
  },
  gpsPillActive: {
    backgroundColor: 'rgba(0,200,83,0.1)',
    borderColor: 'rgba(0,200,83,0.3)',
  },
  gpsPillLeft: {flex: 1, flexDirection: 'row', alignItems: 'center'},
  gpsPillIcon: {fontSize: 20, marginRight: 10},
  gpsPillTextWrap: {flex: 1},
  gpsPillTitle: {fontSize: 13, fontWeight: '700', color: '#fff', marginBottom: 2},
  gpsPillSub: {fontSize: 11, color: '#7a7a9a', lineHeight: 15},
  gpsPillBadge: {
    backgroundColor: 'rgba(0,200,83,0.2)',
    borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: 'rgba(0,200,83,0.4)',
  },
  gpsPillBadgeText: {fontSize: 10, color: ACCENT, fontWeight: '700'},

  // ── Scan button ───────────────────────────────────────────────────────────
  scanBtnWrap: {marginHorizontal: 16, marginTop: 14},
  scanBtn: {
    backgroundColor: ACCENT,
    borderRadius: 18,
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 14, paddingHorizontal: 18,
    shadowColor: ACCENT, shadowOpacity: 0.5,
    shadowRadius: 18, shadowOffset: {width: 0, height: 6},
    elevation: 10,
  },
  scanBtnIconCircle: {
    width: 52, height: 52, borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center', justifyContent: 'center', marginRight: 14,
  },
  scanBtnIcon: {fontSize: 28},
  scanBtnTextBlock: {flex: 1},
  scanBtnTitle: {
    fontSize: 18, fontWeight: '800', color: '#fff', letterSpacing: 0.2, marginBottom: 2,
  },
  scanBtnSub: {fontSize: 11, color: 'rgba(255,255,255,0.72)'},
  scanBtnArrowWrap: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  scanBtnArrow: {fontSize: 22, color: '#fff', fontWeight: '300'},

  // ── Footnote ──────────────────────────────────────────────────────────────
  footnoteRow: {marginTop: 12, alignItems: 'center'},
  footnoteText: {fontSize: 10, color: '#333350', textAlign: 'center', lineHeight: 15},
});

export default MapScreen;
