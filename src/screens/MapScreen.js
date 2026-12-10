/**
 * MapScreen.js
 *
 * Full-screen Google-Maps-style Leaflet map.
 * Zero API keys needed — OpenStreetMap + ESRI tiles, Nominatim geocoding.
 *
 * ─── COMPLETE USER FLOW ───────────────────────────────────────────────────────
 *
 *  1. Map opens showing all of India (zoom level 5).
 *     - Blue dot tracks the user's GPS position in real time.
 *     - "Tap anywhere to detect location" hint shown at bottom.
 *
 *  2. User taps anywhere on the map:
 *     - Red 📍 pin drops at the tapped coordinate.
 *     - Bottom sheet slides up showing full address + lat/lon chips.
 *     - Long-press anywhere clears the pin and dismisses the sheet.
 *
 *  3. User taps "Scan QR Code" button (bottom-right pill):
 *     - App navigates to the QR camera screen (handled by App.js).
 *
 *  4. After QR scan completes, App.js passes the raw QR string via
 *     the `lastRawQR` prop.  MapScreen:
 *     a. Parses the QR (JSON / URL?lat=&lon= / plain URL).
 *     b. If the QR has embedded GPS coordinates:
 *        - Places a green 📌 pin at the QR location.
 *        - Draws a dashed green circle showing the allowed radius.
 *        - Fits the map view to show both the user's GPS dot and the QR pin.
 *        - Calculates the user→QR distance (Haversine).
 *     c. Bottom sheet slides up showing:
 *        - ✅ / 📍 status (inside / outside radius)
 *        - QR location name
 *        - Three chips: Distance to QR · Allowed Radius · GPS Accuracy
 *        - URL preview
 *        - "Open Website" button  → App navigates to WebViewScreen
 *
 *  5. User can also tap any red pin on the map (after the QR location is
 *     shown) → that pin's coordinates are shown → "Open Website" CTA uses
 *     the last-scanned QR URL.
 *
 * ─── PROPS ────────────────────────────────────────────────────────────────────
 *   onScanPress()            — navigate to QR camera
 *   onOpenURL(url)           — navigate to WebViewScreen
 *   userLocation             — { latitude, longitude } | null  (from parent)
 *   lastRawQR                — raw QR string from last scan  | null
 *   onQRResultDismissed()    — called when user closes the QR result sheet
 * ─────────────────────────────────────────────────────────────────────────────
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
import Geolocation  from 'react-native-geolocation-service';

// ─────────────────────────────────────────────────────────────────────────────
//  Utilities
// ─────────────────────────────────────────────────────────────────────────────

/** Haversine distance in metres */
function haversine(lat1, lon1, lat2, lon2) {
  const R   = 6_371_000;
  const rad = d => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Format metres as "250 m" or "1.5 km" */
function fmtDist(m) {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}

/** Pretty coordinate string */
function coordStr(lat, lon) {
  return `${Number(lat).toFixed(6)}, ${Number(lon).toFixed(6)}`;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Reverse geocoding — Nominatim (free, no key)
// ─────────────────────────────────────────────────────────────────────────────
async function reverseGeocode(lat, lon) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse` +
      `?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
      { headers: { 'User-Agent': 'QRScannerApp/1.0', 'Accept-Language': 'en' } },
    );
    if (!res.ok) { return coordStr(lat, lon); }
    const data = await res.json();
    const a    = data.address || {};
    const road =
      a.house_number && a.road ? `${a.house_number}, ${a.road}`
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
    return parts.length ? parts.join(', ') : data.display_name || coordStr(lat, lon);
  } catch {
    return coordStr(lat, lon);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  QR parser  (JSON / URL-params / plain URL)
// ─────────────────────────────────────────────────────────────────────────────
function parseQR(raw) {
  if (!raw || typeof raw !== 'string') { return null; }
  const t = raw.trim();

  // — JSON: { "url": "...", "location": { lat, lon, allowedRadius, name } }
  if (t.startsWith('{')) {
    try {
      const d   = JSON.parse(t);
      if (!d.url) { return null; }
      const loc = d.location;
      return {
        url: d.url,
        location: loc && typeof loc.latitude === 'number' ? {
          latitude:      loc.latitude,
          longitude:     loc.longitude,
          allowedRadius: loc.allowedRadius ?? 100,
          name:          loc.name || 'QR Location',
        } : null,
      };
    } catch { return null; }
  }

  // — URL with optional ?lat=&lon=&radius=&name= params
  if (/^https?:\/\//i.test(t)) {
    try {
      const u   = new URL(t);
      const lat = parseFloat(u.searchParams.get('lat') ?? '');
      const lon = parseFloat(u.searchParams.get('lon') ?? '');
      if (!isNaN(lat) && !isNaN(lon)) {
        return {
          url: t,
          location: {
            latitude:      lat,
            longitude:     lon,
            allowedRadius: parseFloat(u.searchParams.get('radius') ?? '100') || 100,
            name:          u.searchParams.get('name') || 'QR Location',
          },
        };
      }
      return { url: t, location: null };
    } catch { return null; }
  }

  // — Bare domain  e.g.  example.com
  if (/^[\w-]+(\.[\w-]+)+/.test(t)) {
    return { url: `https://${t}`, location: null };
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Location permission
// ─────────────────────────────────────────────────────────────────────────────
async function requestLocationPermission() {
  if (Platform.OS === 'ios') {
    const s = await Geolocation.requestAuthorization('whenInUse');
    return s === 'granted' || s === 'restricted';
  }
  const already = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  );
  if (already) { return true; }
  const r = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    {
      title:           'Location Permission',
      message:         'Allow the app to show your position on the map.',
      buttonPositive:  'Allow',
      buttonNegative:  'Deny',
    },
  );
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Leaflet HTML  (injected into WebView — zero API key needed)
// ─────────────────────────────────────────────────────────────────────────────
const MAP_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<title>Map</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body,#map{width:100%;height:100%;background:#f0ece3}
  .leaflet-control-zoom{display:none}
  .leaflet-control-attribution{font-size:9px!important;background:rgba(255,255,255,0.65)!important;padding:1px 4px!important}
  .p-red  {font-size:30px;line-height:34px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.5))}
  .p-green{font-size:28px;line-height:32px;filter:drop-shadow(0 2px 4px rgba(0,120,0,.5))}
  .p-blue {font-size:30px;line-height:34px;filter:drop-shadow(0 2px 4px rgba(0,0,160,.5))}
