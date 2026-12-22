/**
 * ConfiguredHospitalListScreen.js  —  Steps 9 / 10 / 11
 *
 * As shown in the second image:
 *
 *  Step 9  "View Configured Hospital List"
 *   • Search bar
 *   • List of configured hospitals (name, ID, coordinate count, Active badge)
 *   • Each row: Edit button (pencil icon) + small map thumbnail icon
 *
 *  Step 10  "Edit or Update Coordinates"  (tapping Edit on a row)
 *   • Leaflet map showing the saved polygon
 *   • + Add Point / Remove Point / Update Polygon buttons
 *
 *  Step 11  "Sync & Export Data"  (after saving edits)
 *   • Export GeoJSON Data button
 *   • Sync to Server button (future)
 *   • Share Data button
 *   • Success indicator
 *
 * Props
 *   onBack()
 *   onEditHospital(geoJSON)   — navigate to DrawPolygonScreen with existing coords
 *   configuredIds             — array of hospitalIds already configured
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
  Alert,
  Animated,
  FlatList,
  Platform,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import {
  loadPolygons,
  deletePolygon,
  buildGeoJSON,
  savePolygon,
  validatePolygon,
} from '../services/PolygonService';

// ─── Design tokens ────────────────────────────────────────────────────────────
const PRIMARY    = '#0A84FF';
const PRIMARY_DK = '#005EC4';
const ACCENT     = '#30D158';
const DANGER     = '#FF453A';
const ORANGE     = '#FF9F0A';
const BG         = '#0C0F1E';
const SURFACE    = '#131729';
const SURFACE2   = '#1C2033';
const BORDER     = '#2A2F4A';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#A0AABF';
const TEXT3      = '#4A5168';

// ─────────────────────────────────────────────────────────────────────────────
//  Edit-Map HTML — Leaflet map with existing polygon + tap to add/remove points
// ─────────────────────────────────────────────────────────────────────────────
const buildEditMapHTML = (coordsJSON) => `<!DOCTYPE html>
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

  /* Red teardrop tap marker */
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

  /* Green zone marker */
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

  /* GPS SVG pin */
  .gps-pin {
    width: 40px;
    height: 40px;
    display: block;
    filter: drop-shadow(0 2px 4px rgba(0,0,0,.35));
  }

  /* Numbered selection pin — teardrop + badge */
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

  /* ── Tile layers ── */
  var street = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxZoom: 19, attribution: '© OpenStreetMap' }
  );

  var sat = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, attribution: 'Tiles © Esri' }
  );

  /* ── Load existing coordinates ── */
  var initPts = ${coordsJSON};

  /* ── Compute centroid so the map starts centred on the polygon ── */
  var initLat = 20.5937, initLon = 78.9629, initZoom = 5;
  if (initPts && initPts.length) {
    var sLat = 0, sLon = 0;
    initPts.forEach(function(p){ sLat += p[0]; sLon += p[1]; });
    initLat = sLat / initPts.length;
    initLon = sLon / initPts.length;
    initZoom = 15;
  }

  /* ── Map init ── */
  var map = L.map('map', {
    center: [initLat, initLon],
    zoom: initZoom,
    layers: [street],
    zoomControl: false,
    tapTolerance: 15
  });

  /* ── State ── */
  var editPts  = initPts ? initPts.map(function(p){ return [p[0], p[1]]; }) : [];
  var markers  = [];
  var polyLine = null;
  var polyLoop = null;

  /* ── Numbered selection pin (teardrop + number badge) ── */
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

  /* ── Redraw polygon + all pins ── */
  function redraw() {
    /* remove old layers */
    markers.forEach(function(m){ map.removeLayer(m); });
    markers = [];
    if (polyLine) { map.removeLayer(polyLine); polyLine = null; }
    if (polyLoop) { map.removeLayer(polyLoop); polyLoop = null; }

    if (!editPts.length) { return; }

    /* connecting line 1→2→3… */
    if (editPts.length >= 2) {
      polyLine = L.polyline(editPts, {
        color: '#007AFF',
        weight: 4,
        opacity: 0.9
      }).addTo(map);
    }

    /* closed filled polygon once >= 3 points */
    if (editPts.length >= 3) {
      var closed = editPts.concat([editPts[0]]);
      polyLoop = L.polygon(closed, {
        color: '#00C853',
        weight: 3,
        fillColor: '#00C853',
        fillOpacity: 0.12,
        dashArray: '10 6'
      }).addTo(map);
    }

    /* numbered teardrop markers */
    editPts.forEach(function(p, i) {
      var m = L.marker([p[0], p[1]], {
        icon: selIcon(i + 1),
        zIndexOffset: 600
      }).addTo(map);
      markers.push(m);
    });
  }

  /* ── Message helper ── */
  function post(type, payload) {
    var msg = JSON.stringify(Object.assign({ type: type }, payload || {}));
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(msg);
    }
  }

  /* ── Tap map → add a new point ── */
  map.on('click', function(e) {
    post('tap', { lat: e.latlng.lat, lon: e.latlng.lng });
  });

  /* ── Commands from native (React Native side) ── */
  window.ec = function(json) {
    try {
      var c = typeof json === 'string' ? JSON.parse(json) : json;
      if (!c || !c.action) { return; }

      if (c.action === 'add') {
        editPts.push([c.lat, c.lon]);
        redraw();
        post('count', { n: editPts.length });
      }

      else if (c.action === 'removeLast') {
        if (editPts.length) {
          editPts.pop();
          redraw();
          post('count', { n: editPts.length });
        }
      }

      else if (c.action === 'clear') {
        editPts = [];
        redraw();
        post('count', { n: 0 });
      }

      else if (c.action === 'fit') {
        if (editPts.length) {
          map.fitBounds(
            L.latLngBounds(editPts).pad(0.2),
            { animate: true, maxZoom: 18 }
          );
        }
      }

      else if (c.action === 'sat') {
        map.removeLayer(street);
        map.addLayer(sat);
      }

      else if (c.action === 'street') {
        map.removeLayer(sat);
        map.addLayer(street);
      }

    } catch(e) {
      console.error('ec error:', e);
    }
  };

  /* ── Initial draw + fitBounds (triple retry for WebView timing) ── */
  redraw();

  map.whenReady(function() {
    if (editPts.length) {
      var b = L.latLngBounds(editPts).pad(0.2);
      map.fitBounds(b, { animate: false, maxZoom: 18 });
      setTimeout(function(){ map.fitBounds(b, { animate: true, maxZoom: 18 }); }, 400);
      setTimeout(function(){ map.fitBounds(b, { animate: true, maxZoom: 18 }); }, 950);
    }
    post('ready', { n: editPts.length });
  });

  /* ── Return current points to native on demand ── */
  window.getPoints = function() {
    return JSON.stringify(editPts);
  };

})();
</script>

