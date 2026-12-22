/**
 * MapScreen.js
 *
 * Full-screen Google-Maps-style Leaflet map.
 * No API key needed — OpenStreetMap + ESRI tiles, Nominatim geocoding.
 *
 * COMPLETE FLOW
 * ─────────────
 *  App opens → LoginScreen → MapScreen (background GPS already running).
 *
 *  1. Full-screen map of India. Blue 🔵 dot = live GPS.
 *
 *  1b. MULTI-POINT SELECTION WITH LINES
 *      • Every tap on the map selects a location → a NUMBERED pin 📍 1..20
 *        is dropped and the selection list grows.
 *      • A blue connecting line is drawn immediately between consecutive
 *        selections: 1→2, then 2→3, then 3→4 … so after the 3rd selection
 *        the user sees one continuous line through points 1, 2 and 3.
 *      • Limits: the user must select MINIMUM 8 and AT MOST 20 locations.
 *        Taps beyond 20 are refused with a toast.
 *      • The moment the 8th point is selected the loop CLOSES: the last
 *        point is linked back to the first point and the enclosed area is
 *        highlighted with a green polygon. Extra points (9..20) keep the
 *        loop closed — it simply re-closes onto the newest last point.
 *      • HUD (top-left) shows live progress "n / 8 minimum · 20 maximum",
 *        plus Undo (remove last point), Clear (remove all) and Fit (zoom
 *        the map to the whole selected area).
 *      • The selection persists through navigation (scanner / WebView) via
 *        SelectionService (AsyncStorage) and is redrawn on return.
 *
 *  2. User taps "Scan QR Code" → QRScannerScreen opens (direct camera).
 *
 *  3. QR scanned → App.js passes rawQR here via `lastRawQR` prop.
 *     MapScreen:
 *       a. Parses QR (JSON / URL?lat=&lon= / plain URL).
 *       b. Gets user GPS from BackgroundGPS (already running).
 *       c. UNIT-ACCESS FENCE — when the user selected unit(s) on the
 *          UnitSelectScreen after login (CXO = multiple units 8–9,
 *          Management = single unit), the scan is allowed ONLY inside one
 *          of those unit coordinates/radii; admin zones are ignored then.
 *          Without an access selection the admin-zone geo-fence applies.
 *       d. Checks if user is inside the hexagonal fence of the unit/zone.
 *       e. If INSIDE  → shows green ✅ sheet → user taps "Open Website".
 *          If OUTSIDE → shows red  🔴 sheet (blocked) + saves log entry.
 *       f. Either way, logs the scan to JSON (ScanLogService).
 *       g. Green 📌 pin placed at unit/zone coordinates on map.
 *
 *  4. Admin button (top-right ⚙️) opens AdminScreen overlay.
 *
 * Props
 *   onScanPress()            — navigate to QR camera
 *   onOpenURL(url)           — navigate to WebViewScreen
 *   lastRawQR                — raw QR string from last scan | null
 *   onQRResultDismissed()    — called when QR result sheet closed
 *   accessRole               — 'CXO' | 'MANAGEMENT' | null (unit access role)
 *   accessUnits              — selected unit objects [{id,name,latitude,
 *                              longitude,allowedRadius}] from UnitSelectScreen
 */

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

import {
  getLastKnownLocation,
  subscribeToGPS,
} from '../services/BackgroundGPS';
import {
  loadZones,
  generateHexVertices,
  isInsidePolygon,
} from '../services/AdminService';
import { logScan } from '../services/ScanLogService';
import {
  clearSelection as forgetStoredSelection,
  loadSelection,
  saveSelection,
} from '../services/SelectionService';
import {
  getHospitalForUser,
  resolveQRToken,
} from '../services/HospitalConfigService';
import {
  verifyLocation,
  verifyLocationAgainstPolygon,
  haversineMetres,
  formatDistance,
} from '../services/GeoVerificationService';
import { loadPolygons } from '../services/PolygonService';
import AdminScreen from './AdminScreen';

// ─────────────────────────────────────────────────────────────────────────────
//  Multi-point selection rules
//  Minimum 8 selectable locations, maximum 20, loop auto-closes at the minimum
// ─────────────────────────────────────────────────────────────────────────────
const MIN_SELECTIONS = 8;
const MAX_SELECTIONS = 20;


// ─────────────────────────────────────────────────────────────────────────────
//  Utilities
// ─────────────────────────────────────────────────────────────────────────────
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6_371_000, r = d => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 +
            Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
const fmtDist = m => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
const coordStr = (lat, lon) => `${Number(lat).toFixed(6)}, ${Number(lon).toFixed(6)}`;

/**
 * Perimeter (in metres) of the CLOSED loop through the given selected points,
 * i.e. segment 1→2 →3 …→last →back to 1. Returns 0 for fewer than 2 points.
 */
function loopPerimeterMeters(points) {
  const pts = (points || []).filter(
    p => typeof p?.latitude === 'number' && typeof p?.longitude === 'number',
  );
  if (pts.length < 2) { return 0; }
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];   // wraps last → first (closes loop)
    total += haversine(a.latitude, a.longitude, b.latitude, b.longitude);
  }
  return total;
}


// ─────────────────────────────────────────────────────────────────────────────
//  Reverse geocoding — Nominatim (free, no key)
// ─────────────────────────────────────────────────────────────────────────────
async function reverseGeocode(lat, lon) {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
      { headers: { 'User-Agent': 'QRScannerApp/1.0', 'Accept-Language': 'en' } },
    );
    if (!r.ok) { return coordStr(lat, lon); }
    const d = await r.json(), a = d.address || {};
    const road = a.house_number && a.road ? `${a.house_number}, ${a.road}`
                 : a.road || a.pedestrian || a.path || '';
    const parts = [road, a.neighbourhood || a.suburb, a.city_district,
      a.city || a.town || a.village || a.county, a.state_district,
      a.state, a.postcode, a.country].filter(Boolean);
    return parts.length ? parts.join(', ') : d.display_name || coordStr(lat, lon);
  } catch { return coordStr(lat, lon); }
}

