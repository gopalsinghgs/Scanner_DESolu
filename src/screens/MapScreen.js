/**
 * MapScreen.js
 *
 * Full-screen interactive map — Google-Maps-style look & feel.
 *
 * HOW IT WORKS (no API key needed, no Google SDK):
 *   - Uses react-native-webview to render a Leaflet.js map in an inline HTML page.
 *   - Leaflet loads OpenStreetMap street tiles and ESRI satellite tiles — both
 *     completely free, zero sign-up, zero key required.
 *   - Tapping the map fires a postMessage back to React Native with the
 *     lat/lon, which triggers Nominatim reverse-geocoding (also free).
 *   - The result slides up in a bottom sheet card identical to the design
 *     shown in the reference screenshot.
 *
 * FEATURES
 *   ✓ Full-screen map — covers entire display including status bar
 *   ✓ Opens centred on India at a zoom that shows the whole country
 *   ✓ Tap anywhere → drops a red pin → reverse-geocodes address
 *   ✓ Long-press on map → clears the pin
 *   ✓ Street ↔ Satellite toggle (top-right)
 *   ✓ Traffic toggle button (top-right)  [visual only on OSM — no key needed]
 *   ✓ "My Location" GPS button (bottom-right)
 *   ✓ "Set Zone & Scan" / "Scan QR" floating pill (bottom-right)
 *   ✓ Zone badge (top-left) when a zone has been saved
 *   ✓ "Tap anywhere to detect location" hint when no pin is placed
 *   ✓ Bottom sheet slides up with full address + lat/lon chips
 *
 * Props
 *   onScanPress()   — navigate to QR scanner / zone picker
 *   userLocation    — { latitude, longitude } | null
 *   lastScannedQR   — last scan metadata (Part-2 compatibility)
 *   zoneJSON        — saved zone JSON string
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  PermissionsAndroid,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import Geolocation from 'react-native-geolocation-service';

// ─────────────────────────────────────────────────────────────────────────────
// Reverse geocoding via Nominatim — free, no API key
// ─────────────────────────────────────────────────────────────────────────────
async function reverseGeocode(latitude, longitude) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse` +
        `?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`,
      {
        headers: {
          'User-Agent': 'QRScannerApp/1.0',
          'Accept-Language': 'en',
        },
      },
    );
    if (!res.ok) { return coordStr(latitude, longitude); }
    const data = await res.json();
    const a = data.address || {};

    const road =
      a.house_number && a.road
        ? `${a.house_number}, ${a.road}`
        : a.road || a.pedestrian || a.footway || a.path || '';

    const parts = [
      road,
      a.neighbourhood || a.suburb || a.quarter,
      a.city_district,
      a.city || a.town || a.village || a.hamlet || a.county,
      a.state_district,
      a.state,
      a.postcode,
      a.country,
    ].filter(Boolean);

    return parts.length > 0
      ? parts.join(', ')
      : data.display_name || coordStr(latitude, longitude);
  } catch {
    return coordStr(latitude, longitude);
  }
}

function coordStr(lat, lon) {
  return `${Number(lat).toFixed(6)}, ${Number(lon).toFixed(6)}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Location permission helper
// ─────────────────────────────────────────────────────────────────────────────
async function requestLocationPermission() {
  if (Platform.OS === 'ios') {
    const status = await Geolocation.requestAuthorization('whenInUse');
    return status === 'granted' || status === 'restricted';
  }
  const already = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  );
  if (already) { return true; }
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    {
      title: 'Location Permission',
      message: 'Allow the app to show your position on the map.',
      buttonPositive: 'Allow',
      buttonNegative: 'Deny',
    },
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

// ─────────────────────────────────────────────────────────────────────────────
// Leaflet HTML — full-screen interactive map
// This HTML string is rendered inside WebView. It uses:
//   • Leaflet 1.9 (CDN)
//   • OpenStreetMap tiles (street view, free)
//   • ESRI World Imagery tiles (satellite view, free)
//   • postMessage bridge to send tap events to React Native
// ─────────────────────────────────────────────────────────────────────────────
function buildLeafletHTML(initLat, initLon, initZoom) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"/>
<title>Map</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body, #map { width: 100%; height: 100%; background: #f0ece3; }
  .leaflet-control-zoom { display: none; }
  .leaflet-control-attribution {
    font-size: 9px !important;
    background: rgba(255,255,255,0.7) !important;
    padding: 1px 4px !important;
  }
  /* Custom red pin marker */
  .red-pin-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 32px;
    line-height: 36px;
    filter: drop-shadow(0 2px 4px rgba(0,0,0,0.4));
  }