</style>
</head>
<body><div id="map"></div>
<script>
(function(){
  /* ── Tile layers ── */
  var street = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {maxZoom:19,attribution:'© OpenStreetMap'}
  );
  var sat = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {maxZoom:19,attribution:'Tiles © Esri'}
  );

  /* ── Map ── */
  var map = L.map('map',{
    center:[20.5937,78.9629], zoom:5,
    layers:[street], zoomControl:false, tapTolerance:15
  });

  /* ── Marker/layer stores ── */
  var tapMarker    = null;   // red pin  — user tap
  var qrMarker     = null;   // green pin — QR location
  var gpsMarker    = null;   // blue dot  — live GPS
  var radiusCircle = null;   // dashed circle around QR location

  /* ── Icons ── */
  var redIcon   = L.divIcon({className:'',html:'<div class="p-red">📍</div>',  iconSize:[34,34],iconAnchor:[17,34]});
  var greenIcon = L.divIcon({className:'',html:'<div class="p-green">📌</div>',iconSize:[32,32],iconAnchor:[16,32]});
  var blueIcon  = L.divIcon({className:'',html:'<div class="p-blue">🔵</div>', iconSize:[28,28],iconAnchor:[14,14]});

  /* ── postMessage helper ── */
  function post(type,payload){
    var msg=JSON.stringify(Object.assign({type:type},payload||{}));
    if(window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
  }

  /* ── Map tap → drop red pin ── */
  map.on('click',function(e){
    var lat=e.latlng.lat, lon=e.latlng.lng;
    if(tapMarker) map.removeLayer(tapMarker);
    tapMarker=L.marker([lat,lon],{icon:redIcon}).addTo(map);
    post('tap',{latitude:lat,longitude:lon});
  });

  /* ── Long-press / right-click → clear red pin ── */
  map.on('contextmenu',function(){
    if(tapMarker){map.removeLayer(tapMarker);tapMarker=null;}
    post('longpress',{});
  });

  /* ── Commands from React Native ── */
  window.mapCmd=function(json){
    try{
      var c=typeof json==='string'?JSON.parse(json):json;

      if(c.action==='flyTo'){
        map.setView([c.lat,c.lon],c.zoom||15,{animate:true,duration:0.8});
      }

      else if(c.action==='satellite'){
        map.removeLayer(street); map.addLayer(sat);
      }
      else if(c.action==='street'){
        map.removeLayer(sat); map.addLayer(street);
      }

      /* Live GPS blue dot */
      else if(c.action==='gps'){
        if(gpsMarker) map.removeLayer(gpsMarker);
        gpsMarker=L.marker([c.lat,c.lon],{icon:blueIcon,zIndexOffset:1000}).addTo(map);
      }

      /* Green QR pin + dashed radius circle */
      else if(c.action==='showQR'){
        if(qrMarker)     map.removeLayer(qrMarker);
        if(radiusCircle) map.removeLayer(radiusCircle);

        qrMarker=L.marker([c.lat,c.lon],{icon:greenIcon})
          .bindPopup(
            '<b style="font-size:13px">'+c.name+'</b><br/>'
            +'<span style="font-size:11px;color:#555">Allowed radius: '+c.radius+' m</span>'
          ).addTo(map);
        qrMarker.openPopup();

        radiusCircle=L.circle([c.lat,c.lon],{
          radius:c.radius, color:'#00C853', fillColor:'#00C853',
          fillOpacity:0.08, weight:2, dashArray:'6 4'
        }).addTo(map);

        /* Fit view to show both QR pin and user's GPS */
        if(c.userLat&&c.userLon){
          map.fitBounds(
            L.latLngBounds([[c.lat,c.lon],[c.userLat,c.userLon]]),
            {padding:[70,70],animate:true,maxZoom:17}
          );
        } else {
          map.setView([c.lat,c.lon],16,{animate:true,duration:0.9});
        }
      }

      /* Clear red pin */
      else if(c.action==='clearPin'){
        if(tapMarker){map.removeLayer(tapMarker);tapMarker=null;}
      }

      /* Clear QR pin + circle */
      else if(c.action==='clearQR'){
        if(qrMarker)    {map.removeLayer(qrMarker);    qrMarker=null;}
        if(radiusCircle){map.removeLayer(radiusCircle);radiusCircle=null;}
      }

    }catch(e){}
  };

  map.whenReady(function(){ post('ready',{}); });
})();
</script>
</body></html>`;

// ─────────────────────────────────────────────────────────────────────────────
//  InfoCard — bottom sheet for user-tapped coordinates
// ─────────────────────────────────────────────────────────────────────────────
const CARD_H = 235;

function InfoCard({ point, lastQRUrl, onDismiss, onOpenURL }) {
  const slideY  = useRef(new Animated.Value(CARD_H)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (point) {
      setMounted(true);
      Animated.parallel([
        Animated.spring(slideY,  { toValue: 0, friction: 7, tension: 55, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideY,  { toValue: CARD_H, duration: 240, easing: Easing.in(Easing.ease), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0,      duration: 180, useNativeDriver: true }),
      ]).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [point, slideY, opacity]);

  if (!mounted) { return null; }

  return (
    <Animated.View style={[S.card, { transform: [{ translateY: slideY }], opacity }]}>
      <View style={S.handle} />

      {/* ── Header ── */}
      <View style={S.cardHeader}>
        <View style={S.pinCircle}>
          <Text style={S.pinEmoji}>📍</Text>
        </View>
        <View style={S.cardTitleWrap}>
          <Text style={S.cardTitle}>Selected Location</Text>
          {point && (
            <Text style={S.cardCoords} numberOfLines={1}>
              {point.latitude.toFixed(6)},{'  '}{point.longitude.toFixed(6)}
            </Text>
          )}
        </View>
        <TouchableOpacity style={S.closeBtn} onPress={onDismiss}
          hitSlop={{ top:10, bottom:10, left:10, right:10 }}>
          <Text style={S.closeTxt}>✕</Text>
        </TouchableOpacity>
      </View>

      {/* ── Address ── */}
      <View style={S.cardBody}>
        {point?.geocoding ? (
          <View style={S.loadingRow}>
            <ActivityIndicator size="small" color="#007AFF" style={{ marginRight:10 }} />
            <Text style={S.loadingTxt}>Looking up address…</Text>
          </View>
        ) : (
          <Text style={S.addressTxt} numberOfLines={3}>
            {point?.address || coordStr(point?.latitude, point?.longitude)}
          </Text>
        )}
      </View>

      {/* ── Lat / Lon chips ── */}
      {point && !point.geocoding && (
        <View style={S.chips}>
          <View style={S.chip}>
            <Text style={S.chipLabel}>LATITUDE</Text>
            <Text style={S.chipValue}>{point.latitude.toFixed(6)}°</Text>
          </View>
          <View style={S.chipSep} />
          <View style={S.chip}>
            <Text style={S.chipLabel}>LONGITUDE</Text>
            <Text style={S.chipValue}>{point.longitude.toFixed(6)}°</Text>
          </View>
        </View>
      )}

      {/* ── Open Website button (shown when a QR URL is available) ── */}
      {lastQRUrl && !point?.geocoding && (
        <TouchableOpacity
          style={S.openUrlBtn}
          onPress={() => onOpenURL(lastQRUrl)}
          activeOpacity={0.85}>
          <Text style={S.openUrlIcon}>🌐</Text>
          <Text style={S.openUrlTxt}>Open QR Website at this Location</Text>
        </TouchableOpacity>
      )}
    </Animated.View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  QRResultSheet — slides up after a QR scan, shows location match + "Open"
// ─────────────────────────────────────────────────────────────────────────────
const QR_H = 330;

function QRResultSheet({ result, onOpen, onDismiss }) {
  const slideY  = useRef(new Animated.Value(QR_H)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (result) {
      setMounted(true);
      Animated.parallel([
        Animated.spring(slideY,  { toValue: 0, friction: 7, tension: 50, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideY,  { toValue: QR_H, duration: 260, easing: Easing.in(Easing.ease), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0,    duration: 200, useNativeDriver: true }),
      ]).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [result, slideY, opacity]);

  if (!mounted || !result) { return null; }

  const accent      = result.isAllowed ? '#00C853' : '#FF3B30';
  const statusIcon  = result.isAllowed ? '✅' : '📍';
  const statusMsg   = result.isAllowed
    ? 'You are inside the allowed zone'
    : result.qrLocation
      ? `You are ${fmtDist(result.distance)} from the QR location`
      : 'QR code scanned';

  return (
    <Animated.View style={[S.qrSheet, { transform: [{ translateY: slideY }], opacity }]}>
      <View style={S.handle} />

      {/* ── Header ── */}
      <View style={S.cardHeader}>
        <View style={[S.qrIconCircle, { backgroundColor: accent + '22' }]}>
          <Text style={S.qrIcon}>{statusIcon}</Text>
        </View>
        <View style={S.cardTitleWrap}>
          <Text style={S.cardTitle}>QR Code Scanned</Text>
          <Text style={[S.qrStatus, { color: accent }]} numberOfLines={2}>
            {statusMsg}
          </Text>
        </View>
        <TouchableOpacity style={S.closeBtn} onPress={onDismiss}
          hitSlop={{ top:10, bottom:10, left:10, right:10 }}>
          <Text style={S.closeTxt}>✕</Text>
        </TouchableOpacity>
      </View>

      {/* ── QR location info ── */}
      {result.qrLocation && (
        <View style={S.qrLocRow}>
          <Text style={S.qrLocPin}>📌</Text>
          <View style={{ flex:1 }}>
            <Text style={S.qrLocLabel}>QR LOCATION  (green pin on map)</Text>
            <Text style={S.qrLocName}>{result.qrLocation.name}</Text>
            <Text style={S.qrLocCoords}>
              {result.qrLocation.latitude.toFixed(6)}°,{'  '}
              {result.qrLocation.longitude.toFixed(6)}°
              {'  ·  ±'}{result.qrLocation.allowedRadius} m radius
            </Text>
          </View>
        </View>
      )}

      {/* ── Three chips: Distance · Allowed Radius · GPS Accuracy ── */}
      {result.qrLocation && (
        <View style={S.chipRow}>
          <View style={[S.distChip, { borderColor: accent }]}>
            <Text style={S.chipLabel}>DISTANCE</Text>
            <Text style={[S.chipValue, { color: accent }]}>{fmtDist(result.distance)}</Text>
          </View>
          <View style={S.distChip}>
            <Text style={S.chipLabel}>RADIUS</Text>
            <Text style={S.chipValue}>{result.qrLocation.allowedRadius} m</Text>
          </View>
          <View style={S.distChip}>
            <Text style={S.chipLabel}>GPS ±</Text>
            <Text style={S.chipValue}>{result.gpsAccuracy ?? '?'} m</Text>
          </View>
        </View>
      )}

      {/* ── URL preview ── */}
      {result.url && (
        <View style={S.urlRow}>
          <Text style={S.urlIcon}>🌐</Text>
          <Text style={S.urlTxt} numberOfLines={1}>{result.url}</Text>
        </View>
      )}

      {/* ── Instruction to tap nearby pin ── */}
      {result.qrLocation && (
        <View style={S.hintRow}>
          <Text style={S.hintTxt}>
            💡 Tap any nearby point on the map to refine the location, then tap "Open QR Website at this Location"
          </Text>
        </View>
      )}

      {/* ── Action buttons ── */}
      <View style={S.qrActions}>
        {result.url && (
          <TouchableOpacity
            style={[S.openBtn, { backgroundColor: accent }]}
            onPress={() => onOpen(result.url)}
            activeOpacity={0.85}>
            <Text style={S.openBtnIcon}>🌐</Text>
            <Text style={S.openBtnTxt}>Open Website</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={S.dismissBtn} onPress={onDismiss} activeOpacity={0.75}>
          <Text style={S.dismissTxt}>Close</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  MapScreen
// ─────────────────────────────────────────────────────────────────────────────
export default function MapScreen({
  onScanPress,
  onOpenURL,
  userLocation,
  lastRawQR,
  onQRResultDismissed,
}) {
  const wvRef        = useRef(null);
  const mapReadyRef  = useRef(false);
  const watchIdRef   = useRef(null);
  const lastQRRef    = useRef(null);  // prevents re-processing same QR value

  const [gpsLoc,     setGpsLoc]     = useState(null);
  const [tappedPoint, setTappedPoint] = useState(null);
  const [qrResult,   setQrResult]   = useState(null);
  const [isSatellite, setIsSatellite] = useState(false);
  const locBtnScale  = useRef(new Animated.Value(1)).current;

  // ── Inject a Leaflet command ─────────────────────────────────────────────
  const cmd = useCallback(obj => {
    wvRef.current?.injectJavaScript(
      `window.mapCmd(${JSON.stringify(JSON.stringify(obj))});true;`
    );
  }, []);

  // ── GPS: permission + continuous watch ───────────────────────────────────
  useEffect(() => {
    let alive = true;
    (async () => {
      const ok = await requestLocationPermission();
      if (!alive || !ok) { return; }
      watchIdRef.current = Geolocation.watchPosition(
        pos => {
          if (!alive) { return; }
          const { latitude, longitude, accuracy } = pos.coords;
          setGpsLoc({ latitude, longitude, accuracy });
          if (mapReadyRef.current) {
            cmd({ action: 'gps', lat: latitude, lon: longitude });
          }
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
  }, [cmd]);

  // Seed GPS from parent if device hasn't got a fix yet
  useEffect(() => {
    if (userLocation && !gpsLoc) {
      setGpsLoc({
        latitude:  userLocation.latitude,
        longitude: userLocation.longitude,
        accuracy:  userLocation.accuracy || 20,
      });
    }
  }, [userLocation, gpsLoc]);

  // ── Handle map-ready event: place GPS dot ───────────────────────────────
  const handleMapReady = useCallback(() => {
    mapReadyRef.current = true;
    if (gpsLoc) {
      cmd({ action: 'gps', lat: gpsLoc.latitude, lon: gpsLoc.longitude });
    }
  }, [gpsLoc, cmd]);

  // ── Process a new QR scan result ────────────────────────────────────────
  const processQRScan = useCallback(raw => {
    if (!raw) { return; }
    const parsed = parseQR(raw);
    if (!parsed) { return; }

    const userLat = gpsLoc?.latitude  ?? null;
    const userLon = gpsLoc?.longitude ?? null;
    const gpsAcc  = gpsLoc ? Math.round(gpsLoc.accuracy ?? 99) : null;

    let distance  = 0;
    let isAllowed = true;

    if (parsed.location && userLat != null && userLon != null) {
      distance  = Math.round(haversine(userLat, userLon,
                              parsed.location.latitude, parsed.location.longitude));
      isAllowed = distance <= (parsed.location.allowedRadius ?? 100);

      // Show green pin + radius circle on map
      cmd({
        action:  'showQR',
        lat:     parsed.location.latitude,
        lon:     parsed.location.longitude,
        name:    parsed.location.name,
        radius:  parsed.location.allowedRadius ?? 100,
        userLat, userLon,
      });
    }

    setQrResult({ url: parsed.url, qrLocation: parsed.location, distance, isAllowed, gpsAccuracy: gpsAcc });
    setTappedPoint(null);   // clear any tap pin when QR result arrives
  }, [gpsLoc, cmd]);

  // ── React to incoming lastRawQR prop from App.js ─────────────────────────
  useEffect(() => {
    if (!lastRawQR || lastRawQR === lastQRRef.current) { return; }
    lastQRRef.current = lastRawQR;
    processQRScan(lastRawQR);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastRawQR]);

  // ── WebView message handler ──────────────────────────────────────────────
  const handleMessage = useCallback(async event => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);

      if (msg.type === 'ready') {
        handleMapReady();
      }

      if (msg.type === 'tap') {
        const { latitude, longitude } = msg;
        setTappedPoint({ latitude, longitude, address: '', geocoding: true });
        const address = await reverseGeocode(latitude, longitude);
        setTappedPoint({ latitude, longitude, address, geocoding: false });
      }

      if (msg.type === 'longpress') {
        setTappedPoint(null);
        cmd({ action: 'clearPin' });
      }
    } catch {}
  }, [handleMapReady, cmd]);

  // ── Dismiss tap-pin card ─────────────────────────────────────────────────
  const dismissInfo = useCallback(() => {
    setTappedPoint(null);
    cmd({ action: 'clearPin' });
  }, [cmd]);

  // ── Dismiss QR result sheet ──────────────────────────────────────────────
  const dismissQR = useCallback(() => {
    setQrResult(null);
    cmd({ action: 'clearQR' });
    lastQRRef.current = null;
    if (onQRResultDismissed) { onQRResultDismissed(); }
  }, [cmd, onQRResultDismissed]);

  // ── Open URL (from QR sheet or from tap-pin "Open QR Website" button) ────
  const handleOpenURL = useCallback(url => {
    setQrResult(null);
    setTappedPoint(null);
    cmd({ action: 'clearQR' });
    cmd({ action: 'clearPin' });
    lastQRRef.current = null;
    if (onQRResultDismissed) { onQRResultDismissed(); }
    if (onOpenURL) { onOpenURL(url); }
  }, [cmd, onOpenURL, onQRResultDismissed]);

  // ── My Location button ───────────────────────────────────────────────────
  const flyToMe = useCallback(() => {
    Animated.sequence([
      Animated.timing(locBtnScale, { toValue: 0.85, duration: 100, useNativeDriver: true }),
      Animated.spring(locBtnScale, { toValue: 1,    friction: 5,   useNativeDriver: true }),
    ]).start();

    if (gpsLoc) {
      cmd({ action: 'flyTo', lat: gpsLoc.latitude, lon: gpsLoc.longitude, zoom: 15 });
      return;
    }
    Geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude } = pos.coords;
        setGpsLoc({ latitude, longitude });
        cmd({ action: 'flyTo', lat: latitude, lon: longitude, zoom: 15 });
      },
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  }, [gpsLoc, locBtnScale, cmd]);

  // ── Satellite toggle ─────────────────────────────────────────────────────
  const toggleSatellite = useCallback(() => {
    setIsSatellite(v => {
      cmd({ action: v ? 'street' : 'satellite' });
      return !v;
    });
  }, [cmd]);

  // Derived
  const anyCardUp  = !!tappedPoint || !!qrResult;
  const lastQRUrl  = qrResult?.url ?? null;  // passed to InfoCard for the "Open" button

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <View style={S.root}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* ════════ FULL-SCREEN LEAFLET MAP ════════ */}
      <WebView
        ref={wvRef}
        style={StyleSheet.absoluteFill}
        source={{ html: MAP_HTML }}
        originWhitelist={['*']}
        onMessage={handleMessage}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        renderToHardwareTextureAndroid
        androidLayerType="hardware"
      />

      {/* ════════ TOP-RIGHT CONTROLS ════════ */}
      <View style={S.ctrlStrip}>
        {/* Street ↔ Satellite */}
        <TouchableOpacity
          style={[S.ctrlBtn, isSatellite && S.ctrlBtnOn]}
          onPress={toggleSatellite}
          activeOpacity={0.75}>
          <Text style={S.ctrlIcon}>{isSatellite ? '🗺️' : '🛰️'}</Text>
          <Text style={[S.ctrlLbl, isSatellite && S.ctrlLblOn]}>
            {isSatellite ? 'Map' : 'Satellite'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* ════════ TAP HINT ════════ */}
      {!tappedPoint && !qrResult && (
        <View style={S.tapHint} pointerEvents="none">
          <Text style={S.tapHintTxt}>Tap anywhere to detect location</Text>
        </View>
      )}

      {/* ════════ MY LOCATION BUTTON (bottom-right) ════════ */}
      <Animated.View style={[
        S.locBtnWrap,
        anyCardUp ? S.locBtnUp : S.locBtnDown,
        { transform: [{ scale: locBtnScale }] },
      ]}>
        <TouchableOpacity style={S.locBtn} onPress={flyToMe} activeOpacity={0.78}>
          <Text style={S.locBtnIcon}>◎</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* ════════ SCAN QR CODE BUTTON (bottom-right) ════════ */}
      {!qrResult && (
        <View style={[S.scanWrap, anyCardUp ? S.scanUp : S.scanDown]}>
          <TouchableOpacity style={S.scanBtn} onPress={onScanPress} activeOpacity={0.82}>
            <Text style={S.scanIcon}>📷</Text>
            <Text style={S.scanLbl}>Scan QR Code</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ════════ TAP-PIN INFO CARD ════════ */}
      <InfoCard
        point={tappedPoint}
        lastQRUrl={lastQRUrl}
        onDismiss={dismissInfo}
        onOpenURL={handleOpenURL}
      />

      {/* ════════ QR RESULT SHEET ════════ */}
      <QRResultSheet
        result={qrResult}
        onOpen={handleOpenURL}
        onDismiss={dismissQR}
      />
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Styles
// ─────────────────────────────────────────────────────────────────────────────
const WHITE = '#ffffff';
const GREY  = '#8e8e93';
const BLUE  = '#007AFF';
const GREEN = '#00C853';
const NAVY  = '#1a1a2e';

const S = StyleSheet.create({

  root: { flex: 1, backgroundColor: '#f0ece3' },

  // ── Top-right control strip ──────────────────────────────────────────
  ctrlStrip: {
    position: 'absolute', top: 56, right: 12, gap: 8, zIndex: 20,
  },
  ctrlBtn: {
    width: 60, height: 60, borderRadius: 12,
    backgroundColor: WHITE, alignItems: 'center', justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  ctrlBtnOn: {
    backgroundColor: 'rgba(0,122,255,0.08)',
    borderWidth: 1.5, borderColor: BLUE,
  },
  ctrlIcon: { fontSize: 22 },
  ctrlLbl:  { fontSize: 9,  color: GREY, fontWeight: '700', marginTop: 2, letterSpacing: 0.2 },
  ctrlLblOn:{ color: BLUE },

  // ── Tap hint ─────────────────────────────────────────────────────────
  tapHint: {
    position: 'absolute', bottom: 108, alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.60)', borderRadius: 22,
    paddingHorizontal: 20, paddingVertical: 9, zIndex: 10,
  },
  tapHintTxt: { fontSize: 13, color: WHITE, fontWeight: '500', letterSpacing: 0.2 },

  // ── My Location button ───────────────────────────────────────────────
  locBtnWrap: { position: 'absolute', right: 14, zIndex: 20 },
  locBtnDown: { bottom: 100 },
  locBtnUp:   { bottom: 360 },
  locBtn: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: WHITE, alignItems: 'center', justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  locBtnIcon: { fontSize: 24, color: BLUE, fontWeight: '700', lineHeight: 28 },

  // ── Scan button ──────────────────────────────────────────────────────
  scanWrap: { position: 'absolute', right: 14, zIndex: 20 },
  scanDown: { bottom: 30 },
  scanUp:   { bottom: 290 },
  scanBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: NAVY, borderRadius: 32,
    paddingHorizontal: 20, paddingVertical: 14, gap: 8,
    elevation: 7,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    borderWidth: 1, borderColor: `${GREEN}80`,
  },
  scanIcon: { fontSize: 18 },
  scanLbl:  { fontSize: 14, fontWeight: '700', color: WHITE, letterSpacing: 0.3 },

  // ── Shared card handle & header ──────────────────────────────────────
  handle: {
    width: 42, height: 4, borderRadius: 2,
    backgroundColor: '#d1d1d6', alignSelf: 'center',
    marginTop: 10, marginBottom: 2,
  },
  cardHeader: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10,
  },
  cardTitleWrap: { flex: 1 },
  cardTitle:  { fontSize: 16, fontWeight: '700', color: '#1c1c1e' },
  cardCoords: {
    fontSize: 12, color: GREY, marginTop: 3,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: '#f2f2f7', alignItems: 'center', justifyContent: 'center',
  },
  closeTxt: { fontSize: 14, color: GREY, fontWeight: '700' },

  // ── InfoCard ─────────────────────────────────────────────────────────
  card: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    elevation: 24,
    shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 24,
    shadowOffset: { width: 0, height: -4 }, zIndex: 30,
  },
  pinCircle: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,59,48,0.1)',
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  pinEmoji: { fontSize: 22 },
  cardBody:   { paddingHorizontal: 16, paddingBottom: 12 },
  loadingRow: { flexDirection: 'row', alignItems: 'center' },
  loadingTxt: { fontSize: 14, color: GREY, fontStyle: 'italic' },
  addressTxt: { fontSize: 15, color: '#1c1c1e', lineHeight: 22 },

  chips: {
    flexDirection: 'row', marginHorizontal: 16,
    backgroundColor: '#f2f2f7', borderRadius: 14, padding: 14, marginTop: 2,
  },
  chip:    { flex: 1, alignItems: 'center' },
  chipSep: { width: 1, backgroundColor: '#d1d1d6', marginHorizontal: 8 },
  chipLabel: {
    fontSize: 10, fontWeight: '800', color: GREY,
    letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 5,
  },
  chipValue: {
    fontSize: 14, fontWeight: '700', color: '#1c1c1e',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  openUrlBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: GREEN, borderRadius: 14,
    marginHorizontal: 16, marginTop: 10, marginBottom: 4,
    paddingVertical: 13, gap: 8,
    elevation: 4,
    shadowColor: GREEN, shadowOpacity: 0.35, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  openUrlIcon: { fontSize: 18 },
  openUrlTxt:  { fontSize: 14, fontWeight: '800', color: WHITE },

  // ── QRResultSheet ────────────────────────────────────────────────────
  qrSheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    elevation: 28,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 28,
    shadowOffset: { width: 0, height: -4 }, zIndex: 32,
  },
  qrIconCircle: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  qrIcon:   { fontSize: 22 },
  qrStatus: { fontSize: 12, marginTop: 3, fontWeight: '600', lineHeight: 17 },

  qrLocRow: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingHorizontal: 16, paddingVertical: 8,
    backgroundColor: '#f9f9f9', marginHorizontal: 12,
    borderRadius: 12, marginBottom: 8, gap: 8,
  },
  qrLocPin:    { fontSize: 18, marginTop: 2 },
  qrLocLabel:  { fontSize: 9, fontWeight: '800', color: GREY, letterSpacing: 1.2, marginBottom: 2 },
  qrLocName:   { fontSize: 14, fontWeight: '700', color: '#1c1c1e', marginBottom: 2 },
  qrLocCoords: {
    fontSize: 11, color: GREY,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  chipRow: { flexDirection: 'row', paddingHorizontal: 12, gap: 8, marginBottom: 8 },
  distChip: {
    flex: 1, backgroundColor: '#f2f2f7',
    borderRadius: 10, borderWidth: 1, borderColor: '#e5e5ea',
    padding: 10, alignItems: 'center',
  },

  urlRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 6, gap: 6, marginBottom: 2,
  },
  urlIcon: { fontSize: 15 },
  urlTxt:  { flex: 1, fontSize: 12, color: BLUE, textDecorationLine: 'underline' },

  hintRow: {
    marginHorizontal: 14, marginBottom: 8,
    backgroundColor: 'rgba(0,122,255,0.07)',
    borderRadius: 10, padding: 10,
  },
  hintTxt: { fontSize: 12, color: '#3a5a8a', lineHeight: 17 },

  qrActions: { paddingHorizontal: 14, gap: 8, paddingTop: 4 },
  openBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: 14, paddingVertical: 14, gap: 8,
    elevation: 4,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  openBtnIcon: { fontSize: 18 },
  openBtnTxt:  { fontSize: 15, fontWeight: '800', color: WHITE },
  dismissBtn:  { alignItems: 'center', paddingVertical: 10 },
  dismissTxt:  { fontSize: 14, color: GREY, fontWeight: '600' },
});