// ─────────────────────────────────────────────────────────────────────────────
//  QR parser
// ─────────────────────────────────────────────────────────────────────────────
function parseQR(raw) {
  if (!raw) { return null; }
  const t = raw.trim();
  if (t.startsWith('{')) {
    try {
      const d = JSON.parse(t);
      return d.url ? { url: d.url, location: d.location || null } : null;
    } catch { return null; }
  }
  if (/^https?:\/\//i.test(t)) {
    try {
      const u = new URL(t);
      const lat = parseFloat(u.searchParams.get('lat') ?? '');
      const lon = parseFloat(u.searchParams.get('lon') ?? '');
      return {
        url: t,
        location: !isNaN(lat) && !isNaN(lon) ? {
          latitude: lat, longitude: lon,
          allowedRadius: parseFloat(u.searchParams.get('radius') ?? '100') || 100,
          name: u.searchParams.get('name') || 'QR Location',
        } : null,
      };
    } catch { return null; }
  }
  if (/^[\w-]+(\.[\w-]+)+/.test(t)) { return { url: `https://${t}`, location: null }; }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Leaflet HTML
// ─────────────────────────────────────────────────────────────────────────────

const MAP_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>

<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>

<style>
  * {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  html, body, #map {
    width: 100%;
    height: 100%;
    background: #f0ece3;
  }

  .leaflet-control-zoom {
    display: none;
  }

  .leaflet-control-attribution {
    font-size: 9px !important;
    background: rgba(255,255,255,.65) !important;
    padding: 1px 4px !important;
  }

  /* Map tap marker — red teardrop pin */
  .pr {
    width: 32px;
    height: 42px;
    position: relative;
    display: flex;
    align-items: flex-start;
    justify-content: center;
  }
  .pr::before {
    content: '';
    position: absolute;
    top: 0; left: 50%;
    transform: translateX(-50%);
    width: 26px; height: 26px;
    border-radius: 50% 50% 50% 0;
    background: #E53935;
    transform: rotate(-45deg) translateX(-3px);
    box-shadow: 0 2px 6px rgba(0,0,0,.55);
  }
  .pr::after {
    content: '';
    position: absolute;
    top: 8px; left: 50%;
    transform: translateX(-50%);
    width: 10px; height: 10px;
    border-radius: 50%;
    background: #fff;
    z-index: 2;
  }

  /* Zone marker — green teardrop pin with 📌-style look */
  .pg {
    width: 30px;
    height: 40px;
    position: relative;
  }
  .pg::before {
    content: '';
    position: absolute;
    top: 0; left: 50%;
    width: 24px; height: 24px;
    border-radius: 50% 50% 50% 0;
    background: #00C853;
    transform: rotate(-45deg) translateX(-3px);
    box-shadow: 0 2px 6px rgba(0,120,0,.55);
  }
  .pg::after {
    content: '';
    position: absolute;
    top: 7px; left: 50%;
    transform: translateX(-50%);
    width: 8px; height: 8px;
    border-radius: 50%;
    background: #fff;
    z-index: 2;
  }

  /* Custom GPS location marker */
  .gps-pin {
    width: 40px;
    height: 40px;
    display: block;
    filter: drop-shadow(0 2px 4px rgba(0,0,0,.35));
  }

  /* Numbered selection pin — blue teardrop with number badge */
  .selwrap {
    position: relative;
    width: 34px;
    height: 44px;
  }
  .selpin {
    width: 26px; height: 26px;
    border-radius: 50% 50% 50% 0;
    background: #E53935;
    transform: rotate(-45deg);
    position: absolute;
    top: 0; left: 4px;
    box-shadow: 0 2px 6px rgba(0,0,0,.5);
  }
  .selpin::after {
    content: '';
    position: absolute;
    top: 50%; left: 50%;
    width: 10px; height: 10px;
    border-radius: 50%;
    background: #fff;
    transform: translate(-50%,-50%);
  }
  .selnum {
    position: absolute;
    top: -7px;
    left: 18px;
    min-width: 18px;
    text-align: center;
    background: #007AFF;
    color: #fff;
    font-size: 10px;
    font-weight: 800;
    font-family: -apple-system, Roboto, Arial, sans-serif;
    border-radius: 9px;
    padding: 1px 4px;
    border: 1.5px solid #fff;
    box-shadow: 0 1px 3px rgba(0,0,0,.4);
    z-index: 3;
  }
</style>
</head>

<body>
<div id="map"></div>

<script>
(function() {

  // Street map
  var street = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }
  );

  // Satellite map
  var sat = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 19,
      attribution: 'Tiles © Esri'
    }
  );

  // Initialize map
  var map = L.map('map', {
    center: [20.5937, 78.9629],
    zoom: 5,
    layers: [street],
    zoomControl: false,
    tapTolerance: 15
  });

  var qrM = null;
  var gpsM = null;
  var hexP = null;
  var circle = null;

  // ── Multi-point selection state (numbered pins + connecting lines) ──
  var selPts  = [];     // [{ lat, lon, marker }]
  var selLine = null;   // polyline through consecutive selections 1→2→3…
  var selLoop = null;   // closed-loop polygon (last point → first point)

  // Numbered selection pin — teardrop with an index badge (1..20)
  function selIcon(n) {
    return L.divIcon({
      className: '',
      html: '<div class="selwrap">' +
              '<div class="selpin"></div>' +
              '<div class="selnum">' + n + '</div>' +
            '</div>',
      iconSize: [34, 44],
      iconAnchor: [17, 40]
    });
  }

  /**
   * Redraws the connecting line through every consecutive selection and,
   * once the minimum count is reached, the closed loop polygon that
   * highlights the covered area.
   */
  function rebuildSel() {

    if (selLine) { map.removeLayer(selLine); selLine = null; }
    if (selLoop) { map.removeLayer(selLoop); selLoop = null; }

    var pts = selPts.map(function(p) { return [p.lat, p.lon]; });

    // Connecting line: 1→2, 2→3, 3→4 …
    if (pts.length >= 2) {
      selLine = L.polyline(pts, {
        color: '#007AFF',
        weight: 4,
        opacity: 0.9
      }).addTo(map);
    }

    // Closed loop + filled area once the minimum number of points exists
    if (pts.length >= ${MIN_SELECTIONS}) {
      var closed = pts.concat([pts[0]]);
      selLoop = L.polygon(closed, {
        color: '#00C853',
        weight: 3,
        fillColor: '#00C853',
        fillOpacity: 0.12,
        dashArray: '10 6'
      }).addTo(map);
    }

  }

  // Green zone marker — teardrop drawn by .pg CSS
  var gi = L.divIcon({
    className: '',
    html: '<div class="pg"></div>',
    iconSize: [30, 40],
    iconAnchor: [15, 40]
  });

  // Custom RED GPS LOCATION ICON
  var bi = L.divIcon({
    className: '',
    html:
      '<svg class="gps-pin" ' +
      'xmlns="http://www.w3.org/2000/svg" ' +
      'viewBox="0 0 24 24">' +

        '<path ' +
          'd="M12 2C7.03 2 3 6.03 3 11 ' +
          'c0 5.5 9 12 9 12s9-6.5 9-12 ' +
          'c0-4.97-4.03-9-9-9z" ' +
          'fill="#ED1C24"/>' +

        '<circle ' +
          'cx="12" cy="10" r="3.2" ' +
          'fill="#FFFFFF"/>' +

      '</svg>',

    iconSize: [40, 40],
    iconAnchor: [20, 40]
  });

  // Send messages to native WebView
  function post(type, payload) {
    var message = JSON.stringify(
      Object.assign({ type: type }, payload || {})
    );

    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(message);
    }
  }

  // Map click event — the native side applies the 8..20 selection rule and
  // replies with 'addSel', which drops the numbered pin + draws the line.
  map.on('click', function(e) {
    post('tap', {
      latitude: e.latlng.lat,
      longitude: e.latlng.lng
    });
  });

  // Long press — only hides the info card; the selection itself is kept
  map.on('contextmenu', function() {
    post('longpress', {});
  });

  // Commands from Ionic / Angular
  window.mc = function(json) {

    try {

      var c = typeof json === 'string'
        ? JSON.parse(json)
        : json;

      if (!c || !c.action) {
        return;
      }

      // Fly to location
      if (c.action === 'flyTo') {

        map.setView(
          [c.lat, c.lon],
          c.zoom || 15,
          {
            animate: true,
            duration: 0.8
          }
        );

      }

      // Satellite map
      else if (c.action === 'sat') {

        map.removeLayer(street);
        map.addLayer(sat);

      }

      // Street map
      else if (c.action === 'street') {

        map.removeLayer(sat);
        map.addLayer(street);

      }

      // GPS LOCATION - CUSTOM RED PIN
      else if (c.action === 'gps') {

        if (
          typeof c.lat !== 'number' ||
          typeof c.lon !== 'number'
        ) {
          return;
        }

        // Remove previous GPS marker
        if (gpsM) {
          map.removeLayer(gpsM);
        }

        // Add new GPS marker
        gpsM = L.marker(
          [c.lat, c.lon],
          {
            icon: bi,
            zIndexOffset: 1000
          }
        ).addTo(map);

      }

      // Show zone
      else if (c.action === 'showZone') {

        // Remove previous zone
        if (qrM) {
          map.removeLayer(qrM);
          qrM = null;
        }

        if (hexP) {
          map.removeLayer(hexP);
          hexP = null;
        }

        if (circle) {
          map.removeLayer(circle);
          circle = null;
        }

        // Add zone marker
        qrM = L.marker(
          [c.lat, c.lon],
          {
            icon: gi
          }
        ).bindPopup(
          '<b>' + String(c.name || 'Zone') +
          '</b><br/>Radius: ' +
          Number(c.radius || 0) + ' m'
        ).addTo(map);

        qrM.openPopup();

        // Draw hexagonal polygon
        if (c.hex && c.hex.length) {

          hexP = L.polygon(
            c.hex.map(function(v) {
              return [v.lat, v.lon];
            }),
            {
              color: '#00C853',
              fillColor: '#00C853',
              fillOpacity: 0.1,
              weight: 2,
              dashArray: '8 4'
            }
          ).addTo(map);

        }

        // Draw radius circle
        circle = L.circle(
          [c.lat, c.lon],
          {
            radius: Number(c.radius || 0),
            color: '#00C853',
            fillColor: '#00C853',
            fillOpacity: 0.06,
            weight: 1,
            dashArray: '4 4'
          }
        ).addTo(map);

        // Fit map bounds
        if (c.uLat != null && c.uLon != null) {

          map.fitBounds(
            L.latLngBounds(
              [
                [c.lat, c.lon],
                [c.uLat, c.uLon]
              ]
            ),
            {
              padding: [70, 70],
              animate: true,
              maxZoom: 17
            }
          );

        } else {

          map.setView(
            [c.lat, c.lon],
            16,
            {
              animate: true,
              duration: 0.9
            }
          );

        }

      }

      // ── MULTI-POINT SELECTION COMMANDS ─────────────────────────────

      // Add a selected location → numbered pin + line through all selections
      else if (c.action === 'addSel') {

        if (typeof c.lat !== 'number' || typeof c.lon !== 'number') {
          return;
        }

        var marker = L.marker([c.lat, c.lon], {
          icon: selIcon(selPts.length + 1),
          zIndexOffset: 600
        }).addTo(map);

        selPts.push({ lat: c.lat, lon: c.lon, marker: marker });

        rebuildSel();

      }

      // Remove the most recently selected location
      else if (c.action === 'undoSel') {

        var last = selPts.pop();
        if (last) { map.removeLayer(last.marker); }

        rebuildSel();

      }

      // Remove every selected location, line and loop
      else if (c.action === 'clearSel') {

        selPts.forEach(function(p) { map.removeLayer(p.marker); });
        selPts = [];

        rebuildSel();

      }

      // Redraw a previously persisted selection (points → pins + lines)
      else if (c.action === 'restoreSel') {

        selPts.forEach(function(p) { map.removeLayer(p.marker); });
        selPts = [];

        (c.points || []).forEach(function(pt, i) {
          var m = L.marker([pt.latitude, pt.longitude], {
            icon: selIcon(i + 1),
            zIndexOffset: 600
          }).addTo(map);
          selPts.push({
            lat: pt.latitude,
            lon: pt.longitude,
            marker: m
          });
        });

        rebuildSel();

      }

      // Zoom the map so the whole selected area is visible
      else if (c.action === 'fitSel') {

        if (selPts.length) {
          map.fitBounds(
            L.latLngBounds(
              selPts.map(function(p) { return [p.lat, p.lon]; })
            ),
            { padding: [60, 60], animate: true, maxZoom: 17 }
          );
        }

      }

      // Draw the post-login UNIT-ACCESS geo-fences (blue dashed circles)
      else if (c.action === 'drawUnits') {

        (c.units || []).forEach(function(u) {

          L.marker([u.lat, u.lon], { icon: gi })
            .bindPopup(
              '<b>' + String(u.name || 'Unit') +
              '</b><br/>Unit access radius: ' +
              Number(u.radius || 150) + ' m'
            ).addTo(map);

          L.circle([u.lat, u.lon], {
            radius: Number(u.radius || 150),
            color: '#4FA3E3',
            fillColor: '#4FA3E3',
            fillOpacity: 0.08,
            weight: 1.5,
            dashArray: '5 5'
          }).addTo(map);

        });

      }

      // Legacy no-op (old single tap pin — selection pins persist now)
      else if (c.action === 'clearPin') {
        /* intentionally empty */
      }

      // Clear zone
      else if (c.action === 'clearZone') {

        if (qrM) {
          map.removeLayer(qrM);
          qrM = null;
        }

        if (hexP) {
          map.removeLayer(hexP);
          hexP = null;
        }

        if (circle) {
          map.removeLayer(circle);
          circle = null;
        }

      }

    } catch (e) {

      console.error('Map command error:', e);

    }

  };

  // Map ready
  map.whenReady(function() {
    post('ready', {});
  });

})();
</script>