</body>
</html>`;

// ─────────────────────────────────────────────────────────────────────────────
//  Hospital row card — Step 9
// ─────────────────────────────────────────────────────────────────────────────
function HospitalCard({ item, onEdit, onDelete, index }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1, duration: 320, delay: index * 60, useNativeDriver: true,
    }).start();
  }, [anim, index]);

  const ptCount = item.geometry?.coordinates?.length ?? item.properties?.coordinateCount ?? 0;
  const savedAt = item.properties?.savedAt
    ? new Date(item.properties.savedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';

  return (
    <Animated.View style={[card.wrap, { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0,1], outputRange: [16,0] }) }] }]}>
      {/* left accent bar */}
      <View style={card.accentBar} />

      <View style={card.body}>
        {/* Row 1: name + status badge */}
        <View style={card.row1}>
          <Text style={card.name} numberOfLines={2}>{item.properties?.hospitalName || `Hospital ${item.hospitalId}`}</Text>
          <View style={card.activeBadge}>
            <View style={card.activeDot} />
            <Text style={card.activeTxt}>Active</Text>
          </View>
        </View>

        {/* Row 2: ID + coord count + date */}
        <View style={card.row2}>
          <View style={card.metaPill}>
            <Text style={card.metaTxt}>#{item.hospitalId}</Text>
          </View>
          <View style={[card.metaPill, card.metaPillBlue]}>
            <Text style={[card.metaTxt, { color: PRIMARY }]}>📍 {ptCount} pts</Text>
          </View>
          {!!savedAt && (
            <Text style={card.dateTxt}>{savedAt}</Text>
          )}
        </View>

        {/* Row 3: action buttons */}
        <View style={card.actions}>
          <TouchableOpacity style={card.editBtn} onPress={() => onEdit(item)} activeOpacity={0.8}>
            <Text style={card.editBtnTxt}>✏️  Edit Coordinates</Text>
          </TouchableOpacity>
          <TouchableOpacity style={card.delBtn} onPress={() => onDelete(item)} activeOpacity={0.8}>
            <Text style={card.delBtnTxt}>🗑</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
}

const card = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    backgroundColor: SURFACE,
    borderRadius: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
  },
  accentBar:    { width: 4, backgroundColor: PRIMARY },
  body:         { flex: 1, padding: 14 },
  row1:         { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  name:         { flex: 1, color: TEXT1, fontSize: 14, fontWeight: '800', lineHeight: 20 },
  activeBadge:  { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(48,209,88,0.12)', borderRadius: 8, borderWidth: 1, borderColor: 'rgba(48,209,88,0.35)', paddingHorizontal: 8, paddingVertical: 3 },
  activeDot:    { width: 6, height: 6, borderRadius: 3, backgroundColor: ACCENT },
  activeTxt:    { color: ACCENT, fontSize: 10, fontWeight: '800' },
  row2:         { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10, flexWrap: 'wrap' },
  metaPill:     { backgroundColor: SURFACE2, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: BORDER },
  metaPillBlue: { backgroundColor: 'rgba(10,132,255,0.1)', borderColor: 'rgba(10,132,255,0.3)' },
  metaTxt:      { color: TEXT3, fontSize: 11, fontWeight: '700' },
  dateTxt:      { color: TEXT3, fontSize: 11 },
  actions:      { flexDirection: 'row', gap: 8 },
  editBtn: {
    flex: 1, height: 36, borderRadius: 10,
    backgroundColor: 'rgba(10,132,255,0.12)',
    borderWidth: 1, borderColor: 'rgba(10,132,255,0.35)',
    alignItems: 'center', justifyContent: 'center',
  },
  editBtnTxt:   { color: PRIMARY, fontSize: 12, fontWeight: '800' },
  delBtn: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: 'rgba(255,69,58,0.1)',
    borderWidth: 1, borderColor: 'rgba(255,69,58,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  delBtnTxt: { fontSize: 16 },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Edit Screen — Step 10
// ─────────────────────────────────────────────────────────────────────────────
function EditCoordinatesScreen({ polygon, onSaved, onBack }) {
  const wvRef   = useRef(null);
  const [ptCount, setPtCount] = useState(polygon?.geometry?.coordinates?.length ?? 0);
  const [saving,  setSaving]  = useState(false);
  const [mapReady,setMapReady]= useState(false);
  const [isSat,   setIsSat]   = useState(false);

  const initCoords = useMemo(() => {
    const c = polygon?.geometry?.coordinates || [];
    // remove auto-close duplicate if present
    if (c.length > 1) {
      const f = c[0], l = c[c.length - 1];
      if (f[0] === l[0] && f[1] === l[1]) { return c.slice(0, -1); }
    }
    return c;
  }, [polygon]);

  const cmd = useCallback(obj => {
    wvRef.current?.injectJavaScript(`window.ec(${JSON.stringify(JSON.stringify(obj))});true;`);
  }, []);

  const toggleSat = useCallback(() => {
    setIsSat(v => {
      const next = !v;
      cmd({ action: next ? 'sat' : 'street' });
      return next;
    });
  }, [cmd]);

  const handleMsg = useCallback(e => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready')  { setMapReady(true); setPtCount(m.n); }
      if (m.type === 'tap')    { cmd({ action: 'add', lat: m.lat, lon: m.lon }); }
      if (m.type === 'count')  { setPtCount(m.n); }
    } catch {}
  }, [cmd]);

  const handleSave = useCallback(() => {
    // Get current points from the map, then save
    wvRef.current?.injectJavaScript(`
      var pts = JSON.parse(window.getPoints());
      window.ReactNativeWebView.postMessage(JSON.stringify({type:'savePoints',points:pts}));
      true;
    `);
  }, []);

  const handleMsg2 = useCallback(e => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready')      { setMapReady(true); setPtCount(m.n); }
      if (m.type === 'tap')        { cmd({ action: 'add', lat: m.lat, lon: m.lon }); }
      if (m.type === 'count')      { setPtCount(m.n); }
      if (m.type === 'savePoints') {
        const coords = m.points;
        const v = validatePolygon(coords);
        if (!v.ok) { Alert.alert('Validation Error', v.message); return; }
        setSaving(true);
        const updated = {
          ...polygon,
          geometry: {
            ...polygon.geometry,
            coordinates: [...coords, coords[0]],
          },
          properties: {
            ...polygon.properties,
            coordinateCount: coords.length,
            savedAt: new Date().toISOString(),
          },
        };
        savePolygon(updated).then(ok => {
          setSaving(false);
          if (ok) { onSaved(updated); }
          else    { Alert.alert('Error', 'Could not save polygon.'); }
        });
      }
    } catch {}
  }, [cmd, polygon, onSaved]);

  const v = validatePolygon(Array.from({ length: ptCount }, () => [0,0]).map((_,i)=>[i,i]));
  // simpler: just check count
  const canSave = ptCount >= 10 && ptCount <= 30;

  return (
    <View style={es.root}>
      <StatusBar barStyle="light-content" backgroundColor={PRIMARY_DK} />

      {/* Header */}
      <View style={es.header}>
        <TouchableOpacity style={es.backBtn} onPress={onBack} hitSlop={{ top:8, bottom:8, left:8, right:8 }}>
          <Text style={es.backArrow}>‹</Text>
        </TouchableOpacity>
        <View style={es.headerMid}>
          <Text style={es.headerTitle}>Edit Hospital Boundary</Text>
          <Text style={es.headerSub} numberOfLines={1}>{polygon?.properties?.hospitalName}</Text>
        </View>
        <View style={[es.countBadge, canSave && es.countBadgeOk]}>
          <Text style={[es.countTxt, canSave && es.countTxtOk]}>{ptCount}</Text>
        </View>
      </View>

      {/* Point count bar */}
      <View style={es.countBar}>
        <View style={es.countBarInner}>
          <Text style={es.countBarTxt}>
            {ptCount} coordinate{ptCount !== 1 ? 's' : ''} selected
          </Text>
          <Text style={[es.countBarStatus, canSave && es.countBarStatusOk]}>
            {ptCount < 10 ? `Add ${10 - ptCount} more (min 10)` : ptCount > 30 ? 'Max 30 reached' : '✓ Polygon valid'}
          </Text>
        </View>
        {/* progress fill */}
        <View style={es.progressTrack}>
          <View style={[es.progressFill, {
            width: `${Math.min(100, (ptCount / 30) * 100)}%`,
            backgroundColor: ptCount < 10 ? DANGER : ptCount < 20 ? ORANGE : ACCENT,
          }]} />
        </View>
      </View>

      {/* Map */}
      <View style={es.mapWrap}>
        <WebView
          ref={wvRef}
          style={es.map}
          source={{ html: buildEditMapHTML(JSON.stringify(initCoords)) }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          onMessage={handleMsg2}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          renderToHardwareTextureAndroid
          androidLayerType="hardware"
          onLoadEnd={() => {
            /* Extra fitBounds injection from native side once WebView finishes rendering */
            setTimeout(() => {
              wvRef.current?.injectJavaScript(`
                if(typeof window.ec==='function'){window.ec(JSON.stringify({action:'fit'}));}
                true;
              `);
            }, 500);
            setTimeout(() => {
              wvRef.current?.injectJavaScript(`
                if(typeof window.ec==='function'){window.ec(JSON.stringify({action:'fit'}));}
                true;
              `);
            }, 1300);
          }}
        />
        {!mapReady && (
          <View style={es.mapLoader}>
            <ActivityIndicator color={PRIMARY} size="large" />
            <Text style={es.mapLoaderTxt}>Loading map…</Text>
          </View>
        )}
        {/* Satellite / Street toggle button — top-right of map */}
        {mapReady && (
          <TouchableOpacity
            style={es.satBtn}
            onPress={toggleSat}
            activeOpacity={0.82}>
            <Text style={es.satBtnTxt}>{isSat ? '🗺 Street' : '🛰 Satellite'}</Text>
          </TouchableOpacity>
        )}
        {/* Tap hint overlay */}
        {mapReady && ptCount === 0 && (
          <View style={es.tapHint} pointerEvents="none">
            <Text style={es.tapHintTxt}>👆 Tap map to add boundary points</Text>
          </View>
        )}
      </View>

      {/* Bottom toolbar */}
      <View style={es.toolbar}>
        <TouchableOpacity
          style={es.toolBtn}
          onPress={() => cmd({ action: 'removeLast' })}
          disabled={ptCount === 0}
          activeOpacity={0.8}>
          <Text style={es.toolBtnTxt}>↩ Remove Point</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={es.toolBtnFit}
          onPress={() => cmd({ action: 'fit' })}
          activeOpacity={0.8}>
          <Text style={es.toolBtnTxt}>⊞ Fit</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[es.saveBtn, (!canSave || saving) && es.saveBtnOff]}
          onPress={handleSave}
          disabled={!canSave || saving}
          activeOpacity={0.84}>
          {saving
            ? <ActivityIndicator color={TEXT1} size="small" />
            : <Text style={es.saveBtnTxt}>Update Polygon</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const es = StyleSheet.create({
  root:    { flex: 1, backgroundColor: BG },
  header:  {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: PRIMARY_DK,
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 14, paddingHorizontal: 16, gap: 12,
  },
  backBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  backArrow: { color: TEXT1, fontSize: 24, fontWeight: '700', lineHeight: 28, marginTop: -2 },
  headerMid: { flex: 1 },
  headerTitle: { color: TEXT1, fontSize: 16, fontWeight: '800' },
  headerSub:   { color: 'rgba(255,255,255,0.65)', fontSize: 11, marginTop: 2 },
  countBadge: { width: 40, height: 40, borderRadius: 12, backgroundColor: SURFACE2, borderWidth: 1, borderColor: BORDER, alignItems: 'center', justifyContent: 'center' },
  countBadgeOk: { backgroundColor: 'rgba(48,209,88,0.15)', borderColor: 'rgba(48,209,88,0.5)' },
  countTxt:   { color: TEXT2, fontSize: 14, fontWeight: '900' },
  countTxtOk: { color: ACCENT },

  countBar: { backgroundColor: SURFACE, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  countBarInner: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  countBarTxt:   { color: TEXT1, fontSize: 12, fontWeight: '700' },
  countBarStatus:    { color: DANGER, fontSize: 11 },
  countBarStatusOk:  { color: ACCENT },
  progressTrack: { height: 4, backgroundColor: SURFACE2, borderRadius: 2, overflow: 'hidden' },
  progressFill:  { height: '100%', borderRadius: 2 },

  mapWrap:   { flex: 1 },
  map:       { flex: 1 },
  mapLoader: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(12,15,30,0.9)', alignItems: 'center', justifyContent: 'center', gap: 12 },
  mapLoaderTxt: { color: TEXT2, fontSize: 13 },
  satBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(12,15,30,0.82)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    zIndex: 20,
  },
  satBtnTxt: { color: TEXT1, fontSize: 11, fontWeight: '800' },
  tapHint:   { position: 'absolute', bottom: 12, alignSelf: 'center', backgroundColor: 'rgba(12,15,30,0.85)', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 8 },
  tapHintTxt:{ color: TEXT2, fontSize: 12 },

  toolbar: {
    flexDirection: 'row', gap: 8, padding: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 12,
    backgroundColor: SURFACE,
    borderTopWidth: 1, borderTopColor: BORDER,
  },
  toolBtn: {
    paddingHorizontal: 14, height: 44, borderRadius: 12,
    backgroundColor: SURFACE2, borderWidth: 1, borderColor: BORDER,
    alignItems: 'center', justifyContent: 'center',
  },
  toolBtnFit: {
    paddingHorizontal: 14, height: 44, borderRadius: 12,
    backgroundColor: 'rgba(10,132,255,0.12)', borderWidth: 1, borderColor: 'rgba(10,132,255,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  toolBtnTxt: { color: TEXT2, fontSize: 12, fontWeight: '700' },
  saveBtn:    { flex: 1, height: 44, borderRadius: 12, backgroundColor: PRIMARY, alignItems: 'center', justifyContent: 'center', shadowColor: PRIMARY, shadowOpacity: 0.4, shadowRadius: 8, elevation: 5 },
  saveBtnOff: { opacity: 0.4 },
  saveBtnTxt: { color: TEXT1, fontSize: 13, fontWeight: '800' },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Export Screen — Step 11
// ─────────────────────────────────────────────────────────────────────────────
function ExportScreen({ polygon, onDone, onBack }) {
  const [syncing,   setSyncing]   = useState(false);
  const [syncDone,  setSyncDone]  = useState(false);

  const checkAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (syncDone) {
      Animated.spring(checkAnim, { toValue: 1, friction: 5, tension: 70, useNativeDriver: true }).start();
    }
  }, [syncDone, checkAnim]);

  const handleExport = useCallback(async () => {
    try {
      const json = JSON.stringify(polygon, null, 2);
      await Share.share({ title: `GeoJSON_${polygon.properties?.hospitalName}`, message: json });
    } catch {}
  }, [polygon]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    await new Promise(r => setTimeout(r, 1200)); // simulate sync
    setSyncing(false);
    setSyncDone(true);
  }, []);

  const ptCount = polygon?.properties?.coordinateCount ?? polygon?.geometry?.coordinates?.length ?? 0;

  return (
    <View style={xs.root}>
      <StatusBar barStyle="light-content" backgroundColor={PRIMARY_DK} />

      {/* Header */}
      <View style={xs.header}>
        <TouchableOpacity style={xs.backBtn} onPress={onBack} hitSlop={{ top:8, bottom:8, left:8, right:8 }}>
          <Text style={xs.backArrow}>‹</Text>
        </TouchableOpacity>
        <Text style={xs.headerTitle}>Export Coordinates</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={xs.body}>

        {/* Success indicator */}
        {syncDone && (
          <Animated.View style={[xs.successBanner, { transform: [{ scale: checkAnim }] }]}>
            <Text style={xs.successIcon}>✓</Text>
            <Text style={xs.successTxt}>Data Synced & GeoJSON Exported Successfully</Text>
          </Animated.View>
        )}

        {/* Hospital info */}
        <View style={xs.infoCard}>
          <Text style={xs.infoCardName}>{polygon?.properties?.hospitalName}</Text>
          <View style={xs.infoRow}>
            <View style={xs.infoPill}><Text style={xs.infoPillTxt}>📍 {ptCount} coordinates</Text></View>
            <View style={[xs.infoPill, xs.infoPillGreen]}><Text style={[xs.infoPillTxt, { color: ACCENT }]}>✓ Valid polygon</Text></View>
          </View>
        </View>

        {/* GeoJSON sample */}
        <View style={xs.codeCard}>
          <Text style={xs.codeLabel}>Sample GeoJSON (GeoJSON Format)</Text>
          <Text style={xs.codeText} selectable numberOfLines={8}>
            {JSON.stringify({
              hospitalId: polygon?.hospitalId,
              type: 'Feature',
              geometry: {
                type: 'Polygon',
                coordinates: [`[... ${ptCount} coordinate points ...]`],
              },
              properties: polygon?.properties,
            }, null, 2)}
          </Text>
        </View>

        {/* Action buttons */}
        <View style={xs.actions}>
          <TouchableOpacity style={xs.actionBtn} onPress={handleSync} disabled={syncing || syncDone} activeOpacity={0.84}>
            {syncing
              ? <ActivityIndicator color={TEXT1} size="small" />
              : <Text style={xs.actionBtnTxt}>{syncDone ? '✓ Synced to Server' : '🔄  Sync to Server'}</Text>}
          </TouchableOpacity>

          <TouchableOpacity style={[xs.actionBtn, xs.actionBtnBlue]} onPress={handleExport} activeOpacity={0.84}>
            <Text style={xs.actionBtnTxt}>📄  Export GeoJSON</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[xs.actionBtn, xs.actionBtnOutline]} onPress={handleExport} activeOpacity={0.84}>
            <Text style={[xs.actionBtnTxt, { color: PRIMARY }]}>↗  Share Data</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={xs.doneBtn} onPress={onDone} activeOpacity={0.84}>
          <Text style={xs.doneBtnTxt}>Done</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const xs = StyleSheet.create({
  root:   { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: PRIMARY_DK,
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 14, paddingHorizontal: 16, gap: 12,
  },
  backBtn:     { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  backArrow:   { color: TEXT1, fontSize: 24, fontWeight: '700', lineHeight: 28, marginTop: -2 },
  headerTitle: { flex: 1, color: TEXT1, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  body:        { flex: 1, padding: 16, paddingBottom: Platform.OS === 'ios' ? 32 : 16 },

  successBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(48,209,88,0.12)', borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(48,209,88,0.4)',
    padding: 14, marginBottom: 14,
  },
  successIcon: { color: ACCENT, fontSize: 20, fontWeight: '900' },
  successTxt:  { color: ACCENT, fontSize: 13, fontWeight: '700', flex: 1 },

  infoCard: { backgroundColor: SURFACE, borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 12 },
  infoCardName: { color: TEXT1, fontSize: 15, fontWeight: '800', marginBottom: 8 },
  infoRow:   { flexDirection: 'row', gap: 8 },
  infoPill:  { backgroundColor: SURFACE2, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: BORDER },
  infoPillGreen: { backgroundColor: 'rgba(48,209,88,0.1)', borderColor: 'rgba(48,209,88,0.3)' },
  infoPillTxt:   { color: TEXT2, fontSize: 11, fontWeight: '700' },

  codeCard: { backgroundColor: '#060810', borderRadius: 12, borderWidth: 1, borderColor: BORDER, padding: 12, marginBottom: 16 },
  codeLabel: { color: '#64D2FF', fontSize: 11, fontWeight: '800', marginBottom: 8 },
  codeText:  { color: '#80DEEA', fontSize: 10, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', lineHeight: 16 },

  actions:         { gap: 10, marginBottom: 16 },
  actionBtn:       { height: 52, borderRadius: 14, backgroundColor: SURFACE2, borderWidth: 1, borderColor: BORDER, alignItems: 'center', justifyContent: 'center' },
  actionBtnBlue:   { backgroundColor: PRIMARY, borderColor: PRIMARY_DK, shadowColor: PRIMARY, shadowOpacity: 0.4, shadowRadius: 10, elevation: 6 },
  actionBtnOutline:{ backgroundColor: 'rgba(10,132,255,0.08)', borderColor: 'rgba(10,132,255,0.4)' },
  actionBtnTxt:    { color: TEXT1, fontSize: 14, fontWeight: '800' },

  doneBtn: { height: 52, borderRadius: 14, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center', shadowColor: ACCENT, shadowOpacity: 0.4, shadowRadius: 10, elevation: 6 },
  doneBtnTxt: { color: TEXT1, fontSize: 15, fontWeight: '800' },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Main: ConfiguredHospitalListScreen  (manages sub-view state internally)
// ─────────────────────────────────────────────────────────────────────────────
export default function ConfiguredHospitalListScreen({ onBack, onEditFlow }) {
  const [view,       setView]      = useState('list'); // 'list' | 'edit' | 'export'
  const [polygons,   setPolygons]  = useState([]);
  const [loading,    setLoading]   = useState(true);
  const [search,     setSearch]    = useState('');
  const [editing,    setEditing]   = useState(null);
  const [exportItem, setExportItem]= useState(null);

  // Load saved polygons
  const refresh = useCallback(async () => {
    setLoading(true);
    const list = await loadPolygons();
    setPolygons(list);
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) { return polygons; }
    return polygons.filter(p =>
      (p.properties?.hospitalName || '').toLowerCase().includes(q) ||
      String(p.hospitalId).includes(q),
    );
  }, [polygons, search]);

  const handleEdit = useCallback(item => {
    setEditing(item);
    setView('edit');
  }, []);

  const handleDelete = useCallback(item => {
    Alert.alert(
      'Delete Configuration',
      `Remove boundary for "${item.properties?.hospitalName}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            await deletePolygon(item.hospitalId);
            refresh();
          },
        },
      ],
    );
  }, [refresh]);

  const handleEditSaved = useCallback(updated => {
    setExportItem(updated);
    setView('export');
  }, []);

  const handleExportDone = useCallback(() => {
    setView('list');
    refresh();
  }, [refresh]);

  // ── Sub-views ─────────────────────────────────────────────────────────────
  if (view === 'edit' && editing) {
    return (
      <EditCoordinatesScreen
        polygon={editing}
        onSaved={handleEditSaved}
        onBack={() => setView('list')}
      />
    );
  }

  if (view === 'export' && exportItem) {
    return (
      <ExportScreen
        polygon={exportItem}
        onDone={handleExportDone}
        onBack={() => setView('edit')}
      />
    );
  }

  // ── List view ─────────────────────────────────────────────────────────────
  return (
    <View style={ls.root}>
      <StatusBar barStyle="light-content" backgroundColor={PRIMARY_DK} />

      {/* Header */}
      <View style={ls.header}>
        <TouchableOpacity style={ls.backBtn} onPress={onBack} hitSlop={{ top:8, bottom:8, left:8, right:8 }}>
          <Text style={ls.backArrow}>‹</Text>
        </TouchableOpacity>
        <View style={ls.headerMid}>
          <Text style={ls.headerTitle}>Configured Hospitals</Text>
          <Text style={ls.headerSub}>{polygons.length} hospitals configured</Text>
        </View>
        <TouchableOpacity style={ls.refreshBtn} onPress={refresh}>
          <Text style={ls.refreshIcon}>↻</Text>
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={ls.searchWrap}>
        <Text style={ls.searchIconTxt}>🔍</Text>
        <TextInput
          style={ls.searchInput}
          placeholder="Search hospital…"
          placeholderTextColor={TEXT3}
          value={search}
          onChangeText={setSearch}
        />
        {!!search && (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={{ top:8, bottom:8, left:8, right:8 }}>
            <Text style={ls.searchClear}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* List */}
      {loading ? (
        <View style={ls.loadingWrap}>
          <ActivityIndicator color={PRIMARY} size="large" />
          <Text style={ls.loadingTxt}>Loading configurations…</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={item => String(item.hospitalId)}
          contentContainerStyle={ls.listContent}
          showsVerticalScrollIndicator={false}
          renderItem={({ item, index }) => (
            <HospitalCard
              item={item}
              index={index}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          )}
          ListEmptyComponent={
            <View style={ls.emptyWrap}>
              <Text style={ls.emptyIcon}>🏥</Text>
              <Text style={ls.emptyTitle}>No Configured Hospitals</Text>
              <Text style={ls.emptySub}>
                {search ? 'No results for your search.' : 'Go back and configure a hospital boundary to see it here.'}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const ls = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },

  header: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: PRIMARY_DK,
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 16, paddingHorizontal: 16, gap: 12,
  },
  backBtn:     { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  backArrow:   { color: TEXT1, fontSize: 24, fontWeight: '700', lineHeight: 28, marginTop: -2 },
  headerMid:   { flex: 1 },
  headerTitle: { color: TEXT1, fontSize: 17, fontWeight: '800' },
  headerSub:   { color: 'rgba(255,255,255,0.65)', fontSize: 11, marginTop: 2 },
  refreshBtn:  { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  refreshIcon: { color: TEXT1, fontSize: 18, fontWeight: '700' },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: SURFACE, borderBottomWidth: 1, borderBottomColor: BORDER,
    paddingHorizontal: 16, paddingVertical: 10, gap: 10,
  },
  searchIconTxt: { fontSize: 16 },
  searchInput:   { flex: 1, color: TEXT1, fontSize: 14, height: 36 },
  searchClear:   { color: TEXT3, fontSize: 14, fontWeight: '700' },

  listContent: { padding: 14, paddingBottom: 40 },

  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  loadingTxt:  { color: TEXT2, fontSize: 13 },

  emptyWrap:  { alignItems: 'center', paddingTop: 60, paddingHorizontal: 24 },
  emptyIcon:  { fontSize: 56, marginBottom: 16 },
  emptyTitle: { color: TEXT1, fontSize: 18, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  emptySub:   { color: TEXT2, fontSize: 13, textAlign: 'center', lineHeight: 20 },
});
