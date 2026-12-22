/**
 * ReviewPolygonScreen.js  —  Step 5
 *
 * "Review Polygon & Save"
 *
 * Props
 *   hospital   — { id, name }
 *   coords     — [[lat,lon], ...] from DrawPolygonScreen
 *   onSave(geoJSON)
 *   onEdit()
 *   onBack()
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

import { buildGeoJSON, savePolygon } from '../services/PolygonService';

// ─── Design tokens ────────────────────────────────────────────────────────────
const PRIMARY    = '#0A84FF';
const PRIMARY_DK = '#005EC4';
const ACCENT     = '#30D158';
const DANGER     = '#FF453A';
const BG         = '#0C0F1E';
const SURFACE    = '#131729';
const SURFACE2   = '#1C2033';
const BORDER     = '#2A2F4A';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#A0AABF';
const TEXT3      = '#4A5168';

// ─────────────────────────────────────────────────────────────────────────────
//  Reverse-geocoding helper
// ─────────────────────────────────────────────────────────────────────────────
async function reverseGeocode(lat, lon) {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
      { headers: { 'User-Agent': 'DreamSolAdmin/1.0', 'Accept-Language': 'en' } },
    );
    const d = await r.json();
    return d?.display_name || null;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Leaflet review map — OpenStreetMap tiles, Google-Maps-style UI
//  Key fixes:
//  • Centroid computed from pts array → map starts at the right place
//  • fitBounds called AFTER tiles load (map.on('load')) + retried once more
//    after a 400ms delay so the WebView has fully rendered
//  • Zoom controls hidden, attribution minimal
//  • Blue polygon fill + green stroke, numbered vertex dots
//  • Satellite/Street layer toggle button built into the map
// ─────────────────────────────────────────────────────────────────────────────
const reviewHTML = (coordsJSON) => `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body,#map{width:100%;height:100%;background:#0d1117}

  /* hide default zoom + attribution */
  .leaflet-control-zoom{display:none!important}
  .leaflet-control-attribution{
    font-size:7px!important;
    background:rgba(0,0,0,0.5)!important;
    color:#888!important;
    padding:2px 5px!important;
    border-radius:4px 0 0 0!important;
  }

  /* Numbered vertex dot */
  .vdot{
    width:20px;height:20px;border-radius:50%;
    background:#0A84FF;
    border:2.5px solid #fff;
    box-shadow:0 0 8px rgba(10,132,255,0.9),0 2px 4px rgba(0,0,0,0.5);
    display:flex;align-items:center;justify-content:center;
    font-size:8px;font-weight:900;color:#fff;
    font-family:-apple-system,Roboto,Arial,sans-serif;
  }
  .vdot.first{
    background:#30D158;
    box-shadow:0 0 10px rgba(48,209,88,0.9),0 2px 4px rgba(0,0,0,0.5);
  }

  /* Layer toggle button — top-right corner */
  .layer-btn{
    position:absolute;top:10px;right:10px;z-index:1000;
    background:rgba(19,23,41,0.92);
    border:1px solid rgba(42,47,74,0.9);
    border-radius:10px;
    padding:7px 12px;
    color:#A0AABF;
    font-size:11px;font-weight:700;
    font-family:-apple-system,Roboto,Arial,sans-serif;
    cursor:pointer;
    box-shadow:0 2px 8px rgba(0,0,0,0.5);
    display:flex;align-items:center;gap:5px;
  }

  /* GPS-style re-center button — top-left */
  .fit-btn{
    position:absolute;top:10px;left:10px;z-index:1000;
    background:rgba(10,132,255,0.9);
    border:none;border-radius:10px;
    padding:7px 11px;
    color:#fff;font-size:11px;font-weight:700;
    font-family:-apple-system,Roboto,Arial,sans-serif;
    cursor:pointer;
    box-shadow:0 2px 8px rgba(10,132,255,0.5);
  }

  /* Leaflet popup override */
  .leaflet-popup-content-wrapper{
    background:rgba(19,23,41,0.97)!important;
    border:1px solid rgba(42,47,74,0.9)!important;
    border-radius:10px!important;
    box-shadow:0 4px 16px rgba(0,0,0,0.6)!important;
  }
  .leaflet-popup-content{color:#fff!important;font-size:12px!important;margin:8px 12px!important}
  .leaflet-popup-tip-container{display:none}
  .leaflet-popup-close-button{color:#A0AABF!important;font-size:16px!important;top:4px!important;right:6px!important}
</style>
</head>
<body>
<div id="map"></div>
<button class="fit-btn" onclick="fitAll()">⊞ Fit</button>
<button class="layer-btn" id="layerBtn" onclick="toggleLayer()">🛰 Satellite</button>

<script>
(function(){
  var pts = ${coordsJSON};
  if(!pts || !pts.length){ return; }

  /* ── Compute centroid so the map starts centred on the polygon ── */
  var sumLat=0, sumLon=0;
  pts.forEach(function(p){ sumLat+=p[0]; sumLon+=p[1]; });
  var centLat = sumLat/pts.length;
  var centLon = sumLon/pts.length;

  /* ── Map init — start centred on the polygon centroid ── */
  var map = L.map('map', {
    center: [centLat, centLon],
    zoom: 15,
    zoomControl: false,
    attributionControl: true,
    tapTolerance: 10
  });

  /* ── Tile layers ── */
  var street = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxZoom: 19, attribution: '© OpenStreetMap contributors' }
  );
  var satellite = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, attribution: 'Tiles © Esri' }
  );
  street.addTo(map);
  var isSat = false;

  window.toggleLayer = function(){
    if(isSat){ map.removeLayer(satellite); map.addLayer(street); document.getElementById('layerBtn').textContent='🛰 Satellite'; }
    else      { map.removeLayer(street);    map.addLayer(satellite); document.getElementById('layerBtn').textContent='🗺 Street'; }
    isSat = !isSat;
  };

  /* ── Draw polygon ── */
  var closed = pts.concat([pts[0]]);
  L.polygon(closed, {
    color: '#30D158',
    weight: 2.5,
    fillColor: '#0A84FF',
    fillOpacity: 0.25,
    dashArray: null
  }).addTo(map);

  /* ── Numbered vertex dots ── */
  pts.forEach(function(p, i){
    var isFirst = (i === 0);
    var icon = L.divIcon({
      className: '',
      html: '<div class="vdot' + (isFirst?' first':'') + '">' + (i+1) + '</div>',
      iconSize: [20,20],
      iconAnchor: [10,10]
    });
    L.marker(p, { icon: icon, zIndexOffset: 500 })
      .bindPopup('<b>Point ' + (i+1) + '</b><br/>' + p[0].toFixed(6) + ', ' + p[1].toFixed(6))
      .addTo(map);
  });

  /* ── fitBounds — called immediately AND after tiles load ── */
  var bounds = L.latLngBounds(pts).pad(0.18);

  function fitAll(){
    map.fitBounds(bounds, { animate: true, maxZoom: 18, padding: [20,20] });
  }
  window.fitAll = fitAll;

  /* Fit on ready */
  map.whenReady(function(){
    fitAll();
    /* Retry after a short delay to handle WebView render timing */
    setTimeout(fitAll, 350);
    setTimeout(fitAll, 900);
  });

  /* Also fit once street tiles start loading */
  street.on('loading', function(){ setTimeout(fitAll, 200); });

  /* ── flyTo from native side (coordinate row tap) ── */
  window.flyTo = function(json){
    try{
      var c = typeof json === 'string' ? JSON.parse(json) : json;
      map.setView([c.lat, c.lon], 18, { animate: true, duration: 0.8 });
    }catch(e){}
  };

})();
</script>
</body>
</html>`;

// ─────────────────────────────────────────────────────────────────────────────
//  Skeleton shimmer — animated gray rectangle placeholder
// ─────────────────────────────────────────────────────────────────────────────
function Skeleton({ width = '100%', height = 14, style }) {
  const anim = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);
  return (
    <Animated.View
      style={[
        { width, height, borderRadius: 6, backgroundColor: SURFACE2, opacity: anim },
        style,
      ]}
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Coordinate row — timeline style with numbered badge
// ─────────────────────────────────────────────────────────────────────────────
function CoordRow({ index, point, address, loading, isLast, onFlyTo }) {
  return (
    <View style={cs.row}>
      {/* timeline spine */}
      <View style={cs.spine}>
        <View style={cs.badge}>
          <Text style={cs.badgeTxt}>{index + 1}</Text>
        </View>
        {!isLast && <View style={cs.line} />}
      </View>
      {/* content */}
      <TouchableOpacity
        style={cs.content}
        onPress={() => onFlyTo(point[0], point[1])}
        activeOpacity={0.75}>
        <Text style={cs.coord}>
          {point[0].toFixed(6)},  {point[1].toFixed(6)}
        </Text>
        {loading ? (
          <View style={cs.skeletonWrap}>
            <Skeleton width="92%" height={12} style={{ marginTop: 6 }} />
            <Skeleton width="68%" height={12} style={{ marginTop: 4 }} />
          </View>
        ) : address ? (
          <Text style={cs.addr} numberOfLines={2}>{address}</Text>
        ) : null}
      </TouchableOpacity>
    </View>
  );
}
const cs = StyleSheet.create({
  row:      { flexDirection: 'row', paddingLeft: 16, paddingRight: 14, minHeight: 56 },
  spine:    { width: 32, alignItems: 'center' },
  badge:    {
    width: 26, height: 26, borderRadius: 8,
    backgroundColor: 'rgba(10,132,255,0.2)',
    borderWidth: 1, borderColor: 'rgba(10,132,255,0.5)',
    alignItems: 'center', justifyContent: 'center',
    zIndex: 2,
  },
  badgeTxt: { color: PRIMARY, fontSize: 10, fontWeight: '900' },
  line:     {
    width: 1.5, flex: 1, marginTop: 2,
    backgroundColor: BORDER,
    borderStyle: 'dotted',
  },
  content:  { flex: 1, paddingLeft: 12, paddingBottom: 18, paddingTop: 2 },
  coord:    {
    color: TEXT1, fontSize: 12, fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    letterSpacing: 0.3,
  },
  addr:     { color: TEXT2, fontSize: 11, marginTop: 4, lineHeight: 16 },
  skeletonWrap: {},
});

// ─────────────────────────────────────────────────────────────────────────────
//  GeoJSON accordion with animated chevron
// ─────────────────────────────────────────────────────────────────────────────
function GeoJSONAccordion({ jsonStr }) {
  const [open, setOpen] = useState(false);
  const rot = useRef(new Animated.Value(0)).current;

  const toggle = useCallback(() => {
    const toVal = open ? 0 : 1;
    setOpen(v => !v);
    Animated.timing(rot, { toValue: toVal, duration: 220, useNativeDriver: true }).start();
  }, [open, rot]);

  const chevronRot = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });

  // very simple JSON syntax tinting
  const tinted = jsonStr
    .replace(/"([^"]+)":/g, '<K>"$1"</K>:')
    .replace(/: "([^"]+)"/g, ': <S>"$1"</S>')
    .replace(/: ([\d.-]+)/g, ': <N>$1</N>')
    .replace(/: (true|false|null)/g, ': <B>$1</B>');

  return (
    <View style={ac.wrap}>
      <TouchableOpacity style={ac.header} onPress={toggle} activeOpacity={0.8}>
        <View style={ac.headerLeft}>
          <Text style={ac.headerIcon}>📄</Text>
          <Text style={ac.headerTxt}>GeoJSON Preview</Text>
        </View>
        <Animated.Text style={[ac.chev, { transform: [{ rotate: chevronRot }] }]}>▾</Animated.Text>
      </TouchableOpacity>
      {open && (
        <View style={ac.body}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Text style={ac.code} selectable>
              {jsonStr.split('\n').map((line, i) => {
                // key coloring
                const keyMatch  = line.match(/^(\s*)"([^"]+)":/);
                const strMatch  = line.match(/:\s*"([^"]+)"/);
                const numMatch  = line.match(/:\s*([\d.-]+)/);
                const boolMatch = line.match(/:\s*(true|false|null)/);
                if (keyMatch) {
                  const indent = keyMatch[1];
                  const rest   = line.slice(indent.length);
                  return (
                    <Text key={i}>
                      <Text style={ac.cIndent}>{indent}</Text>
                      {rest.split(/"([^"]+)":/).map((seg, si) =>
                        si % 2 === 1
                          ? <Text key={si} style={ac.cKey}>"{seg}":</Text>
                          : <Text key={si} style={ac.cDefault}>{seg}</Text>,
                      )}
                      {'\n'}
                    </Text>
                  );
                }
                return <Text key={i} style={ac.cDefault}>{line}{'\n'}</Text>;
              })}
            </Text>
          </ScrollView>
        </View>
      )}
    </View>
  );
}
const ac = StyleSheet.create({
  wrap: { marginHorizontal: 14, marginBottom: 10, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: BORDER },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: SURFACE, paddingHorizontal: 14, paddingVertical: 13,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerIcon: { fontSize: 15 },
  headerTxt:  { color: PRIMARY, fontSize: 13, fontWeight: '800' },
  chev:       { color: TEXT2, fontSize: 16, fontWeight: '800' },
  body:       { backgroundColor: '#070A17', padding: 12 },
  code:       { fontSize: 10, lineHeight: 17, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  cDefault:   { color: TEXT2 },
  cKey:       { color: '#7EC8FF' },
  cIndent:    { color: 'transparent' },
  cStr:       { color: '#98C379' },
  cNum:       { color: '#D19A66' },
});

// ─────────────────────────────────────────────────────────────────────────────
export default function ReviewPolygonScreen({ hospital, coords, onSave, onEdit, onBack }) {
  const wvRef      = useRef(null);
  const [saving,   setSaving]   = useState(false);
  const [addresses, setAddresses] = useState(
    () => (coords || []).map(() => ({ text: null, loading: true })),
  );

  const geoJSON = buildGeoJSON(hospital?.id, hospital?.name, coords || []);
  const jsonStr = JSON.stringify(geoJSON, null, 2);
  const ptCount = coords?.length ?? 0;

  // Lazy address loading with rate-limit delay
  useEffect(() => {
    if (!coords?.length) { return; }
    let cancelled = false;

    async function fetchAll() {
      for (let i = 0; i < coords.length; i++) {
        if (cancelled) { break; }
        const [lat, lon] = coords[i];
        const text = await reverseGeocode(lat, lon);
        if (!cancelled) {
          setAddresses(prev => {
            const next = [...prev];
            next[i] = { text, loading: false };
            return next;
          });
        }
        await new Promise(r => setTimeout(r, 1100));
      }
    }

    fetchAll();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(coords)]);

  const flyTo = useCallback((lat, lon) => {
    wvRef.current?.injectJavaScript(
      `window.flyTo(${JSON.stringify(JSON.stringify({ lat, lon }))});true;`,
    );
  }, []);

  const doSave = useCallback(async () => {
    setSaving(true);
    const ok = await savePolygon(geoJSON);
    setSaving(false);
    if (ok && onSave) { onSave(geoJSON); }
  }, [geoJSON, onSave]);

  const allLoaded = addresses.every(a => !a.loading);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={PRIMARY_DK} />

      {/* ── Header ── */}
      <View style={s.header}>
        <View style={s.headerAccent} />
        <TouchableOpacity onPress={onBack} style={s.backBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.backArrow}>‹</Text>
        </TouchableOpacity>
        <View style={s.headerText}>
          <Text style={s.headerTitle}>Review Boundary</Text>
          <Text style={s.headerSub} numberOfLines={1}>{hospital?.name}</Text>
        </View>
        {/* address loading indicator */}
        {!allLoaded && (
          <View style={s.addrLoadBadge}>
            <ActivityIndicator color={TEXT2} size="small" />
            <Text style={s.addrLoadTxt}>Loading addresses…</Text>
          </View>
        )}
      </View>

      <ScrollView contentContainerStyle={s.scroll}>

        {/* ── Map card ── */}
        <View style={s.mapCard}>
          <WebView
            ref={wvRef}
            style={s.map}
            source={{ html: reviewHTML(JSON.stringify(coords || [])) }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            scrollEnabled={false}
            bounces={false}
            overScrollMode="never"
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            renderToHardwareTextureAndroid
            androidLayerType="hardware"
            onLoadEnd={() => {
              /* Extra fitBounds injection from native side once WebView is ready */
              setTimeout(() => {
                wvRef.current?.injectJavaScript(`
                  if(typeof window.fitAll === 'function'){ window.fitAll(); }
                  true;
                `);
              }, 400);
              setTimeout(() => {
                wvRef.current?.injectJavaScript(`
                  if(typeof window.fitAll === 'function'){ window.fitAll(); }
                  true;
                `);
              }, 1200);
            }}
          />
        </View>

        {/* ── Stats strip ── */}
        <View style={s.statsStrip}>
          {/* chip 1: coord count */}
          <View style={[s.chip, s.chipBlue]}>
            <Text style={s.chipIcon}>📍</Text>
            <Text style={[s.chipTxt, s.chipTxtBlue]}>Coordinates: {ptCount}</Text>
          </View>
          {/* chip 2: hospital name */}
          <View style={[s.chip, s.chipSurface]}>
            <Text style={s.chipTxt} numberOfLines={1}>{hospital?.name}</Text>
          </View>
          {/* chip 3: area status */}
          <View style={[s.chip, s.chipGreen]}>
            <Text style={s.chipIcon}>✓</Text>
            <Text style={[s.chipTxt, s.chipTxtGreen]}>Boundary set</Text>
          </View>
        </View>

        {/* ── GeoJSON accordion ── */}
        <GeoJSONAccordion jsonStr={jsonStr} />

        {/* ── Coordinates timeline ── */}
        <View style={s.listHeader}>
          <Text style={s.listTitle}>COORDINATES ({ptCount})</Text>
          <Text style={s.listHint}>Tap a point to fly to it</Text>
        </View>

        <View style={s.timeline}>
          {(coords || []).map((p, i) => (
            <CoordRow
              key={i}
              index={i}
              point={p}
              address={addresses[i]?.text ?? null}
              loading={addresses[i]?.loading ?? false}
              isLast={i === (coords?.length ?? 0) - 1}
              onFlyTo={flyTo}
            />
          ))}
        </View>

      </ScrollView>

      {/* ── Bottom action bar ── */}
      <View style={s.bar}>
        <TouchableOpacity style={s.editBtn} onPress={onEdit} activeOpacity={0.8}>
          <Text style={s.editTxt}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.saveBtn} onPress={doSave} disabled={saving} activeOpacity={0.84}>
          {saving
            ? <ActivityIndicator color={TEXT1} size="small" />
            : <Text style={s.saveTxt}>Save Boundary</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1, backgroundColor: BG },
  scroll: { paddingBottom: 20 },

  // Header
  header: {
    backgroundColor: PRIMARY_DK,
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 16,
    paddingHorizontal: 16,
    gap: 12,
  },
  headerAccent: {
    position: 'absolute',
    left: 0, top: 0, bottom: 0,
    width: 4,
    backgroundColor: PRIMARY,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center', justifyContent: 'center',
  },
  backArrow:   { color: TEXT1, fontSize: 24, fontWeight: '700', lineHeight: 28, marginTop: -2 },
  headerText:  { flex: 1 },
  headerTitle: { color: TEXT1, fontSize: 17, fontWeight: '800', letterSpacing: 0.2 },
  headerSub:   { color: 'rgba(255,255,255,0.65)', fontSize: 11, marginTop: 2 },
  addrLoadBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  addrLoadTxt: { color: TEXT3, fontSize: 10 },

  // Map card
  mapCard: {
    height: 590,// 290
    marginHorizontal: 12,
    marginTop: 14,
    marginBottom: 10,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: '#0d1117',
  },
  map: { flex: 1 },

  // Stats strip
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 12,
    flexWrap: 'wrap',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 5,
  },
  chipBlue:    { backgroundColor: 'rgba(10,132,255,0.12)', borderColor: 'rgba(10,132,255,0.35)' },
  chipGreen:   { backgroundColor: 'rgba(48,209,88,0.12)', borderColor: 'rgba(48,209,88,0.35)' },
  chipSurface: { flex: 1, backgroundColor: SURFACE, borderColor: BORDER },
  chipIcon:    { fontSize: 13 },
  chipTxt:     { color: TEXT2, fontSize: 11, fontWeight: '700' },
  chipTxtBlue: { color: '#7EC8FF' },
  chipTxtGreen:{ color: ACCENT },

  // Coordinates section
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 10,
    marginTop: 4,
  },
  listTitle: {
    color: TEXT3,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  listHint: { color: TEXT3, fontSize: 10 },

  timeline: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    marginHorizontal: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER,
    paddingTop: 8,
    paddingBottom: 4,
  },

  // Bottom bar
  bar: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    paddingBottom: Platform.OS === 'ios' ? 32 : 14,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    backgroundColor: SURFACE,
  },
  editBtn: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: PRIMARY,
    backgroundColor: 'rgba(10,132,255,0.08)',
  },
  editTxt: { color: '#1565C0', fontSize: 15, fontWeight: '800' },
  saveBtn: {
    flex: 2,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1565C0',
    shadowColor: '#1565C0',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 7,
  },
  saveTxt: { color: TEXT1, fontSize: 15, fontWeight: '800' },
});