</body>
</html>`;


// ─────────────────────────────────────────────────────────────────────────────
//  Design tokens  (must be defined before any component that uses them)
// ─────────────────────────────────────────────────────────────────────────────
const C = {
  PRIMARY:  '#0A84FF',
  ACCENT:   '#30D158',
  DANGER:   '#FF453A',
  BG:       '#0C0F1E',
  SURFACE:  '#131729',
  SURFACE2: '#1C2033',
  BORDER:   '#2A2F4A',
  TEXT1:    '#FFFFFF',
  TEXT2:    '#A0AABF',
};

// ─────────────────────────────────────────────────────────────────────────────
//  InfoCard — tapped coordinate bottom sheet
//  Also exposes quick actions for the multi-point selection (undo / clear).
// ─────────────────────────────────────────────────────────────────────────────
const CH = 300;
function InfoCard({ point, onDismiss, onUndo, onClear, selIndex }) {
  const y = useRef(new Animated.Value(CH)).current;
  const o = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (point) {
      setMounted(true);
      Animated.parallel([
        Animated.spring(y, { toValue:0, friction:7, tension:55, useNativeDriver:true }),
        Animated.timing(o, { toValue:1, duration:200, useNativeDriver:true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(y, { toValue:CH, duration:240, easing:Easing.in(Easing.ease), useNativeDriver:true }),
        Animated.timing(o, { toValue:0, duration:180, useNativeDriver:true }),
      ]).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [point, y, o]);
  if (!mounted) { return null; }
  return (
    <Animated.View style={[S.card, { transform:[{ translateY:y }], opacity:o }]}>
      <View style={S.handle} />
      <View style={S.cardRow}>
        <View style={S.pinCircle}>
          <Text style={S.pinEmoji}>📍</Text>
        </View>
        <View style={S.flex1}>
          <Text style={S.cardTitle}>
            Selected Location{selIndex ? `  ·  #${selIndex}` : ''}
          </Text>
          {point && (
            <Text style={S.cardCoords} numberOfLines={1}>
              {coordStr(point.latitude, point.longitude)}
            </Text>
          )}
        </View>
        <TouchableOpacity
          style={S.closeBtn}
          onPress={onDismiss}
          hitSlop={{ top:10, bottom:10, left:10, right:10 }}>
          <Text style={S.closeTxt}>✕</Text>
        </TouchableOpacity>
      </View>

      <View style={S.cardBody}>
        {point?.geocoding ? (
          <View style={S.loadRow}>
            <ActivityIndicator size="small" color={C.PRIMARY} style={S.loadSpin} />
            <Text style={S.loadTxt}>Looking up address…</Text>
          </View>
        ) : (
          <Text style={S.addrTxt} numberOfLines={3}>
            {point?.address || coordStr(point?.latitude, point?.longitude)}
          </Text>
        )}
      </View>

      {point && !point.geocoding && (
        <View style={S.chips}>
          <View style={S.chip}>
            <Text style={S.chipLbl}>LATITUDE</Text>
            <Text style={S.chipVal}>{point.latitude.toFixed(6)}°</Text>
          </View>
          <View style={S.chipSep} />
          <View style={S.chip}>
            <Text style={S.chipLbl}>LONGITUDE</Text>
            <Text style={S.chipVal}>{point.longitude.toFixed(6)}°</Text>
          </View>
        </View>
      )}

      {/* Selection quick actions — undo last point / clear whole selection */}
      {point && (
        <View style={S.cardActions}>
          <TouchableOpacity style={S.miniBtn} onPress={onUndo} activeOpacity={0.8}>
            <Text style={S.miniTxt}>↩  Undo Last Point</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[S.miniBtn, S.miniBtnDanger]}
            onPress={onClear}
            activeOpacity={0.8}>
            <Text style={[S.miniTxt, S.miniTxtDanger]}>🗑  Clear Selection</Text>
          </TouchableOpacity>
        </View>
      )}
    </Animated.View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  QRResultSheet — scan verdict bottom sheet