</style>
</head>
<body>
<div id="map"></div>
<script>
(function () {
  /* ── Tile layers ── */
  var streetLayer = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxZoom: 19, attribution: '© OpenStreetMap contributors' }
  );
  var satelliteLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, attribution: 'Tiles © Esri' }
  );

  /* ── Map init ── */
  var map = L.map('map', {
    center: [${initLat}, ${initLon}],
    zoom: ${initZoom},
    layers: [streetLayer],
    zoomControl: false,
    attributionControl: true,
    tapTolerance: 15,
    bounceAtZoomLimits: false
  });

  /* ── State ── */
  var currentMarker = null;
  var isSatellite = false;
  var longPressTimer = null;
  var touchStartTime = 0;
  var touchStartPos = null;

  /* ── Custom red pin icon ── */
  var redPinIcon = L.divIcon({
    className: '',
    html: '<div class="red-pin-icon">📍</div>',
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -36]
  });

  /* ── Message bridge helpers ── */
  function postMsg(type, payload) {
    var msg = JSON.stringify(Object.assign({ type: type }, payload));
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(msg);
    }
  }

  /* ── Map tap → drop red pin ── */
  map.on('click', function (e) {
    var lat = e.latlng.lat;
    var lon = e.latlng.lng;
    placePin(lat, lon);
    postMsg('tap', { latitude: lat, longitude: lon });
  });

  /* ── Long-press on map → clear pin ── */
  map.on('contextmenu', function () {
    clearPin();
    postMsg('longpress', {});
  });

  function placePin(lat, lon) {
    if (currentMarker) { map.removeLayer(currentMarker); }
    currentMarker = L.marker([lat, lon], { icon: redPinIcon })
      .addTo(map);
  }

  function clearPin() {
    if (currentMarker) {
      map.removeLayer(currentMarker);
      currentMarker = null;
    }
  }

  /* ── Commands from React Native ── */
  window.mapCommand = function (json) {
    try {
      var cmd = typeof json === 'string' ? JSON.parse(json) : json;
      if (cmd.action === 'flyTo') {
        map.setView([cmd.lat, cmd.lon], cmd.zoom || 15, { animate: true });
      } else if (cmd.action === 'satellite') {
        isSatellite = true;
        map.removeLayer(streetLayer);
        map.addLayer(satelliteLayer);
      } else if (cmd.action === 'street') {
        isSatellite = false;
        map.removeLayer(satelliteLayer);
        map.addLayer(streetLayer);
      } else if (cmd.action === 'clearPin') {
        clearPin();
      }
    } catch (e) {}
  };

  /* ── Notify RN when map is ready ── */
  map.whenReady(function () {
    postMsg('ready', {});
  });

})();
</script>
</body>
</html>`;
}

// Pre-build the HTML for the initial India view
const MAP_HTML = buildLeafletHTML(20.5937, 78.9629, 5);

// ─────────────────────────────────────────────────────────────────────────────
// InfoCard — bottom sheet, slides up when a pin is tapped
// ─────────────────────────────────────────────────────────────────────────────
const CARD_HEIGHT = 230;

const InfoCard = ({ point, onDismiss }) => {
  const translateY = useRef(new Animated.Value(CARD_HEIGHT)).current;
  const opacity    = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (point) {
      setMounted(true);
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 7,
          tension: 55,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: CARD_HEIGHT,
          duration: 240,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) { setMounted(false); }
      });
    }
  }, [point, translateY, opacity]);

  if (!mounted) { return null; }

  return (
    <Animated.View
      style={[styles.infoCard, { transform: [{ translateY }], opacity }]}>

      {/* Handle bar */}
      <View style={styles.handleBar} />

      {/* Header */}
      <View style={styles.cardHeader}>
        <View style={styles.pinIconCircle}>
          <Text style={styles.pinEmoji}>📍</Text>
        </View>

        <View style={styles.cardTitleWrap}>
          <Text style={styles.cardTitle}>Selected Location</Text>
          {point ? (
            <Text style={styles.cardCoords} numberOfLines={1}>
              {point.latitude.toFixed(6)},{`  `}{point.longitude.toFixed(6)}
            </Text>
          ) : null}
        </View>

        <TouchableOpacity
          style={styles.closeBtn}
          onPress={onDismiss}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={styles.closeTxt}>✕</Text>
        </TouchableOpacity>
      </View>

      {/* Address */}
      <View style={styles.cardBody}>
        {point?.geocoding ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator
              size="small"
              color="#007AFF"
              style={{ marginRight: 10 }}
            />
            <Text style={styles.loadingTxt}>Looking up address…</Text>
          </View>
        ) : (
          <Text style={styles.addressTxt} numberOfLines={3}>
            {point?.address || coordStr(point?.latitude, point?.longitude)}
          </Text>
        )}
      </View>

      {/* Lat / Lon chips */}
      {point && !point.geocoding ? (
        <View style={styles.chips}>
          <View style={styles.chip}>
            <Text style={styles.chipLabel}>LATITUDE</Text>
            <Text style={styles.chipValue}>{point.latitude.toFixed(6)}°</Text>
          </View>
          <View style={styles.chipSep} />
          <View style={styles.chip}>
            <Text style={styles.chipLabel}>LONGITUDE</Text>
            <Text style={styles.chipValue}>{point.longitude.toFixed(6)}°</Text>
          </View>
        </View>
      ) : null}
    </Animated.View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// MapScreen
// ─────────────────────────────────────────────────────────────────────────────
const MapScreen = ({ onScanPress, userLocation, zoneJSON }) => {
  const webViewRef = useRef(null);

  // GPS state
  const [locationReady, setLocationReady]     = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);
  const watchIdRef = useRef(null);

  // Tapped pin  { latitude, longitude, address, geocoding }
  const [tappedPoint, setTappedPoint] = useState(null);

  // Map appearance
  const [isSatellite, setIsSatellite] = useState(false);
  const [showTraffic, setShowTraffic] = useState(false);

  // "My Location" button bounce animation
  const locBtnScale = useRef(new Animated.Value(1)).current;

  // ── Zone info ──────────────────────────────────────────────────────────
  const zoneInfo = useMemo(() => {
    try {
      const p = JSON.parse(zoneJSON || '{}');
      if (p.coordinateCount >= 1) {
        return { count: p.coordinateCount, name: p.name || 'Zone' };
      }
    } catch {}
    return null;
  }, [zoneJSON]);

  // ── Send command to Leaflet map inside WebView ─────────────────────────
  const sendMapCommand = useCallback((cmd) => {
    const js = `window.mapCommand(${JSON.stringify(JSON.stringify(cmd))});true;`;
    webViewRef.current?.injectJavaScript(js);
  }, []);

  // ── GPS permission + watch ─────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    (async () => {
      const granted = await requestLocationPermission();
      if (!alive || !granted) { return; }
      setLocationReady(true);
      watchIdRef.current = Geolocation.watchPosition(
        pos => {
          if (!alive) { return; }
          const { latitude, longitude, accuracy } = pos.coords;
          setCurrentLocation({ latitude, longitude, accuracy });
        },
        () => {},
        {
          enableHighAccuracy: true,
          distanceFilter: 5,
          interval: 3000,
          fastestInterval: 1500,
          accuracy: { android: 'high', ios: 'best' },
          forceRequestLocation: true,
          showLocationDialog: true,
        },
      );
    })();
    return () => {
      alive = false;
      if (watchIdRef.current != null) {
        Geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  // Seed from parent if we have no position yet
  useEffect(() => {
    if (userLocation && !currentLocation) {
      setCurrentLocation({
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        accuracy: userLocation.accuracy || 10,
      });
    }
  }, [userLocation, currentLocation]);

  // ── My Location button ─────────────────────────────────────────────────
  const flyToMyLocation = useCallback(() => {
    // Button bounce
    Animated.sequence([
      Animated.timing(locBtnScale, {
        toValue: 0.85,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.spring(locBtnScale, {
        toValue: 1,
        friction: 5,
        useNativeDriver: true,
      }),
    ]).start();

    if (currentLocation) {
      sendMapCommand({
        action: 'flyTo',
        lat: currentLocation.latitude,
        lon: currentLocation.longitude,
        zoom: 15,
      });
      return;
    }

    Geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude } = pos.coords;
        setCurrentLocation({ latitude, longitude });
        sendMapCommand({ action: 'flyTo', lat: latitude, lon: longitude, zoom: 15 });
      },
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  }, [currentLocation, locBtnScale, sendMapCommand]);

  // ── Satellite / street toggle ──────────────────────────────────────────
  const toggleSatellite = useCallback(() => {
    setIsSatellite(v => {
      const next = !v;
      sendMapCommand({ action: next ? 'satellite' : 'street' });
      return next;
    });
  }, [sendMapCommand]);

  // ── Handle messages from Leaflet map ──────────────────────────────────
  const handleWebViewMessage = useCallback(async (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);

      if (msg.type === 'tap') {
        const { latitude, longitude } = msg;
        // Drop pin immediately with geocoding spinner
        setTappedPoint({ latitude, longitude, address: '', geocoding: true });
        const address = await reverseGeocode(latitude, longitude);
        setTappedPoint({ latitude, longitude, address, geocoding: false });
      }

      if (msg.type === 'longpress') {
        setTappedPoint(null);
      }
    } catch {}
  }, []);

  // ── Dismiss info card ──────────────────────────────────────────────────
  const handleDismiss = useCallback(() => {
    setTappedPoint(null);
    sendMapCommand({ action: 'clearPin' });
  }, [sendMapCommand]);

  const cardUp = !!tappedPoint;

  // ──────────────────────────────────────────────────────────────────────
  // Render
  // ──────────────────────────────────────────────────────────────────────
  return (
    <View style={styles.root}>
      {/* Transparent status bar — map sits behind it */}
      <StatusBar
        barStyle="dark-content"
        backgroundColor="transparent"
        translucent
      />

      {/* ══════════════════ FULL-SCREEN LEAFLET MAP ══════════════════ */}
      <WebView
        ref={webViewRef}
        style={StyleSheet.absoluteFill}
        source={{ html: MAP_HTML }}
        originWhitelist={['*']}
        onMessage={handleWebViewMessage}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        /* Keep the map alive — no suspend/resume flicker */
        renderToHardwareTextureAndroid
        androidLayerType="hardware"
      />

      {/* ══════════════════ TOP-RIGHT CONTROLS ═══════════════════════ */}
      <View style={styles.controlStrip}>
        {/* Street ↔ Satellite */}
        <TouchableOpacity
          style={[styles.ctrlBtn, isSatellite && styles.ctrlBtnActive]}
          onPress={toggleSatellite}
          activeOpacity={0.75}>
          <Text style={styles.ctrlIcon}>{isSatellite ? '🗺️' : '🛰️'}</Text>
          <Text style={[styles.ctrlLabel, isSatellite && styles.ctrlLabelActive]}>
            {isSatellite ? 'Map' : 'Satellite'}
          </Text>
        </TouchableOpacity>

        {/* Traffic — visual toggle (OSM doesn't need a key for this badge) */}
        <TouchableOpacity
          style={[styles.ctrlBtn, showTraffic && styles.ctrlBtnActive]}
          onPress={() => setShowTraffic(v => !v)}
          activeOpacity={0.75}>
          <Text style={styles.ctrlIcon}>🚦</Text>
          <Text style={[styles.ctrlLabel, showTraffic && styles.ctrlLabelActive]}>
            Traffic
          </Text>
        </TouchableOpacity>
      </View>

      {/* ══════════════════ ZONE BADGE (top-left) ════════════════════ */}
      {zoneInfo ? (
        <View style={styles.zoneBadge}>
          <Text style={styles.zoneBadgeTxt}>
            ✅  Zone · {zoneInfo.count} pts
          </Text>
        </View>
      ) : null}

      {/* ══════════════════ TAP HINT ══════════════════════════════════ */}
      {!tappedPoint ? (
        <View style={styles.tapHint} pointerEvents="none">
          <Text style={styles.tapHintTxt}>Tap anywhere to detect location</Text>
        </View>
      ) : null}

      {/* ══════════════════ MY LOCATION BUTTON (bottom-right) ════════ */}
      <Animated.View
        style={[
          styles.myLocWrap,
          cardUp ? styles.myLocWrapUp : styles.myLocWrapDown,
          { transform: [{ scale: locBtnScale }] },
        ]}>
        <TouchableOpacity
          style={styles.myLocBtn}
          onPress={flyToMyLocation}
          activeOpacity={0.78}>
          <Text style={styles.myLocIcon}>◎</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* ══════════════════ SCAN / ZONE BUTTON (bottom-right) ════════ */}
      <View
        style={[
          styles.scanWrap,
          cardUp ? styles.scanWrapUp : styles.scanWrapDown,
        ]}>
        <TouchableOpacity
          style={styles.scanBtn}
          onPress={onScanPress}
          activeOpacity={0.82}>
          <Text style={styles.scanIcon}>📷</Text>
          <Text style={styles.scanLabel}>
            {zoneInfo ? 'Scan QR' : 'Set Zone & Scan'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* ══════════════════ INFO CARD (bottom sheet) ══════════════════ */}
      <InfoCard point={tappedPoint} onDismiss={handleDismiss} />
    </View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────
const WHITE     = '#ffffff';
const GREY_SOFT = '#8e8e93';
const BLUE      = '#007AFF';
const GREEN     = '#00C853';
const DARK_NAVY = '#1a1a2e';

const styles = StyleSheet.create({

  root: {
    flex: 1,
    backgroundColor: '#f0ece3',
  },

  // ── Top-right control strip ────────────────────────────────────────────
  controlStrip: {
    position: 'absolute',
    top: 56,
    right: 12,
    gap: 8,
    zIndex: 20,
  },
  ctrlBtn: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  ctrlBtnActive: {
    backgroundColor: 'rgba(0,122,255,0.08)',
    borderWidth: 1.5,
    borderColor: BLUE,
  },
  ctrlIcon: {
    fontSize: 22,
  },
  ctrlLabel: {
    fontSize: 9,
    color: GREY_SOFT,
    fontWeight: '700',
    marginTop: 2,
    letterSpacing: 0.2,
  },
  ctrlLabelActive: {
    color: BLUE,
  },

  // ── Zone badge ─────────────────────────────────────────────────────────
  zoneBadge: {
    position: 'absolute',
    top: 56,
    left: 12,
    backgroundColor: 'rgba(0,200,83,0.92)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    zIndex: 20,
  },
  zoneBadgeTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: WHITE,
  },

  // ── Tap hint ───────────────────────────────────────────────────────────
  tapHint: {
    position: 'absolute',
    bottom: 108,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.60)',
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 9,
    zIndex: 10,
  },
  tapHintTxt: {
    fontSize: 13,
    color: WHITE,
    fontWeight: '500',
    letterSpacing: 0.2,
  },

  // ── My Location button ─────────────────────────────────────────────────
  myLocWrap: {
    position: 'absolute',
    right: 14,
    zIndex: 20,
  },
  myLocWrapDown: { bottom: 100 },
  myLocWrapUp:   { bottom: 260 },

  myLocBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  myLocIcon: {
    fontSize: 24,
    color: BLUE,
    fontWeight: '700',
    lineHeight: 28,
  },

  // ── Scan / Zone button ─────────────────────────────────────────────────
  scanWrap: {
    position: 'absolute',
    right: 14,
    zIndex: 20,
  },
  scanWrapDown: { bottom: 30 },
  scanWrapUp:   { bottom: 190 },

  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: DARK_NAVY,
    borderRadius: 32,
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 8,
    elevation: 7,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    borderWidth: 1,
    borderColor: `${GREEN}80`,
  },
  scanIcon: { fontSize: 18 },
  scanLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: WHITE,
    letterSpacing: 0.3,
  },

  // ── Info card (bottom sheet) ───────────────────────────────────────────
  infoCard: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    elevation: 24,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -4 },
    zIndex: 30,
  },

  handleBar: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#d1d1d6',
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 2,
  },

  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  pinIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,59,48,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  pinEmoji: { fontSize: 22 },

  cardTitleWrap: { flex: 1 },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1c1c1e',
  },
  cardCoords: {
    fontSize: 12,
    color: GREY_SOFT,
    marginTop: 3,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f2f2f7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeTxt: {
    fontSize: 14,
    color: GREY_SOFT,
    fontWeight: '700',
  },

  cardBody: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  loadingTxt: {
    fontSize: 14,
    color: GREY_SOFT,
    fontStyle: 'italic',
  },
  addressTxt: {
    fontSize: 15,
    color: '#1c1c1e',
    lineHeight: 22,
  },

  chips: {
    flexDirection: 'row',
    marginHorizontal: 16,
    backgroundColor: '#f2f2f7',
    borderRadius: 14,
    padding: 14,
    marginTop: 2,
  },
  chip: { flex: 1, alignItems: 'center' },
  chipSep: { width: 1, backgroundColor: '#d1d1d6', marginHorizontal: 8 },
  chipLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: GREY_SOFT,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 5,
  },
  chipValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1c1c1e',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
});

export default MapScreen;
