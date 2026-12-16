/**
 * CoordinatePickerScreen.js
 *
 * MAX Hospital – Patient Delight & Helpdesk Management
 * by DreamSol
 *
 * Shows a real Google Map (react-native-maps).
 * The user taps anywhere on the map to drop a pin, OR taps
 * "Add My Current Location" to pin their live GPS position.
 *
 * Rules
 *   • Minimum 8 pins  → Save button unlocks
 *   • Maximum 20 pins → tap-to-add is disabled
 *   • Each pin is reverse-geocoded to a FULL street-level address
 *   • A green polygon connects all pins (zone boundary preview)
 *
 * Props
 *   onZoneSaved(zoneJSON: string)  → navigate to ZoneConfirmScreen
 *   onBack()                       → back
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
import MapView, {Marker, Polygon, PROVIDER_GOOGLE} from 'react-native-maps';
import Geolocation from 'react-native-geolocation-service';
import {googleReverseGeocode} from '../config/googleApi';
import {saveZone} from '../utils/zoneStorage';

// ─────────────────────────────────────────────────────────────────────────────
// Design Tokens
// ─────────────────────────────────────────────────────────────────────────────

const PRIMARY    = '#0A84FF';
const PRIMARY_DK = '#005EC4';
const ACCENT     = '#30D158';
const DANGER     = '#FF453A';
const WARNING    = '#FFD60A';
const BG         = '#0C0F1E';
const SURFACE    = '#131729';
const SURFACE2   = '#1C2033';
const BORDER     = '#2A2F4A';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#A0AABF';
const TEXT3      = '#4A5168';

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const MIN_PINS = 8;
const MAX_PINS = 20;
const {width: SW, height: SH} = Dimensions.get('window');
const MAP_HEIGHT = Math.round(SH * 0.48);

// ─────────────────────────────────────────────────────────────────────────────
// Permissions
// ─────────────────────────────────────────────────────────────────────────────

async function ensureLocationPermission() {
  if (Platform.OS === 'ios') {
    const s = await Geolocation.requestAuthorization('whenInUse');
    return s === 'granted' || s === 'restricted';
  }
  const already = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  );
  if (already) {return true;}
  const r = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    {
      title: 'Location Permission Required',
      message: 'We need GPS so you can drop coordinate pins on the map.',
      buttonPositive: 'Allow',
      buttonNegative: 'Deny',
    },
  );
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

function getGPSOnce() {
  return new Promise((resolve, reject) =>
    Geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0,
      accuracy: {android: 'high', ios: 'best'},
      forceRequestLocation: true,
      showLocationDialog: true,
    }),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Full reverse geocoder  (Google → Nominatim fallback)
// Always returns a complete street-level address string.
// ─────────────────────────────────────────────────────────────────────────────

async function fetchFullAddress(lat, lon) {
  // 1 — Google Geocoding API (most complete)
  const g = await googleReverseGeocode(lat, lon);
  if (g && g.length > 20) {return g;}

  // 2 — Nominatim fallback (zoom=18 → street level)
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse` +
        `?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
      {headers: {'User-Agent': 'QRScannerApp/1.0', 'Accept-Language': 'en'}},
    );
    if (!res.ok) {return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;}
    const data = await res.json();
    const a = data.address || {};
    const parts = [
      a.house_number && a.road
        ? `${a.house_number}, ${a.road}`
        : a.road || a.pedestrian || a.footway || a.path,
      a.neighbourhood || a.suburb || a.quarter,
      a.city_district,
      a.city || a.town || a.village || a.hamlet || a.county,
      a.state_district,
      a.state || a.region,
      a.postcode,
      a.country,
    ]
      .filter(Boolean)
      .join(', ');
    return parts || data.display_name || `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  } catch {
    return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Progress bar sub-component
// ─────────────────────────────────────────────────────────────────────────────

const ProgressBar = ({count}) => {
  const anim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pct = Math.min(1, count / MIN_PINS);

  useEffect(() => {
    Animated.timing(anim, {
      toValue: pct,
      duration: 380,
      useNativeDriver: false,
    }).start();
  }, [pct, anim]);

  // Pulse animation for "Ready to save" label
  useEffect(() => {
    if (count >= MIN_PINS) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {toValue: 0.5, duration: 800, useNativeDriver: true}),
          Animated.timing(pulseAnim, {toValue: 1, duration: 800, useNativeDriver: true}),
        ]),
      );
      pulse.start();
      return () => pulse.stop();
    } else {
      pulseAnim.setValue(1);
    }
  }, [count >= MIN_PINS, pulseAnim]); // eslint-disable-line react-hooks/exhaustive-deps

  // Color transition: red (0–3) → orange (4–6) → yellow (7) → green (8+)
  const barColor =
    count >= MIN_PINS
      ? ACCENT
      : count >= 7
      ? WARNING
      : count >= 4
      ? '#FF9F0A'
      : DANGER;

  return (
    <View style={styles.progressWrap}>
      <View style={styles.progressTrack}>
        <Animated.View
          style={[
            styles.progressFill,
            {
              backgroundColor: barColor,
              width: anim.interpolate({
                inputRange: [0, 1],
                outputRange: ['0%', '100%'],
              }),
            },
          ]}
        />
      </View>
      <View style={styles.progressRow}>
        <Text style={[styles.progressCount, {color: barColor}]}>
          {count} / {MIN_PINS} minimum
        </Text>
        {count >= MIN_PINS ? (
          <Animated.Text style={[styles.progressReady, {opacity: pulseAnim}]}>
            ✓ Ready to save
          </Animated.Text>
        ) : (
          <Text style={styles.progressMax}>20 max</Text>
        )}
      </View>
    </View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Pin card sub-component
// ─────────────────────────────────────────────────────────────────────────────

const PinCard = ({pin, index, onRemove}) => {
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(14)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {toValue: 1, duration: 260, useNativeDriver: true}),
      Animated.timing(slide, {toValue: 0, duration: 260, useNativeDriver: true}),
    ]).start();
  }, [fade, slide]);

  return (
    <Animated.View
      style={[styles.pinCard, {opacity: fade, transform: [{translateY: slide}]}]}>
      {/* Number badge */}
      <View style={styles.pinNum}>
        <Text style={styles.pinNumText}>{index + 1}</Text>
      </View>

      {/* Body */}
      <View style={styles.pinBody}>
        {pin.geocoding ? (
          <View style={styles.pinGeocodingRow}>
            <ActivityIndicator size="small" color={PRIMARY} />
            <Text style={styles.pinGeocodingText}>Looking up address…</Text>
          </View>
        ) : (
          <Text style={styles.pinAddress} numberOfLines={3}>
            {pin.address}
          </Text>
        )}
        <View style={styles.pinMetaRow}>
          <Text style={styles.pinCoords}>
            {pin.latitude.toFixed(6)},{'  '}
            {pin.longitude.toFixed(6)}
          </Text>
          {pin.accuracy ? (
            <View style={styles.pinAccBadge}>
              <Text style={styles.pinAccText}>±{Math.round(pin.accuracy)} m</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.pinTime}>
          {new Date(pin.addedAt).toLocaleString('en-IN', {
            day: '2-digit', month: 'short',
            hour: '2-digit', minute: '2-digit',
          })}
        </Text>
      </View>

      {/* Remove */}
      <TouchableOpacity
        style={styles.pinRemove}
        onPress={() => onRemove(index)}
        hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
        <Text style={styles.pinRemoveText}>✕</Text>
      </TouchableOpacity>
    </Animated.View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Main screen
// ─────────────────────────────────────────────────────────────────────────────

const CoordinatePickerScreen = ({onZoneSaved, onBack}) => {

  // ── State ────────────────────────────────────────────────────────────────
  const [permState, setPermState]       = useState('requesting'); // 'requesting'|'denied'|'ready'
  const [currentLoc, setCurrentLoc]     = useState(null);         // {lat, lon, accuracy}
  const [currentAddress, setCurrentAddress] = useState('');
  const [gpsBusy, setGpsBusy]           = useState(false);
  const [gpsError, setGpsError]         = useState('');
  const [pins, setPins]                 = useState([]);
  const [addingGPS, setAddingGPS]       = useState(false);
  const [saving, setSaving]             = useState(false);
  const [mapReady, setMapReady]         = useState(false);

  const watchRef   = useRef(null);
  const mapRef     = useRef(null);
  const addrOnce   = useRef(false);

  // ── Initial region (India fallback until GPS is ready) ───────────────────
  const [region, setRegion] = useState({
    latitude: 20.5937,
    longitude: 78.9629,
    latitudeDelta: 20,
    longitudeDelta: 20,
  });

  // ── Polygon coords for the zone preview ─────────────────────────────────
  const polygonCoords = useMemo(
    () => pins.map(p => ({latitude: p.latitude, longitude: p.longitude})),
    [pins],
  );

  // ─────────────────────────────────────────────────────────────────────────
  // On mount — permission + GPS watch
  // ─────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;

    (async () => {
      const granted = await ensureLocationPermission();
      if (!alive) {return;}
      if (!granted) {setPermState('denied'); return;}
      setPermState('ready');
      startGPSWatch();
    })();

    return () => {
      alive = false;
      if (watchRef.current != null) {
        Geolocation.clearWatch(watchRef.current);
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ─────────────────────────────────────────────────────────────────────────
  // GPS watch
  // ─────────────────────────────────────────────────────────────────────────
  const startGPSWatch = useCallback(() => {
    setGpsBusy(true);

    watchRef.current = Geolocation.watchPosition(
      async pos => {
        const {latitude, longitude, accuracy} = pos.coords;
        setCurrentLoc({latitude, longitude, accuracy});
        setGpsBusy(false);
        setGpsError('');

        // Centre map on user the first time
        const zoom = 0.004;
        const newRegion = {
          latitude,
          longitude,
          latitudeDelta: zoom,
          longitudeDelta: zoom,
        };
        setRegion(newRegion);
        mapRef.current?.animateToRegion(newRegion, 800);

        // Reverse-geocode once
        if (!addrOnce.current) {
          addrOnce.current = true;
          const addr = await fetchFullAddress(latitude, longitude);
          setCurrentAddress(addr);
        }
      },
      err => {
        setGpsBusy(false);
        setGpsError(
          err?.code === 3
            ? 'GPS timed out. Move outdoors and try again.'
            : err?.message || 'GPS unavailable.',
        );
      },
      {
        enableHighAccuracy: true,
        distanceFilter: 3,
        interval: 2000,
        fastestInterval: 1000,
        accuracy: {android: 'high', ios: 'best'},
        forceRequestLocation: true,
        showLocationDialog: true,
      },
    );
  }, []);

  // ─────────────────────────────────────────────────────────────────────────
  // Add pin by tapping the map
  // ─────────────────────────────────────────────────────────────────────────
  const handleMapPress = useCallback(
    async e => {
      if (pins.length >= MAX_PINS) {return;}
      const {latitude, longitude} = e.nativeEvent.coordinate;
      Vibration.vibrate(40);

      // Add a placeholder pin immediately (address loading)
      const placeholder = {
        latitude,
        longitude,
        accuracy: null,
        address: '',
        geocoding: true,
        addedAt: new Date().toISOString(),
      };

      setPins(prev => {
        if (prev.length >= MAX_PINS) {return prev;}
        return [...prev, placeholder];
      });

      // Fetch full address in background
      const addr = await fetchFullAddress(latitude, longitude);

      // Replace placeholder with resolved address
      setPins(prev =>
        prev.map(p =>
          p.latitude === latitude &&
          p.longitude === longitude &&
          p.geocoding === true
            ? {...p, address: addr, geocoding: false}
            : p,
        ),
      );
    },
    [pins.length],
  );

  // ─────────────────────────────────────────────────────────────────────────
  // Add pin at current GPS location (button tap)
  // ─────────────────────────────────────────────────────────────────────────
  const handleAddGPSPin = useCallback(async () => {
    if (pins.length >= MAX_PINS) {return;}
    if (!currentLoc) {
      setGpsError('GPS not ready yet. Please wait a moment.');
      return;
    }

    Vibration.vibrate(60);
    setAddingGPS(true);

    try {
      const pos = await getGPSOnce();
      const {latitude, longitude, accuracy} = pos.coords;

      // Add placeholder
      const ts = new Date().toISOString();
      setPins(prev => {
        if (prev.length >= MAX_PINS) {return prev;}
        return [
          ...prev,
          {latitude, longitude, accuracy, address: '', geocoding: true, addedAt: ts},
        ];
      });

      // Fetch address
      const addr = await fetchFullAddress(latitude, longitude);
      setPins(prev =>
        prev.map(p =>
          p.latitude === latitude &&
          p.longitude === longitude &&
          p.addedAt === ts
            ? {...p, address: addr, geocoding: false}
            : p,
        ),
      );

      addrOnce.current = true;
      setCurrentAddress(addr);
      Vibration.vibrate([0, 60, 60, 120]);
    } catch {
      setGpsError('Could not get GPS fix. Try again outdoors.');
    } finally {
      setAddingGPS(false);
    }
  }, [currentLoc, pins.length]);

  // ─────────────────────────────────────────────────────────────────────────
  // Remove pin
  // ─────────────────────────────────────────────────────────────────────────
  const handleRemovePin = useCallback(index => {
    setPins(prev => prev.filter((_, i) => i !== index));
  }, []);

  // ─────────────────────────────────────────────────────────────────────────
  // Save zone
  // ─────────────────────────────────────────────────────────────────────────
  const handleSave = useCallback(async () => {
    if (pins.length < MIN_PINS) {return;}
    setSaving(true);
    try {
      const json = saveZone(
        `Zone_${new Date().toISOString().slice(0, 10)}`,
        pins,
      );
      await new Promise(r => setTimeout(r, 400));
      Vibration.vibrate([0, 80, 80, 160]);
      onZoneSaved(json);
    } finally {
      setSaving(false);
    }
  }, [pins, onZoneSaved]);

  const openSettings = useCallback(() => {
    Platform.OS === 'ios'
      ? Linking.openURL('app-settings:')
      : Linking.openSettings();
  }, []);

  // ── Derived ──────────────────────────────────────────────────────────────
  const canAdd    = pins.length < MAX_PINS && !addingGPS;
  const canSave   = pins.length >= MIN_PINS && !saving;
  const remaining = Math.max(0, MIN_PINS - pins.length);
  const slots     = Math.max(0, MAX_PINS - pins.length);

  // ══════════════════════════════════════════════════════════════════════════
  // RENDER — permission requesting
  // ══════════════════════════════════════════════════════════════════════════
  if (permState === 'requesting') {
    return (
      <View style={styles.centred}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={styles.permSpinnerWrap}>
          <ActivityIndicator size="large" color={PRIMARY} />
        </View>
        <Text style={styles.centredTitle}>Requesting Location…</Text>
        <Text style={styles.centredSub}>
          We need GPS so you can drop coordinate pins on the map.
        </Text>
      </View>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RENDER — permission denied
  // ══════════════════════════════════════════════════════════════════════════
  if (permState === 'denied') {
    return (
      <View style={styles.centred}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={styles.deniedCard}>
          <Text style={styles.bigEmoji}>📍</Text>
          <Text style={styles.centredTitle}>Location Permission Required</Text>
          <Text style={styles.centredSub}>
            Please enable Location in your device Settings so the map can centre
            on your position.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={openSettings}>
            <Text style={styles.primaryBtnText}>Open Settings</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
            <Text style={styles.ghostBtnText}>← Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RENDER — main UI
  // ══════════════════════════════════════════════════════════════════════════
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* ── HEADER ── */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.7}>
          <Text style={styles.backBtnText}>‹</Text>
        </TouchableOpacity>
        <View style={styles.headerMid}>
          <Text style={styles.headerTitle}>Define Zone</Text>
          <Text style={styles.headerSub}>
            Tap to drop pins · {pins.length}/{MAX_PINS}
          </Text>
        </View>
        <View
          style={[
            styles.headerBadge,
            pins.length >= MIN_PINS && styles.headerBadgeReady,
          ]}>
          <Text style={styles.headerBadgeText}>{pins.length}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">

        {/* ══════════════════════════════════════════════════
            GOOGLE MAP
        ══════════════════════════════════════════════════ */}
        <View style={styles.mapCard}>

          {/* GPS status pill overlay at top of map */}
          <View style={styles.mapStatusPill} pointerEvents="none">
            <View
              style={[
                styles.gpsDot,
                currentLoc && !gpsBusy ? styles.gpsDotOn : styles.gpsDotWait,
              ]}
            />
            <Text style={styles.mapStatusText}>
              {gpsBusy
                ? 'Acquiring GPS…'
                : currentLoc
                ? 'GPS Active'
                : 'Waiting for GPS…'}
            </Text>
            {currentLoc ? (
              <View style={styles.accPill}>
                <Text style={styles.accPillText}>
                  ±{Math.round(currentLoc.accuracy ?? 99)} m
                </Text>
              </View>
            ) : null}
          </View>

          {/* ── The actual MapView ── */}
          <MapView
            ref={mapRef}
            provider={PROVIDER_GOOGLE}
            style={[styles.map, {height: MAP_HEIGHT}]}
            initialRegion={region}
            showsUserLocation
            showsMyLocationButton={false}
            showsCompass
            showsScale
            mapType="standard"
            onMapReady={() => setMapReady(true)}
            onPress={canAdd ? handleMapPress : undefined}
            onLongPress={canAdd ? handleMapPress : undefined}>

            {/* Zone polygon (shown when ≥ 3 pins) */}
            {polygonCoords.length >= 3 && (
              <Polygon
                coordinates={polygonCoords}
                strokeColor={ACCENT}
                strokeWidth={2}
                fillColor="rgba(48,209,88,0.15)"
              />
            )}

            {/* Pin markers */}
            {pins.map((pin, i) => (
              <Marker
                key={`${pin.addedAt}-${i}`}
                coordinate={{
                  latitude: pin.latitude,
                  longitude: pin.longitude,
                }}
                title={`Pin ${i + 1}`}
                description={
                  pin.geocoding ? 'Looking up address…' : pin.address
                }
                pinColor={ACCENT}>
                {/* Custom numbered marker */}
                <View style={styles.markerWrap}>
                  <View style={styles.markerBubble}>
                    <Text style={styles.markerNum}>{i + 1}</Text>
                  </View>
                  <View style={styles.markerTail} />
                </View>
              </Marker>
            ))}
          </MapView>

          {/* Map not ready overlay */}
          {!mapReady && (
            <View style={[styles.mapLoadingOverlay, {height: MAP_HEIGHT}]}>
              <ActivityIndicator size="large" color={ACCENT} />
              <Text style={styles.mapLoadingText}>Loading satellite view…</Text>
            </View>
          )}

          {/* Instructions overlay — only when no pins yet */}
          {mapReady && pins.length === 0 && (
            <View style={styles.mapInstructOverlay} pointerEvents="none">
              <View style={styles.mapInstructBubble}>
                <Text style={styles.mapInstructIcon}>👆</Text>
                <Text style={styles.mapInstructText}>
                  Tap to drop your first pin
                </Text>
              </View>
            </View>
          )}

          {/* ── Last-selected coordinate address panel (overlays bottom of map) ── */}
          {pins.length > 0 ? (
            <View style={styles.mapAddrPanel}>
              {/* Pin count pill — left side */}
              <View style={styles.mapAddrPinPill}>
                <Text style={styles.mapAddrPinPillText}>
                  📌 {pins.length}/{MAX_PINS}
                </Text>
              </View>

              {/* Address of the most recently added pin */}
              <View style={styles.mapAddrBody}>
                <Text style={styles.mapAddrLabel}>
                  COORDINATE {pins.length} — SELECTED LOCATION
                </Text>
                {pins[pins.length - 1].geocoding ? (
                  <View style={styles.mapAddrLoadingRow}>
                    <ActivityIndicator size="small" color={ACCENT} />
                    <Text style={styles.mapAddrLoadingText}>
                      Fetching address…
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.mapAddrText} numberOfLines={2}>
                    {pins[pins.length - 1].address}
                  </Text>
                )}
                <Text style={styles.mapAddrCoords}>
                  {pins[pins.length - 1].latitude.toFixed(6)},{'  '}
                  {pins[pins.length - 1].longitude.toFixed(6)}
                </Text>
              </View>
            </View>
          ) : (
            /* When no pin yet — show just the count badge */
            <View style={styles.mapCountBadge}>
              <Text style={styles.mapCountText}>📌 {pins.length}/{MAX_PINS}</Text>
            </View>
          )}

          {/* Map legend */}
          <View style={styles.mapLegend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, {backgroundColor: PRIMARY}]} />
              <Text style={styles.legendLabel}>You</Text>
            </View>
            <View style={styles.legendSep} />
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, {backgroundColor: ACCENT}]} />
              <Text style={styles.legendLabel}>Pins</Text>
            </View>
            <View style={styles.legendSep} />
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, {
                backgroundColor: 'rgba(48,209,88,0.3)',
                borderWidth: 1, borderColor: ACCENT,
              }]} />
              <Text style={styles.legendLabel}>Zone area</Text>
            </View>
          </View>
        </View>

        {/* ══════════════════════════════════════════════════
            YOUR LOCATION ADDRESS
        ══════════════════════════════════════════════════ */}
        {currentAddress ? (
          <View style={styles.addrCard}>
            <View style={styles.addrCardHeader}>
              <Text style={styles.addrCardIcon}>📍</Text>
              <Text style={styles.addrLabel}>YOUR LOCATION</Text>
            </View>
            <Text style={styles.addrText}>{currentAddress}</Text>
            {currentLoc && (
              <Text style={styles.addrCoords}>
                {currentLoc.latitude.toFixed(6)},{' '}
                {currentLoc.longitude.toFixed(6)}
              </Text>
            )}
          </View>
        ) : gpsBusy ? (
          <View style={styles.addrWaiting}>
            <ActivityIndicator size="small" color={PRIMARY} />
            <Text style={styles.addrWaitingText}>Getting your location…</Text>
          </View>
        ) : null}

        {/* GPS Error Banner */}
        {gpsError ? (
          <View style={styles.gpsErrBox}>
            <Text style={styles.gpsErrIcon}>⚠️</Text>
            <Text style={styles.gpsErrText}>{gpsError}</Text>
          </View>
        ) : null}

        {/* ══════════════════════════════════════════════════
            PROGRESS BAR
        ══════════════════════════════════════════════════ */}
        <ProgressBar count={pins.length} />

        {/* ══════════════════════════════════════════════════
            ADD GPS PIN BUTTON
        ══════════════════════════════════════════════════ */}
        <View style={styles.addBtnSection}>
          <TouchableOpacity
            style={[styles.addGPSBtn, !canAdd && styles.addGPSBtnDisabled]}
            onPress={handleAddGPSPin}
            disabled={!canAdd}
            activeOpacity={0.82}>
            {addingGPS ? (
              <>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.addGPSBtnText}>Adding GPS pin…</Text>
              </>
            ) : (
              <>
                <Text style={styles.addGPSBtnIcon}>📌</Text>
                <Text style={styles.addGPSBtnText}>
                  {pins.length >= MAX_PINS
                    ? 'Maximum Pins Reached'
                    : 'Add Pin at My Current Location'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {/* Tap-map hint */}
          {canAdd && (
            <View style={styles.orRow}>
              <View style={styles.orLine} />
              <Text style={styles.orText}>or tap the map to drop a pin</Text>
              <View style={styles.orLine} />
            </View>
          )}

          {/* Status hints */}
          {pins.length < MIN_PINS && (
            <View style={styles.hintBox}>
              <Text style={styles.hintText}>
                💡  {remaining} more pin{remaining !== 1 ? 's' : ''} needed to unlock Save.{' '}
                Walk to each boundary point and tap the map or the button above.
              </Text>
            </View>
          )}
          {pins.length >= MIN_PINS && slots > 0 && (
            <Text style={styles.hintGreen}>
              ✓ Minimum reached · {slots} more slot{slots !== 1 ? 's' : ''} available
            </Text>
          )}
          {pins.length >= MAX_PINS && (
            <Text style={styles.hintWarn}>Maximum {MAX_PINS} pins reached</Text>
          )}
        </View>

        {/* ══════════════════════════════════════════════════
            PINS LIST
        ══════════════════════════════════════════════════ */}
        {pins.length > 0 ? (
          <View style={styles.pinsList}>
            <Text style={styles.pinsListTitle}>
              SAVED COORDINATES  ({pins.length})
            </Text>
            {pins.map((pin, i) => (
              <PinCard
                key={`${pin.addedAt}-${i}`}
                pin={pin}
                index={i}
                onRemove={handleRemovePin}
              />
            ))}
          </View>
        ) : (
          /* Empty guide — shown when no pins yet */
          <View style={styles.emptyGuide}>
            <View style={styles.guideStep}>
              <View style={styles.guideNum}><Text style={styles.guideNumText}>1</Text></View>
              <Text style={styles.guideText}>
                Your <Text style={styles.guideBold}>blue dot</Text> on the map shows where you are now.
              </Text>
            </View>
            <View style={styles.guideDivider} />
            <View style={styles.guideStep}>
              <View style={styles.guideNum}><Text style={styles.guideNumText}>2</Text></View>
              <Text style={styles.guideText}>
                <Text style={styles.guideBold}>Tap the map</Text> at each corner of your zone to drop a numbered green pin.
              </Text>
            </View>
            <View style={styles.guideDivider} />
            <View style={styles.guideStep}>
              <View style={styles.guideNum}><Text style={styles.guideNumText}>3</Text></View>
              <Text style={styles.guideText}>
                Add at least <Text style={styles.guideBold}>{MIN_PINS} pins</Text> (up to {MAX_PINS}). The green shape on the map shows your zone.
              </Text>
            </View>
          </View>
        )}

        {/* ══════════════════════════════════════════════════
            SAVE ZONE BUTTON
        ══════════════════════════════════════════════════ */}
        <TouchableOpacity
          style={[styles.saveBtn, !canSave && styles.saveBtnDisabled]}
          onPress={handleSave}
          disabled={!canSave}
          activeOpacity={0.85}>
          {saving ? (
            <>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={styles.saveBtnText}>Saving Zone…</Text>
            </>
          ) : (
            <>
              <Text style={styles.saveBtnIcon}>💾</Text>
              <View style={styles.saveBtnBody}>
                <Text style={styles.saveBtnText}>
                  Save Zone ({pins.length} pins)
                </Text>
                {!canSave && remaining > 0 && (
                  <Text style={styles.saveBtnSub}>
                    Add {remaining} more pin{remaining !== 1 ? 's' : ''} to unlock
                  </Text>
                )}
              </View>
              {canSave && (
                <View style={styles.saveBtnArrow}>
                  <Text style={styles.saveBtnArrowText}>›</Text>
                </View>
              )}
            </>
          )}
        </TouchableOpacity>

        <View style={{height: 32}} />
      </ScrollView>
    </View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({

  // ── Centred (loading / denied) ────────────────────────────────────────────
  centred: {
    flex: 1,
    backgroundColor: BG,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  permSpinnerWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: SURFACE2,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  deniedCard: {
    backgroundColor: SURFACE,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 28,
    alignItems: 'center',
    width: '100%',
  },
  bigEmoji: {fontSize: 56, marginBottom: 16},
  centredTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: TEXT1,
    textAlign: 'center',
    marginBottom: 8,
  },
  centredSub: {
    fontSize: 14,
    color: TEXT2,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 28,
  },
  primaryBtn: {
    backgroundColor: PRIMARY,
    paddingVertical: 15,
    paddingHorizontal: 36,
    borderRadius: 14,
    marginBottom: 12,
    width: '100%',
    alignItems: 'center',
    shadowColor: PRIMARY,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 4},
    elevation: 6,
  },
  primaryBtnText: {color: TEXT1, fontSize: 16, fontWeight: '700'},
  ghostBtn: {paddingVertical: 12, alignItems: 'center'},
  ghostBtnText: {color: TEXT3, fontSize: 14, fontWeight: '500'},

  // ── Root ─────────────────────────────────────────────────────────────────
  root: {flex: 1, backgroundColor: BG},

  // ── Header ───────────────────────────────────────────────────────────────
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 50 : 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: SURFACE2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  backBtnText: {color: TEXT1, fontSize: 22, fontWeight: '300', lineHeight: 26},
  headerMid: {flex: 1, alignItems: 'center'},
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: TEXT1,
    letterSpacing: 0.3,
  },
  headerSub: {fontSize: 12, color: TEXT2, marginTop: 2},
  headerBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: SURFACE2,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  headerBadgeReady: {
    backgroundColor: 'rgba(48,209,88,0.15)',
    borderColor: ACCENT,
  },
  headerBadgeText: {color: TEXT1, fontSize: 15, fontWeight: '800'},

  // ── Scroll ───────────────────────────────────────────────────────────────
  scroll: {flex: 1},
  scrollContent: {paddingBottom: 32},

  // ── Map card ─────────────────────────────────────────────────────────────
  mapCard: {
    backgroundColor: SURFACE,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    marginBottom: 14,
  },

  // GPS status pill — dark pill overlay at top of map
  mapStatusPill: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(13,17,25,0.82)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 7,
    borderWidth: 1,
    borderColor: BORDER,
    alignSelf: 'flex-start',
  },
  gpsDot: {width: 8, height: 8, borderRadius: 4},
  gpsDotOn: {backgroundColor: ACCENT},
  gpsDotWait: {backgroundColor: WARNING},
  mapStatusText: {
    fontSize: 12,
    fontWeight: '600',
    color: TEXT1,
    flex: 1,
  },
  accPill: {
    backgroundColor: 'rgba(48,209,88,0.15)',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(48,209,88,0.35)',
  },
  accPillText: {fontSize: 10, color: ACCENT, fontWeight: '700'},

  // The MapView itself
  map: {width: SW},

  // Loading overlay — dark background
  mapLoadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(12,15,30,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  mapLoadingText: {color: TEXT2, fontSize: 13, fontWeight: '500', marginTop: 4},

  // "Tap to drop a pin" instruction overlay
  mapInstructOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapInstructBubble: {
    backgroundColor: 'rgba(12,15,30,0.78)',
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },
  mapInstructIcon: {fontSize: 30},
  mapInstructText: {
    color: TEXT1,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 20,
  },

  // Pin count badge (shown when no pins yet)
  mapCountBadge: {
    position: 'absolute',
    top: 54,
    left: 12,
    backgroundColor: 'rgba(12,15,30,0.78)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: BORDER,
  },
  mapCountText: {color: TEXT1, fontSize: 12, fontWeight: '700'},

  // Last-selected coordinate address panel (overlays bottom of map)
  mapAddrPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(12,15,30,0.9)',
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  mapAddrPinPill: {
    backgroundColor: 'rgba(48,209,88,0.15)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(48,209,88,0.4)',
    paddingHorizontal: 8,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
    flexShrink: 0,
  },
  mapAddrPinPillText: {
    color: ACCENT,
    fontSize: 11,
    fontWeight: '800',
  },
  mapAddrBody: {flex: 1},
  mapAddrLabel: {
    fontSize: 8,
    fontWeight: '800',
    color: ACCENT,
    letterSpacing: 1.1,
    marginBottom: 3,
  },
  mapAddrLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mapAddrLoadingText: {
    color: TEXT2,
    fontSize: 11,
    fontStyle: 'italic',
  },
  mapAddrText: {
    fontSize: 12,
    color: TEXT1,
    fontWeight: '600',
    lineHeight: 17,
    marginBottom: 3,
  },
  mapAddrCoords: {
    fontSize: 10,
    color: TEXT3,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  // Map legend
  mapLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  legendItem: {flexDirection: 'row', alignItems: 'center', gap: 5},
  legendDot: {width: 10, height: 10, borderRadius: 5},
  legendLabel: {fontSize: 11, color: TEXT2},
  legendSep: {
    width: 1,
    height: 12,
    backgroundColor: BORDER,
    marginHorizontal: 8,
  },

  // Custom marker
  markerWrap: {alignItems: 'center'},
  markerBubble: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: ACCENT,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 4,
    shadowOffset: {width: 0, height: 2},
    elevation: 4,
  },
  markerNum: {color: '#fff', fontSize: 11, fontWeight: '900'},
  markerTail: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: ACCENT,
    marginTop: -1,
  },

  // ── Address card ──────────────────────────────────────────────────────────
  addrCard: {
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  addrCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  addrCardIcon: {fontSize: 16},
  addrLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: TEXT2,
    letterSpacing: 1.4,
  },
  addrText: {
    fontSize: 14,
    color: TEXT1,
    lineHeight: 21,
    fontWeight: '500',
    marginBottom: 6,
  },
  addrCoords: {
    fontSize: 11,
    color: TEXT3,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  addrWaiting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
  },
  addrWaitingText: {color: TEXT2, fontSize: 13},

  // GPS error banner — red-tinted
  gpsErrBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: 'rgba(255,69,58,0.1)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,69,58,0.3)',
  },
  gpsErrIcon: {fontSize: 16, lineHeight: 20},
  gpsErrText: {color: DANGER, fontSize: 13, flex: 1, lineHeight: 20},

  // ── Progress bar ──────────────────────────────────────────────────────────
  progressWrap: {marginHorizontal: 16, marginBottom: 16},
  progressTrack: {
    height: 8,
    backgroundColor: SURFACE2,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },
  progressFill: {height: 8, borderRadius: 4},
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressCount: {fontSize: 12, fontWeight: '600'},
  progressReady: {
    fontSize: 12,
    color: ACCENT,
    fontWeight: '700',
  },
  progressMax: {fontSize: 12, color: TEXT3, fontWeight: '500'},

  // ── Add GPS button ────────────────────────────────────────────────────────
  addBtnSection: {marginHorizontal: 16, marginBottom: 20},
  addGPSBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ACCENT,
    borderRadius: 16,
    height: 56,
    gap: 10,
    shadowColor: ACCENT,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 4},
    elevation: 6,
  },
  addGPSBtnDisabled: {
    backgroundColor: SURFACE2,
    borderWidth: 1,
    borderColor: BORDER,
    shadowOpacity: 0,
    elevation: 0,
    opacity: 0.4,
  },
  addGPSBtnIcon: {fontSize: 20},
  addGPSBtnText: {color: '#fff', fontSize: 15, fontWeight: '700'},

  // "or" divider
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 12,
    gap: 8,
  },
  orLine: {flex: 1, height: 1, backgroundColor: BORDER},
  orText: {color: TEXT3, fontSize: 11},

  // Hints
  hintBox: {
    backgroundColor: SURFACE,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  hintText: {color: TEXT2, fontSize: 12, lineHeight: 18},
  hintGreen: {color: ACCENT, fontSize: 12, textAlign: 'center', marginTop: 6, fontWeight: '600'},
  hintWarn: {color: WARNING, fontSize: 12, textAlign: 'center', marginTop: 6, fontWeight: '600'},

  // ── Pins list ─────────────────────────────────────────────────────────────
  pinsList: {marginHorizontal: 16, marginBottom: 20},
  pinsListTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: TEXT3,
    letterSpacing: 1.6,
    marginBottom: 12,
  },
  pinCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    borderLeftWidth: 3,
    borderLeftColor: PRIMARY,
    padding: 12,
    marginBottom: 10,
  },
  pinNum: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 1,
    flexShrink: 0,
  },
  pinNumText: {color: '#fff', fontSize: 12, fontWeight: '900'},
  pinBody: {flex: 1},
  pinGeocodingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  pinGeocodingText: {color: TEXT2, fontSize: 12, fontStyle: 'italic'},
  pinAddress: {
    fontSize: 13,
    color: TEXT1,
    lineHeight: 19,
    fontWeight: '500',
    marginBottom: 5,
  },
  pinMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  pinCoords: {
    fontSize: 11,
    color: TEXT3,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  pinAccBadge: {
    backgroundColor: 'rgba(48,209,88,0.12)',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: 'rgba(48,209,88,0.3)',
  },
  pinAccText: {fontSize: 10, color: ACCENT, fontWeight: '600'},
  pinTime: {fontSize: 10, color: TEXT3},
  pinRemove: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,69,58,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,69,58,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
    marginTop: 1,
    flexShrink: 0,
  },
  pinRemoveText: {color: DANGER, fontSize: 12, fontWeight: '700'},

  // ── Empty guide ───────────────────────────────────────────────────────────
  emptyGuide: {
    marginHorizontal: 16,
    marginBottom: 20,
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 18,
  },
  guideStep: {flexDirection: 'row', alignItems: 'flex-start', gap: 14},
  guideNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: SURFACE2,
    borderWidth: 1,
    borderColor: PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  guideNumText: {color: PRIMARY, fontSize: 12, fontWeight: '800'},
  guideText: {flex: 1, fontSize: 13, color: TEXT2, lineHeight: 20},
  guideBold: {color: TEXT1, fontWeight: '700'},
  guideDivider: {
    height: 1,
    backgroundColor: BORDER,
    marginVertical: 14,
    marginLeft: 42,
  },

  // ── Save button ───────────────────────────────────────────────────────────
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PRIMARY,
    borderRadius: 16,
    height: 60,
    paddingHorizontal: 20,
    gap: 12,
    marginHorizontal: 16,
    shadowColor: PRIMARY,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: {width: 0, height: 6},
    elevation: 9,
  },
  saveBtnDisabled: {
    backgroundColor: SURFACE2,
    borderWidth: 1,
    borderColor: BORDER,
    shadowOpacity: 0,
    elevation: 0,
  },
  saveBtnIcon: {fontSize: 22},
  saveBtnBody: {flex: 1},
  saveBtnText: {color: TEXT1, fontSize: 16, fontWeight: '800'},
  saveBtnSub: {color: TEXT2, fontSize: 11, marginTop: 2},
  saveBtnArrow: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: PRIMARY_DK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnArrowText: {color: '#fff', fontSize: 22, fontWeight: '300'},
});

export default CoordinatePickerScreen;