// ─────────────────────────────────────────────────────────────────────────────
const QH = 360;
function QRResultSheet({ result, onOpen, onDismiss }) {
  const y = useRef(new Animated.Value(QH)).current;
  const o = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (result) {
      setMounted(true);
      Animated.parallel([
        Animated.spring(y, { toValue:0, friction:7, tension:50, useNativeDriver:true }),
        Animated.timing(o, { toValue:1, duration:220, useNativeDriver:true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(y, { toValue:QH, duration:260, easing:Easing.in(Easing.ease), useNativeDriver:true }),
        Animated.timing(o, { toValue:0, duration:200, useNativeDriver:true }),
      ]).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [result, y, o]);
  if (!mounted || !result) { return null; }

  const inside = result.isInside;
  const accent = inside ? C.ACCENT : C.DANGER;
  const icon   = inside ? '✅' : '🔴';
  const title  = inside ? 'Inside Zone — Access Granted' : 'Outside Zone — Access Denied';

  return (
    <Animated.View style={[S.qrSheet, { transform:[{ translateY:y }], opacity:o }]}>
      <View style={S.handle} />

      {/* Header */}
      <View style={S.cardRow}>
        <View style={[S.qrIconCircle, { backgroundColor: accent + '30' }]}>
          <Text style={S.qrIcon}>{icon}</Text>
        </View>
        <View style={S.flex1}>
          <Text style={[S.cardTitle, { color: accent }]}>{title}</Text>
          {result.zoneName && (
            <Text style={[S.qrZoneName, { color: accent }]} numberOfLines={1}>
              ⬡  {result.zoneName}
            </Text>
          )}
        </View>
        <TouchableOpacity
          style={S.closeBtn}
          onPress={onDismiss}
          hitSlop={{ top:10, bottom:10, left:10, right:10 }}>
          <Text style={S.closeTxt}>✕</Text>
        </TouchableOpacity>
      </View>

      {/* Three chips */}
      <View style={S.chipRow3}>
        <View style={[S.chip3, { borderColor: accent }]}>
          <Text style={S.chipLbl}>DISTANCE</Text>
          <Text style={[S.chipVal, { color: accent }]}>{fmtDist(result.distance)}</Text>
        </View>
        <View style={S.chip3}>
          <Text style={S.chipLbl}>RADIUS</Text>
          <Text style={S.chipVal}>{result.radius ?? '—'} m</Text>
        </View>
        <View style={S.chip3}>
          <Text style={S.chipLbl}>GPS ±</Text>
          <Text style={S.chipVal}>{result.gpsAccuracy ?? '?'} m</Text>
        </View>
      </View>

      {/* User address */}
      {result.userAddress && (
        <View style={S.addrRow}>
          <Text style={S.addrRowLbl}>📍 Your location</Text>
          <Text style={S.addrRowVal} numberOfLines={2}>{result.userAddress}</Text>
        </View>
      )}

      {/* URL */}
      {result.url && (
        <View style={S.urlRow}>
          <Text style={S.urlIcon}>🌐</Text>
          <Text style={S.urlTxt} numberOfLines={1}>{result.url}</Text>
        </View>
      )}

      {/* Outside message */}
      {!inside && (
        <View style={S.blockedBox}>
          <Text style={S.blockedTxt}>
            {result.outsideMessage ||
              `🚫  You are ${fmtDist(result.distance)} away from the required zone.${'\n'}Move closer to scan this QR code.`}
          </Text>
        </View>
      )}

      {/* Actions */}
      <View style={S.qrActions}>
        {inside && result.url && (
          <TouchableOpacity
            style={[S.openBtn, { backgroundColor: accent }]}
            onPress={() => onOpen(result.url)}
            activeOpacity={0.85}>
            <Text style={S.openBtnTxt}>🌐  Open Website</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={S.dismissBtn} onPress={onDismiss}>
          <Text style={S.dismissTxt}>{inside ? 'Close' : 'Dismiss'}</Text>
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
  lastRawQR,
  onQRResultDismissed,
  accessRole,
  accessUnits,
  userSession,
  onBack,
}) {
  const wvRef       = useRef(null);
  const mapReady    = useRef(false);
  const lastQRRef   = useRef(null);
  const locBtnScale = useRef(new Animated.Value(1)).current;

  const [gpsLoc,      setGpsLoc]      = useState(getLastKnownLocation());
  const [tappedPoint, setTappedPoint] = useState(null);
  const [qrResult,    setQrResult]    = useState(null);
  const [isSat,       setIsSat]       = useState(false);
  const [showAdmin,   setShowAdmin]   = useState(false);

  // ── Multi-point selection state ──────────────────────────────────────────
  const [selPoints,  setSelPoints]  = useState([]);   // [{latitude, longitude}]
  const [selRestored, setSelRestored] = useState(false);
  const [selToast,   setSelToast]   = useState(null);
  const selClosed = selPoints.length >= MIN_SELECTIONS;

  // Pulsing animation for the scan button
  const scanPulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanPulse, { toValue:1.03, duration:900, easing:Easing.inOut(Easing.ease), useNativeDriver:true }),
        Animated.timing(scanPulse, { toValue:1,    duration:900, easing:Easing.inOut(Easing.ease), useNativeDriver:true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [scanPulse]);

  // ── Auto-hide the selection toast ─────────────────────────────────────────
  useEffect(() => {
    if (!selToast) { return; }
    const t = setTimeout(() => setSelToast(null), 2800);
    return () => clearTimeout(t);
  }, [selToast]);

  // ── Send command to Leaflet ───────────────────────────────────────────────
  const cmd = useCallback(obj => {
    wvRef.current?.injectJavaScript(
      `window.mc(${JSON.stringify(JSON.stringify(obj))});true;`
    );
  }, []);

  // ── Subscribe to background GPS updates ──────────────────────────────────
  useEffect(() => {
    const unsub = subscribeToGPS(loc => {
      setGpsLoc(loc);
      if (mapReady.current) { cmd({ action:'gps', lat:loc.latitude, lon:loc.longitude }); }
    });
    return unsub;
  }, [cmd]);

  // ── Map ready → place GPS dot + restore selection + draw access units ────
  const onMapReady = useCallback(() => {
    mapReady.current = true;
    const loc = gpsLoc || getLastKnownLocation();
    if (loc) { cmd({ action:'gps', lat:loc.latitude, lon:loc.longitude }); }
    if (!selRestored) {
      setSelRestored(true);
      loadSelection().then(pts => {
        if (!pts.length) { return; }
        setSelPoints(pts);
        cmd({ action:'restoreSel', points: pts });
      });
    }
    // Unit-access geo-fences chosen after login (CXO multi-unit / Management)
    if (Array.isArray(accessUnits) && accessUnits.length) {
      cmd({
        action:'drawUnits',
        units: accessUnits.map(u => ({
          lat:     u.latitude,
          lon:     u.longitude,
          name:    u.name,
          radius:  u.allowedRadius ?? 150,
        })),
      });
    }
  }, [gpsLoc, cmd, selRestored, accessUnits]);

  // ── Process a QR scan ─────────────────────────────────────────────────────
  const processQR = useCallback(async raw => {
    const parsed = parseQR(raw);
    const loc    = gpsLoc || getLastKnownLocation();
    const userLat  = loc?.latitude  ?? null;
    const userLon  = loc?.longitude ?? null;
    const gpsAcc   = loc ? Math.round(loc.accuracy ?? 99) : null;

    // Reverse-geocode user position
    let userAddress = null;
    if (userLat != null) { userAddress = await reverseGeocode(userLat, userLon); }

    // ── STEP 1: Check qr_location_verification_enabled flag ──────────────
    // This is INDEPENDENT from the mobile_app check that runs at login.
    const username = userSession?.username || '';
    let qrFlagEnabled = true;  // default: enforce location check
    let hospitalCfg   = null;
    let hospitalPolygon = null;

    try {
      hospitalCfg = await getHospitalForUser(username);
      if (hospitalCfg) {
        qrFlagEnabled = hospitalCfg.qr_location_verification_enabled !== false;
      }
      // Try to load the hospital's saved polygon for precise point-in-polygon check
      if (hospitalCfg) {
        const polys = await loadPolygons();
        const poly  = polys.find(p => String(p.hospitalId) === String(hospitalCfg.hospitalId));
        if (poly?.geometry?.coordinates?.length >= 3) {
          hospitalPolygon = poly.geometry.coordinates;
        }
      }
    } catch {}

    // ── STEP 2: If qr_location_verification_enabled is false, bypass geo-fence ──
    if (!qrFlagEnabled) {
      // Skip location check entirely for QR scan
      let resultUrl = parsed?.url ?? null;
      setQrResult({
        url:         resultUrl,
        zoneName:    hospitalCfg?.hospitalName ?? null,
        radius:      hospitalCfg?.radius ?? null,
        distance:    0,
        isInside:    true,
        gpsAccuracy: gpsAcc,
        userAddress,
        qrFlagDisabled: true,
      });
      setTappedPoint(null);
      await logScan({
        qrValue: raw, qrUrl: resultUrl,
        userLocation: userLat != null ? { latitude: userLat, longitude: userLon, accuracy: gpsAcc, address: userAddress } : null,
        matchedZone: null, distanceToZone: 0, isInsideZone: true, result: 'OPENED',
      });
      return;
    }

    // ── STEP 3: GPS-based verification for QR code (independent check) ────
    // Priority: hospital polygon > hospital radius config > unit access > admin zones

    // 3a. Try hospital polygon (most precise — point-in-polygon)
    if (hospitalPolygon && userLat != null) {
      const { isPointInPolygon } = await import('../services/GeoVerificationService');
      const insidePoly = isPointInPolygon(userLat, userLon, hospitalPolygon);
      let cLat = 0, cLon = 0;
      hospitalPolygon.forEach(([la, lo]) => { cLat += la; cLon += lo; });
      cLat /= hospitalPolygon.length;
      cLon /= hospitalPolygon.length;
      const distance = Math.round(haversineMetres(userLat, userLon, cLat, cLon));

      await logScan({
        qrValue: raw, qrUrl: parsed?.url ?? null,
        userLocation: { latitude: userLat, longitude: userLon, accuracy: gpsAcc, address: userAddress },
        matchedZone: { id: `hosp_${hospitalCfg?.hospitalId}`, name: hospitalCfg?.hospitalName ?? 'Hospital', latitude: cLat, longitude: cLon, radius: hospitalCfg?.radius ?? 0 },
        distanceToZone: distance, isInsideZone: insidePoly,
        result: insidePoly ? 'OPENED' : 'OUTSIDE',
      });

      if (insidePoly && parsed?.url) {
        cmd({ action: 'showZone', lat: cLat, lon: cLon, name: hospitalCfg?.hospitalName ?? 'Hospital', radius: hospitalCfg?.radius ?? 300, uLat: userLat, uLon: userLon });
      }

      setQrResult({
        url:         parsed?.url ?? null,
        zoneName:    hospitalCfg?.hospitalName ?? 'Configured Hospital',
        radius:      hospitalCfg?.radius ?? 0,
        distance,
        isInside:    insidePoly,
        gpsAccuracy: gpsAcc,
        userAddress,
        outsideMessage: !insidePoly
          ? `You are not within the permitted location of this hospital. Please visit the hospital premises to scan this QR code.`
          : null,
      });
      setTappedPoint(null);
      return;
    }

    // 3b. Hospital radius config check
    if (hospitalCfg && userLat != null) {
      const distance = Math.round(haversineMetres(userLat, userLon, hospitalCfg.latitude, hospitalCfg.longitude));
      const insideRadius = distance <= (hospitalCfg.radius ?? 300);

      await logScan({
        qrValue: raw, qrUrl: parsed?.url ?? null,
        userLocation: { latitude: userLat, longitude: userLon, accuracy: gpsAcc, address: userAddress },
        matchedZone: { id: `hosp_${hospitalCfg.hospitalId}`, name: hospitalCfg.hospitalName, latitude: hospitalCfg.latitude, longitude: hospitalCfg.longitude, radius: hospitalCfg.radius },
        distanceToZone: distance, isInsideZone: insideRadius,
        result: insideRadius ? 'OPENED' : 'OUTSIDE',
      });

      if (insideRadius && parsed?.url) {
        const hex = generateHexVertices(hospitalCfg.latitude, hospitalCfg.longitude, hospitalCfg.radius);
        cmd({ action: 'showZone', lat: hospitalCfg.latitude, lon: hospitalCfg.longitude, name: hospitalCfg.hospitalName, radius: hospitalCfg.radius, hex, uLat: userLat, uLon: userLon });
      }

      setQrResult({
        url:         parsed?.url ?? null,
        zoneName:    hospitalCfg.hospitalName,
        radius:      hospitalCfg.radius,
        distance,
        isInside:    insideRadius,
        gpsAccuracy: gpsAcc,
        userAddress,
        outsideMessage: !insideRadius
          ? `You are not within the permitted location of this hospital. Please visit the hospital premises to scan this QR code.`
          : null,
      });
      setTappedPoint(null);
      return;
    }

    // ── STEP 4: Fallback — original logic (admin zones + unit access) ────
    const zones  = await loadZones();
    const active = zones.filter(z => z.active);
    let matchedZone = null;

    const accUnits = Array.isArray(accessUnits) ? accessUnits : [];
    if (accUnits.length) {
      let nearest = null, best = Infinity;
      if (userLat != null) {
        for (const u of accUnits) {
          const d = haversine(userLat, userLon, u.latitude, u.longitude);
          if (d < best) { best = d; nearest = u; }
        }
      }
      matchedZone = nearest ? {
        id:        nearest.id,
        name:      `${nearest.name} — ${accessRole || 'Unit Access'}`,
        latitude:  nearest.latitude,
        longitude: nearest.longitude,
        radius:    nearest.allowedRadius ?? 150,
      } : null;
    } else if (parsed?.url) {
      try {
        const hostname = new URL(parsed.url).hostname;
        matchedZone = active.find(z => {
          try { return new URL(z.qrUrl).hostname === hostname; } catch { return false; }
        }) || null;
      } catch {}
    }
    if (!matchedZone && userLat != null) {
      for (const z of active) {
        const d = haversine(userLat, userLon, z.latitude, z.longitude);
        if (d <= z.radius) { matchedZone = z; break; }
      }
    }

    const qrLoc = parsed?.location ?? null;
    const fenceZone = matchedZone ?? (qrLoc ? {
      latitude:  qrLoc.latitude,
      longitude: qrLoc.longitude,
      radius:    qrLoc.allowedRadius ?? 100,
      name:      qrLoc.name ?? 'QR Location',
      id:        'qr_embedded',
    } : null);

    let distance  = 0;
    let isInside  = true;

    if (fenceZone && userLat != null) {
      distance = Math.round(haversine(userLat, userLon, fenceZone.latitude, fenceZone.longitude));
      const hex = generateHexVertices(fenceZone.latitude, fenceZone.longitude, fenceZone.radius);
      isInside  = isInsidePolygon(userLat, userLon, hex);
      cmd({
        action: 'showZone',
        lat:    fenceZone.latitude,
        lon:    fenceZone.longitude,
        name:   fenceZone.name,
        radius: fenceZone.radius,
        hex,
        uLat:   userLat,
        uLon:   userLon,
      });
    }

    let resultType = 'NO_ZONE';
    if (!fenceZone)     { resultType = 'NO_ZONE'; }
    else if (!parsed)   { resultType = 'PLAIN_TEXT'; }
    else if (isInside)  { resultType = 'OPENED'; }
    else                { resultType = 'OUTSIDE'; }

    await logScan({
      qrValue:  raw,
      qrUrl:    parsed?.url ?? null,
      userLocation: userLat != null ? { latitude: userLat, longitude: userLon, accuracy: gpsAcc, address: userAddress } : null,
      matchedZone: fenceZone ? { id: fenceZone.id, name: fenceZone.name, latitude: fenceZone.latitude, longitude: fenceZone.longitude, radius: fenceZone.radius } : null,
      distanceToZone: fenceZone ? distance : null,
      isInsideZone:   isInside,
      result:         resultType,
    });

    setQrResult({
      url:         parsed?.url   ?? null,
      zoneName:    fenceZone?.name ?? null,
      radius:      fenceZone?.radius ?? null,
      distance,
      isInside,
      gpsAccuracy: gpsAcc,
      userAddress,
      outsideMessage: !isInside && fenceZone
        ? `You are not within the permitted location of this hospital. Please visit the hospital premises to scan this QR code.`
        : null,
    });
    setTappedPoint(null);
  }, [gpsLoc, cmd, accessUnits, accessRole, userSession]);

  // ── React to incoming lastRawQR prop ──────────────────────────────────────
  useEffect(() => {
    if (!lastRawQR || lastRawQR === lastQRRef.current) { return; }
    lastQRRef.current = lastRawQR;
    processQR(lastRawQR);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastRawQR]);

  // ── WebView message handler ───────────────────────────────────────────────
  const handleMsg = useCallback(async e => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready') { onMapReady(); }
      if (m.type === 'tap') {
        const { latitude, longitude } = m;

        // Enforce the maximum number of selectable locations
        if (selPoints.length >= MAX_SELECTIONS) {
          setSelToast(`Maximum of ${MAX_SELECTIONS} locations reached — undo or clear first`);
          return;
        }

        // Register the new selection: numbered pin + line through all points
        const nextPoints = [...selPoints, { latitude, longitude }];
        setSelPoints(nextPoints);
        cmd({ action:'addSel', lat:latitude, lon:longitude });
        saveSelection(nextPoints);

        if (nextPoints.length === MIN_SELECTIONS) {
          setSelToast(`Minimum ${MIN_SELECTIONS} locations reached — loop closed, area covered`);
        }

        // Info card for this selection (with reverse-geocoded address)
        setTappedPoint({ latitude, longitude, geocoding:true, address:'' });
        const address = await reverseGeocode(latitude, longitude);
        setTappedPoint({ latitude, longitude, geocoding:false, address });
      }
      if (m.type === 'longpress') { setTappedPoint(null); }   // selection kept
    } catch {}
  }, [onMapReady, cmd, selPoints]);

  // ── Dismiss handlers ──────────────────────────────────────────────────────
  const dismissInfo = useCallback(() => {
    setTappedPoint(null);          // selection pins + lines stay on the map
  }, []);

  // ── Multi-point selection controls ───────────────────────────────────────
  const undoSelection = useCallback(() => {
    if (!selPoints.length) { return; }
    const next = selPoints.slice(0, -1);
    setSelPoints(next);
    cmd({ action:'undoSel' });
    saveSelection(next);
    setTappedPoint(null);
    if (!next.length) { setSelToast('All selected locations removed'); }
    else if (next.length === MIN_SELECTIONS - 1) { setSelToast('Loop re-opened — select 1 more to close it'); }
  }, [selPoints, cmd]);

  const clearAllSelection = useCallback(() => {
    if (!selPoints.length) { return; }
    setSelPoints([]);
    cmd({ action:'clearSel' });
    forgetStoredSelection();
    setTappedPoint(null);
    setSelToast('Selection cleared');
  }, [selPoints, cmd]);

  const fitSelection = useCallback(() => {
    if (selPoints.length < 2) {
      setSelToast('Select at least 2 locations to zoom in');
      return;
    }
    cmd({ action:'fitSel' });
    setSelToast(
      selClosed
        ? `Loop closed · ${selPoints.length} points · perimeter ${fmtDist(loopPerimeterMeters(selPoints))}`
        : `Select ${MIN_SELECTIONS - selPoints.length} more to close the loop`,
    );
  }, [selPoints, selClosed, cmd]);

  const dismissQR = useCallback(() => {
    setQrResult(null);
    cmd({ action:'clearZone' });
    lastQRRef.current = null;
    if (onQRResultDismissed) { onQRResultDismissed(); }
  }, [cmd, onQRResultDismissed]);

  const handleOpen = useCallback(url => {
    setQrResult(null);
    cmd({ action:'clearZone' });
    lastQRRef.current = null;
    if (onQRResultDismissed) { onQRResultDismissed(); }
    if (onOpenURL) { onOpenURL(url); }
  }, [cmd, onOpenURL, onQRResultDismissed]);

  // ── My Location ───────────────────────────────────────────────────────────
  const flyToMe = useCallback(() => {
    Animated.sequence([
      Animated.timing(locBtnScale, { toValue:0.85, duration:100, useNativeDriver:true }),
      Animated.spring(locBtnScale, { toValue:1, friction:5, useNativeDriver:true }),
    ]).start();
    const loc = gpsLoc || getLastKnownLocation();
    if (loc) { cmd({ action:'flyTo', lat:loc.latitude, lon:loc.longitude, zoom:15 }); }
  }, [gpsLoc, locBtnScale, cmd]);

  // ── Satellite toggle ──────────────────────────────────────────────────────
  const toggleSat = useCallback(() => {
    setIsSat(v => { cmd({ action: v ? 'street' : 'sat' }); return !v; });
  }, [cmd]);

  const anyCardUp = !!tappedPoint || !!qrResult;

  // GPS accuracy label
  const gpsLabel = gpsLoc
    ? `GPS: ±${Math.round(gpsLoc.accuracy ?? 99)}m`
    : 'Acquiring…';

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <View style={S.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* ════════ MAP ════════ */}
      <WebView
        ref={wvRef}
        style={StyleSheet.absoluteFill}
        source={{ html: MAP_HTML }}
        originWhitelist={['*']}
        onMessage={handleMsg}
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

      {/* ════════ BACK BUTTON (top-left) ════════ */}
      {onBack && (
        <TouchableOpacity
          style={S.backBtn}
          onPress={onBack}
          activeOpacity={0.78}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={S.backBtnTxt}>‹  Back</Text>
        </TouchableOpacity>
      )}

      {/* ════════ TOP-LEFT: GPS ACCURACY PILL ════════ */}
      <View style={S.gpsPill} pointerEvents="none">
        <View style={[S.gpsDot, gpsLoc ? S.gpsDotActive : S.gpsDotWait]} />
        <Text style={S.gpsPillTxt}>{gpsLabel}</Text>
      </View>

      {/* ════════ TOP-RIGHT: ICON BUTTONS ════════ */}
      <View style={S.ctrlStrip}>
        {/* Satellite / Street toggle */}
        <TouchableOpacity
          style={[S.ctrlBtn, isSat && S.ctrlBtnOn]}
          onPress={toggleSat}
          activeOpacity={0.78}>
          <Text style={S.ctrlIcon}>{isSat ? '🗺️' : '🛰️'}</Text>
        </TouchableOpacity>

        {/* Admin panel */}
        <TouchableOpacity
          style={S.ctrlBtn}
          onPress={() => setShowAdmin(true)}
          activeOpacity={0.78}>
          <Text style={S.ctrlIcon}>⚙️</Text>
        </TouchableOpacity>
      </View>

      {/* ════════ SELECTION HUD ════════ */}
      {selPoints.length > 0 && (
        <View style={S.selHud}>
          <Text style={S.selHudCount}>
            <Text style={[S.selHudCountNum, selClosed && S.selHudCountOn]}>
              {selPoints.length}
            </Text>
            <Text style={S.selHudSlash}> / 8–20 points</Text>
          </Text>
          <View style={S.selHudPills}>
            <TouchableOpacity
              style={[S.selPill, !selPoints.length && S.selPillOff]}
              onPress={undoSelection}
              disabled={!selPoints.length}
              activeOpacity={0.8}>
              <Text style={S.selPillTxt}>↩</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[S.selPill, selPoints.length < 2 && S.selPillOff]}
              onPress={fitSelection}
              disabled={selPoints.length < 2}
              activeOpacity={0.8}>
              <Text style={S.selPillTxt}>⊞ Fit</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ════════ UNIT-ACCESS ROLE PILL (CXO / Management) ════════ */}
      {accessRole && (
        <View style={S.rolePill} pointerEvents="none">
          <Text style={S.rolePillTxt}>
            {accessRole === 'CXO' ? '🧭 CXO · Multi-unit' : '🏷️ Management · Single unit'}
            {accessUnits.length ? ` · ${accessUnits.length} unit${accessUnits.length === 1 ? '' : 's'}` : ''}
          </Text>
        </View>
      )}

      {/* ════════ TAP HINT ════════ */}
      {!tappedPoint && !qrResult && (
        <View style={S.tapHint} pointerEvents="none">
          <Text style={S.tapHintTxt}>Tap anywhere to select a location</Text>
        </View>
      )}

      {/* ════════ SELECTION TOAST ════════ */}
      {selToast && !qrResult && (
        <View style={S.selToast} pointerEvents="none">
          <Text style={S.selToastTxt}>{selToast}</Text>
        </View>
      )}

      {/* ════════ MY LOCATION ════════ */}
      <Animated.View
        style={[
          S.locWrap,
          anyCardUp ? S.locUp : S.locDown,
          { transform:[{ scale:locBtnScale }] },
        ]}>
        <TouchableOpacity style={S.locBtn} onPress={flyToMe} activeOpacity={0.78}>
          <Text style={S.locIcon}>◎</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* ════════ SCAN QR BUTTON ════════ */}
      {!qrResult && (
        <View style={[S.scanWrap, anyCardUp ? S.scanUp : S.scanDown]}>
          <Animated.View style={{ transform:[{ scale:scanPulse }] }}>
            <TouchableOpacity
              style={S.scanBtn}
              onPress={onScanPress}
              activeOpacity={0.84}>
              <Text style={S.scanIcon}>📷</Text>
              <Text style={S.scanLbl}>SCAN QR CODE</Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      )}

      {/* ════════ TAP INFO CARD ════════ */}
      <InfoCard
        point={tappedPoint}
        onDismiss={dismissInfo}
        onUndo={undoSelection}
        onClear={clearAllSelection}
        selIndex={selPoints.length}
      />

      {/* ════════ QR RESULT SHEET ════════ */}
      <QRResultSheet result={qrResult} onOpen={handleOpen} onDismiss={dismissQR} />

      {/* ════════ ADMIN PANEL (full-screen modal) ════════ */}
      <Modal
        visible={showAdmin}
        animationType="slide"
        onRequestClose={() => setShowAdmin(false)}>
        <AdminScreen onClose={() => setShowAdmin(false)} />
      </Modal>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Styles
// ─────────────────────────────────────────────────────────────────────────────
const S = StyleSheet.create({
  root: { flex:1, backgroundColor:'#f0ece3' },
  flex1: { flex:1 },

  // ── Back button (top-left) ───────────────────────────────────────────────
  backBtn: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 54 : 44,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(12,15,30,0.85)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    zIndex: 25,
    borderWidth: 1,
    borderColor: C.BORDER,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  backBtnTxt: {
    fontSize: 15,
    fontWeight: '700',
    color: C.TEXT1,
    letterSpacing: 0.2,
  },

  // ── GPS accuracy pill (top-left, below back button) ───────────────────────
  gpsPill: {
    position:'absolute',
    top: Platform.OS === 'ios' ? 110 : 100,
    left: 14,
    flexDirection:'row',
    alignItems:'center',
    backgroundColor:'rgba(12,15,30,0.85)',
    borderRadius:20,
    paddingHorizontal:12,
    paddingVertical:7,
    gap:7,
    zIndex:20,
    borderWidth:1,
    borderColor: C.BORDER,
  },
  gpsDot: {
    width:8, height:8, borderRadius:4,
  },
  gpsDotActive: { backgroundColor: C.ACCENT },
  gpsDotWait:   { backgroundColor:'#FFD60A' },
  gpsPillTxt: {
    fontSize:12, fontWeight:'700', color: C.TEXT1, letterSpacing:0.2,
  },

  // ── Top-right icon buttons ───────────────────────────────────────────────
  ctrlStrip: {
    position:'absolute',
    top: Platform.OS === 'ios' ? 54 : 44,
    right:14,
    gap:10,
    zIndex:20,
  },
  ctrlBtn: {
    width:48, height:48, borderRadius:14,
    backgroundColor:'rgba(12,15,30,0.85)',
    alignItems:'center', justifyContent:'center',
    borderWidth:1, borderColor: C.BORDER,
    elevation:6,
    shadowColor:'#000', shadowOpacity:0.35, shadowRadius:8, shadowOffset:{width:0,height:2},
  },
  ctrlBtnOn: {
    backgroundColor:'rgba(10,132,255,0.22)',
    borderColor: C.PRIMARY,
  },
  ctrlIcon: { fontSize:22 },

  // ── Role pill ────────────────────────────────────────────────────────────
  rolePill: {
    position:'absolute',
    top: Platform.OS === 'ios' ? 110 : 100,
    alignSelf:'center',
    backgroundColor:'rgba(12,15,30,0.85)',
    borderRadius:16,
    paddingHorizontal:14,
    paddingVertical:6,
    zIndex:20,
    borderWidth:1,
    borderColor:'rgba(79,163,227,0.45)',
  },
  rolePillTxt: { fontSize:11, fontWeight:'800', color:'#4FA3E3', letterSpacing:0.3 },

  // ── Selection HUD pill (top-center, only when selPts > 0) ────────────────
  selHud: {
    position:'absolute',
    top: Platform.OS === 'ios' ? 54 : 44,
    alignSelf:'center',
    flexDirection:'row',
    alignItems:'center',
    backgroundColor:'rgba(12,15,30,0.88)',
    borderRadius:20,
    paddingHorizontal:14,
    paddingVertical:8,
    gap:10,
    zIndex:20,
    borderWidth:1,
    borderColor: C.BORDER,
    elevation:6,
    shadowColor:'#000', shadowOpacity:0.3, shadowRadius:8, shadowOffset:{width:0,height:2},
  },
  selHudCount: {
    fontSize:13, fontWeight:'700',
  },
  selHudCountNum: {
    fontSize:15, fontWeight:'800', color: C.PRIMARY,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  selHudCountOn: { color: C.ACCENT },
  selHudSlash: { fontSize:12, fontWeight:'600', color: C.TEXT2 },
  selHudPills: { flexDirection:'row', gap:6 },
  selPill: {
    backgroundColor: C.SURFACE2,
    borderRadius:14,
    paddingHorizontal:10,
    paddingVertical:5,
    borderWidth:1,
    borderColor: C.BORDER,
  },
  selPillOff: { opacity:0.4 },
  selPillTxt: { fontSize:12, fontWeight:'700', color: C.TEXT1 },

  // ── Tap hint ─────────────────────────────────────────────────────────────
  tapHint: {
    position:'absolute', bottom:112, alignSelf:'center',
    backgroundColor:'rgba(12,15,30,0.78)',
    borderRadius:22, paddingHorizontal:20, paddingVertical:9,
    zIndex:10,
    borderWidth:1, borderColor: C.BORDER,
  },
  tapHintTxt: { fontSize:13, color: C.TEXT2, fontWeight:'500', letterSpacing:0.2 },

  // ── Selection toast ───────────────────────────────────────────────────────
  selToast: {
    position:'absolute', bottom:150, alignSelf:'center',
    backgroundColor:'rgba(12,15,30,0.88)',
    borderRadius:20, paddingHorizontal:18, paddingVertical:9,
    zIndex:12,
    borderWidth:1, borderColor: C.BORDER,
  },
  selToastTxt: { fontSize:12.5, color: C.TEXT1, fontWeight:'600', textAlign:'center' },

  // ── My location button ────────────────────────────────────────────────────
  locWrap: { position:'absolute', right:14, zIndex:20 },
  locDown: { bottom:106 },
  locUp:   { bottom:386 },
  locBtn: {
    width:48, height:48, borderRadius:14,
    backgroundColor:'rgba(12,15,30,0.85)',
    alignItems:'center', justifyContent:'center',
    borderWidth:1, borderColor: C.BORDER,
    elevation:6,
    shadowColor:'#000', shadowOpacity:0.35, shadowRadius:8, shadowOffset:{width:0,height:2},
  },
  locIcon: { fontSize:22, color: C.PRIMARY, fontWeight:'700', lineHeight:26 },

  // ── Scan QR button ────────────────────────────────────────────────────────
  scanWrap: { position:'absolute', left:16, right:16, zIndex:20 },
  scanDown: { bottom:30 },
  scanUp:   { bottom:316 },
  scanBtn: {
    height:64,
    flexDirection:'row',
    alignItems:'center',
    justifyContent:'center',
    backgroundColor: C.PRIMARY,
    borderRadius:32,
    gap:10,
    elevation:10,
    shadowColor: C.PRIMARY,
    shadowOpacity:0.5,
    shadowRadius:16,
    shadowOffset:{width:0,height:4},
  },
  scanIcon: { fontSize:22 },
  scanLbl: {
    fontSize:16, fontWeight:'800', color: C.TEXT1,
    letterSpacing:1.4,
  },

  // ── Shared card/sheet elements ────────────────────────────────────────────
  handle: {
    width:40, height:4, borderRadius:2,
    backgroundColor: C.BORDER,
    alignSelf:'center', marginTop:12, marginBottom:4,
  },
  cardRow: {
    flexDirection:'row', alignItems:'center',
    paddingHorizontal:18, paddingTop:14, paddingBottom:10,
  },
  pinCircle: {
    width:46, height:46, borderRadius:23,
    backgroundColor: C.PRIMARY + '25',
    alignItems:'center', justifyContent:'center', marginRight:14,
    borderWidth:1.5, borderColor: C.PRIMARY + '50',
  },
  pinEmoji:  { fontSize:22 },
  cardTitle: { fontSize:16, fontWeight:'700', color: C.TEXT1 },
  cardCoords:{ fontSize:11.5, color: C.TEXT2, marginTop:3, fontFamily: Platform.OS==='ios'?'Menlo':'monospace' },
  closeBtn: {
    width:32, height:32, borderRadius:10,
    backgroundColor: C.SURFACE2,
    alignItems:'center', justifyContent:'center',
    borderWidth:1, borderColor: C.BORDER,
  },
  closeTxt:  { fontSize:13, color: C.TEXT2, fontWeight:'700' },

  cardBody:  { paddingHorizontal:18, paddingBottom:12 },
  loadRow:   { flexDirection:'row', alignItems:'center' },
  loadSpin:  { marginRight:10 },
  loadTxt:   { fontSize:14, color: C.TEXT2, fontStyle:'italic' },
  addrTxt:   { fontSize:14.5, color: C.TEXT1, lineHeight:22 },

  chips: {
    flexDirection:'row', marginHorizontal:18,
    backgroundColor: C.SURFACE2,
    borderRadius:14, padding:14, marginTop:2,
    borderWidth:1, borderColor: C.BORDER,
  },
  chip:    { flex:1, alignItems:'center' },
  chipSep: { width:1, backgroundColor: C.BORDER, marginHorizontal:8 },
  chipLbl: {
    fontSize:10, fontWeight:'800', color: C.TEXT2,
    letterSpacing:1.2, textTransform:'uppercase', marginBottom:5,
  },
  chipVal: {
    fontSize:14, fontWeight:'700', color: C.TEXT1,
    fontFamily: Platform.OS==='ios'?'Menlo':'monospace',
  },

  // ── InfoCard selection quick actions ──────────────────────────────────────
  cardActions: {
    flexDirection:'row', gap:8,
    paddingHorizontal:18, paddingTop:4, paddingBottom:8,
  },
  miniBtn: {
    flex:1, alignItems:'center', justifyContent:'center',
    backgroundColor: C.SURFACE2,
    borderRadius:12, paddingVertical:12,
    borderWidth:1, borderColor: C.BORDER,
  },
  miniBtnDanger:{
    backgroundColor: C.DANGER + '12',
    borderColor: C.DANGER + '40',
  },
  miniTxt:      { fontSize:12, fontWeight:'800', color: C.PRIMARY },
  miniTxtDanger:{ color: C.DANGER },

  // ── InfoCard (bottom sheet) ───────────────────────────────────────────────
  card: {
    position:'absolute', bottom:0, left:0, right:0,
    backgroundColor: C.SURFACE,
    borderTopLeftRadius:28, borderTopRightRadius:28,
    paddingBottom: Platform.OS==='ios'?34:20,
    elevation:28,
    shadowColor:'#000', shadowOpacity:0.5, shadowRadius:28,
    shadowOffset:{width:0,height:-4},
    zIndex:30,
    borderTopWidth:1, borderColor: C.BORDER,
  },

  // ── QRResultSheet (bottom sheet) ──────────────────────────────────────────
  qrSheet: {
    position:'absolute', bottom:0, left:0, right:0,
    backgroundColor: C.SURFACE,
    borderTopLeftRadius:28, borderTopRightRadius:28,
    paddingBottom: Platform.OS==='ios'?34:16,
    elevation:32,
    shadowColor:'#000', shadowOpacity:0.55, shadowRadius:32,
    shadowOffset:{width:0,height:-4},
    zIndex:32,
    borderTopWidth:1, borderColor: C.BORDER,
  },
  qrIconCircle: {
    width:46, height:46, borderRadius:23,
    alignItems:'center', justifyContent:'center', marginRight:14,
  },
  qrIcon:    { fontSize:24 },
  qrZoneName:{ fontSize:12, marginTop:3, fontWeight:'600' },

  chipRow3: {
    flexDirection:'row', paddingHorizontal:14, gap:8, marginBottom:8,
  },
  chip3: {
    flex:1, backgroundColor: C.SURFACE2,
    borderRadius:12, borderWidth:1, borderColor: C.BORDER,
    padding:10, alignItems:'center',
  },

  addrRow: {
    marginHorizontal:14, marginBottom:6,
    backgroundColor: C.SURFACE2,
    borderRadius:12, padding:12,
    borderWidth:1, borderColor: C.BORDER,
  },
  addrRowLbl: { fontSize:9, fontWeight:'800', color: C.TEXT2, letterSpacing:1, marginBottom:3, textTransform:'uppercase' },
  addrRowVal: { fontSize:13, color: C.TEXT1, lineHeight:18 },

  urlRow: {
    flexDirection:'row', alignItems:'center',
    paddingHorizontal:16, paddingVertical:6, gap:7, marginBottom:2,
  },
  urlIcon: { fontSize:15 },
  urlTxt:  { flex:1, fontSize:12, color: C.PRIMARY, textDecorationLine:'underline' },

  blockedBox: {
    marginHorizontal:14, marginBottom:8,
    backgroundColor: C.DANGER + '12',
    borderRadius:12, padding:12,
    borderWidth:1, borderColor: C.DANGER + '35',
  },
  blockedTxt: { fontSize:13, color: C.DANGER, lineHeight:19 },

  qrActions: { paddingHorizontal:14, gap:8, paddingTop:4 },
  openBtn: {
    flexDirection:'row', alignItems:'center', justifyContent:'center',
    borderRadius:16, paddingVertical:16, gap:8,
    elevation:4,
    shadowColor:'#000', shadowOpacity:0.2, shadowRadius:8, shadowOffset:{width:0,height:2},
  },
  openBtnTxt:  { fontSize:15, fontWeight:'800', color: C.TEXT1 },
  dismissBtn:  { alignItems:'center', paddingVertical:12 },
  dismissTxt:  { fontSize:14, color: C.TEXT2, fontWeight:'600' },
});
