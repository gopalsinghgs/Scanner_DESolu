/**
 * DrawPolygonScreen.js  —  Step 4
 *
 * "Tap on Map to Draw Polygon"
 *
 * Props
 *   hospital   — { id, name }
 *   center     — { lat, lon }  (from MapSearchScreen)
 *   onSave(coords)
 *   onBack()
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

import { POLY_MAX, POLY_MIN, validatePolygon } from '../services/PolygonService';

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
//  Leaflet map HTML — OpenStreetMap tiles, dark background, tap adds blue dots
// ─────────────────────────────────────────────────────────────────────────────
const mapHTML = (lat, lon) => `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body,#map{width:100%;height:100%;background:#0C0F1E}
.leaflet-control-zoom{display:none}
.leaflet-control-attribution{font-size:8px!important;background:rgba(0,0,0,.45)!important;color:#A0AABF!important}
.dot{
  width:16px;height:16px;border-radius:50%;
  background:#0A84FF;border:2.5px solid #fff;
  box-shadow:0 0 8px rgba(10,132,255,.9);
}
.dot1{
  width:18px;height:18px;border-radius:50%;
  background:#30D158;border:2.5px solid #fff;
  box-shadow:0 0 8px rgba(48,209,88,.9);
}
</style>
</head>
<body>
<div id="map"></div>
<script>
(function(){
  var map=L.map('map',{center:[${lat},${lon}],zoom:17,zoomControl:false});
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);

  var pts=[], markers=[], poly=null, loop=null;

  function dot(isFirst){
    return L.divIcon({className:'',
      html:'<div class="' + (isFirst ? 'dot1' : 'dot') + '"></div>',
      iconSize: isFirst ? [18,18] : [16,16],
      iconAnchor: isFirst ? [9,9] : [8,8]});
  }

  function redraw(){
    if(poly){map.removeLayer(poly);poly=null;}
    if(loop){map.removeLayer(loop);loop=null;}
    if(pts.length<2){return;}
    poly=L.polyline(pts,{color:'#0A84FF',weight:2.5,opacity:0.9}).addTo(map);
    if(pts.length>=${POLY_MIN}){
      var closed=pts.concat([pts[0]]);
      loop=L.polygon(closed,{color:'#30D158',weight:2.5,
        fillColor:'#0A84FF',fillOpacity:0.3,dashArray:'8 5'}).addTo(map);
    }
  }

  function post(t,p){if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({type:t},p||{})));}}

  map.on('click',function(e){
    post('tap',{lat:e.latlng.lat,lon:e.latlng.lng});
  });

  window.mc=function(json){
    try{
      var c=typeof json==='string'?JSON.parse(json):json;
      if(c.action==='add'){
        pts.push([c.lat,c.lon]);
        var m=L.marker([c.lat,c.lon],{icon:dot(pts.length===1),zIndexOffset:600}).addTo(map);
        markers.push(m);
        redraw();
      }
      else if(c.action==='undo'){
        if(!pts.length){return;}
        pts.pop();
        var last=markers.pop();
        if(last){map.removeLayer(last);}
        if(markers.length===1){
          map.removeLayer(markers[0]);
          var ll=pts[0];
          markers[0]=L.marker(ll,{icon:dot(true),zIndexOffset:600}).addTo(map);
        }
        redraw();
      }
      else if(c.action==='clear'){
        pts=[]; markers.forEach(function(m){map.removeLayer(m);}); markers=[];
        redraw();
      }
      else if(c.action==='restore'){
        pts=[]; markers.forEach(function(m){map.removeLayer(m);}); markers=[];
        (c.pts||[]).forEach(function(p,i){
          pts.push([p[0],p[1]]);
          var m=L.marker([p[0],p[1]],{icon:dot(i===0),zIndexOffset:600}).addTo(map);
          markers.push(m);
        });
        redraw();
      }
    }catch(e){}
  };

  map.whenReady(function(){post('ready',{});});
})();
</script>
</body>
</html>`;

// ─────────────────────────────────────────────────────────────────────────────
//  Toast — redesigned with colored left border
// ─────────────────────────────────────────────────────────────────────────────
function Toast({ msg, type }) {
  const op = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    if (!msg) { return; }
    Animated.parallel([
      Animated.timing(op, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start();
    const t = setTimeout(() => {
      Animated.parallel([
        Animated.timing(op, { toValue: 0, duration: 300, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 16, duration: 300, useNativeDriver: true }),
      ]).start();
    }, 2000);
    return () => clearTimeout(t);
  }, [msg, op, translateY]);

  if (!msg) { return null; }
  const isWarning = type === 'warning';
  return (
    <Animated.View style={[ts.wrap, { opacity: op, transform: [{ translateY }] }]}>
      <View style={[ts.leftBar, isWarning ? ts.leftBarWarn : ts.leftBarSuccess]} />
      <Text style={ts.icon}>{isWarning ? '⚠' : '✓'}</Text>
      <Text style={ts.txt}>{msg}</Text>
    </Animated.View>
  );
}
const ts = StyleSheet.create({
  wrap: {
    position: 'absolute',
    bottom: 92,
    alignSelf: 'center',
    zIndex: 50,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1C2033',
    borderRadius: 14,
    paddingLeft: 0,
    paddingRight: 16,
    paddingVertical: 12,
    maxWidth: 300,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#2A2F4A',
  },
  leftBar:        { width: 4, alignSelf: 'stretch', marginRight: 12, borderRadius: 2 },
  leftBarWarn:    { backgroundColor: '#FF9F0A' },
  leftBarSuccess: { backgroundColor: '#30D158' },
  icon: { fontSize: 14, marginRight: 8 },
  txt:  { color: '#FFFFFF', fontSize: 13, fontWeight: '600', flex: 1 },
});

// ─────────────────────────────────────────────────────────────────────────────
export default function DrawPolygonScreen({ hospital, center, onSave, onBack }) {
  const wvRef   = useRef(null);
  const [ready, setReady]   = useState(false);
  const [coords, setCoords] = useState([]);
  const [toast,  setToast]  = useState({ msg: '', type: 'warning' });

  const showToast = useCallback((msg, type = 'warning') => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg: '', type: 'warning' }), 2800);
  }, []);

  const cmd = useCallback(obj => {
    wvRef.current?.injectJavaScript(
      `window.mc(${JSON.stringify(JSON.stringify(obj))});true;`,
    );
  }, []);

  const handleMsg = useCallback(e => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready') { setReady(true); }
      if (m.type === 'tap') {
        setCoords(prev => {
          if (prev.length >= POLY_MAX) {
            showToast(`Maximum ${POLY_MAX} coordinates reached`, 'warning');
            return prev;
          }
          const next = [...prev, [m.lat, m.lon]];
          cmd({ action: 'add', lat: m.lat, lon: m.lon });
          return next;
        });
      }
    } catch {}
  }, [cmd, showToast]);

  const undo = useCallback(() => {
    if (!coords.length) { return; }
    setCoords(prev => { const n = prev.slice(0, -1); cmd({ action: 'undo' }); return n; });
  }, [coords, cmd]);

  const clear = useCallback(() => {
    setCoords([]);
    cmd({ action: 'clear' });
    showToast('All points cleared', 'warning');
  }, [cmd, showToast]);

  const savePolygon = useCallback(() => {
    const v = validatePolygon(coords);
    if (!v.ok) { showToast(v.message, 'warning'); return; }
    if (onSave) { onSave(coords); }
  }, [coords, onSave, showToast]);

  const count   = coords.length;
  const pct     = Math.min(100, (count / POLY_MAX) * 100);
  const tooFew  = count < POLY_MIN;
  const verdict = validatePolygon(coords);
  const canSave = count >= POLY_MIN && verdict.ok;

  // Progress bar color: red < min, yellow approaching max, green = ready
  let barColor = DANGER;
  if (count >= POLY_MIN && count < POLY_MAX * 0.7) { barColor = ACCENT; }
  else if (count >= POLY_MIN) { barColor = ACCENT; }
  if (count < POLY_MIN && count > 0) { barColor = '#FF9F0A'; }
  if (canSave) { barColor = ACCENT; }

  const statusMsg = count === 0
    ? 'Tap the map to add boundary points'
    : tooFew
      ? `Add ${POLY_MIN - count} more point${POLY_MIN - count === 1 ? '' : 's'} to unlock save`
      : canSave
        ? '✓ Polygon ready'
        : verdict.message || 'Keep adding points';

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="#070A17" />

      {/* ── Header ── */}
      <View style={s.header}>
        <TouchableOpacity onPress={onBack} style={s.backBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.backArrow}>‹</Text>
        </TouchableOpacity>
        <View style={s.headerMid}>
          <Text style={s.headerTitle}>Draw Hospital Boundary</Text>
          <Text style={s.headerSub} numberOfLines={1}>{hospital?.name}</Text>
        </View>
        <TouchableOpacity onPress={clear} style={s.trashBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.trashTxt}>🗑</Text>
        </TouchableOpacity>
      </View>

      {/* ── Counter area ── */}
      <View style={s.counterArea}>
        <View style={s.counterTopRow}>
          {/* large counter badge — shows "count / 30 coordinates selected" matching blueprint */}
          <View style={[s.ptsBadge, canSave && s.ptsBadgeReady]}>
            <Text style={[s.ptsBadgeNum, canSave && s.ptsBadgeNumReady]}>{count}</Text>
            <Text style={[s.ptsBadgeLabel, canSave && s.ptsBadgeLabelReady]}>pts</Text>
          </View>

          {/* status text */}
          <View style={s.statusWrap}>
            {/* Blueprint label: "10 / 30 coordinates selected" */}
            <Text style={s.coordCountLabel}>{count} / {POLY_MAX} coordinates selected</Text>
            <Text style={[s.statusTxt, canSave && s.statusTxtReady]}>{statusMsg}</Text>
          </View>
        </View>

        {/* progress bar track */}
        <View style={s.progRow}>
          <Text style={s.progLabel}>{POLY_MIN}</Text>
          <View style={s.progTrack}>
            {/* min marker line */}
            <View style={[s.progMinMark, { left: `${(POLY_MIN / POLY_MAX) * 100}%` }]} />
            <View style={[s.progFill, { width: `${pct}%`, backgroundColor: barColor }]} />
          </View>
          <Text style={s.progLabel}>{POLY_MAX}</Text>
        </View>
      </View>

      {/* ── Map (edge-to-edge) ── */}
      <View style={s.mapWrap}>
        <WebView
          ref={wvRef}
          style={s.map}
          source={{ html: mapHTML(center?.lat ?? 28.59, center?.lon ?? 77.20) }}
          originWhitelist={['*']}
          javaScriptEnabled
          onMessage={handleMsg}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          renderToHardwareTextureAndroid
          androidLayerType="hardware"
        />
        {!ready && (
          <View style={s.mapLoader}>
            <Text style={s.mapLoaderTxt}>Loading map…</Text>
          </View>
        )}
      </View>

      <Toast msg={toast.msg} type={toast.type} />

      {/* ── Bottom toolbar ── */}
      <View style={s.bar}>
        {/* Undo */}
        <TouchableOpacity
          style={[s.undoBtn, !count && s.btnDisabled]}
          onPress={undo}
          disabled={!count}
          activeOpacity={0.8}>
          <Text style={s.undoIcon}>←</Text>
          <Text style={s.undoTxt}>Undo</Text>
        </TouchableOpacity>

        {/* Clear */}
        <TouchableOpacity
          style={[s.clearBtn, !count && s.btnDisabled]}
          onPress={clear}
          disabled={!count}
          activeOpacity={0.8}>
          <Text style={s.clearIcon}>🗑</Text>
        </TouchableOpacity>

        {/* Save */}
        <TouchableOpacity
          style={[s.saveBtn, !canSave && s.saveBtnDisabled]}
          onPress={savePolygon}
          disabled={!canSave}
          activeOpacity={0.84}>
          <Text style={[s.saveTxt, !canSave && s.saveTxtDisabled]}>Save Polygon</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },

  // Header
  header: {
    backgroundColor: '#070A17',
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 14,
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: BORDER,
  },
  backArrow:   { color: TEXT1, fontSize: 22, fontWeight: '700', lineHeight: 26 },
  headerMid:   { flex: 1 },
  headerTitle: { color: TEXT1, fontSize: 16, fontWeight: '800' },
  headerSub:   { color: 'rgba(255,255,255,0.55)', fontSize: 11, marginTop: 2 },
  trashBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,69,58,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,69,58,0.3)',
  },
  trashTxt: { fontSize: 16 },

  // Counter area
  counterArea: {
    backgroundColor: SURFACE,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  counterTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ptsBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: 'rgba(10,132,255,0.15)',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(10,132,255,0.4)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    gap: 3,
    minWidth: 72,
    justifyContent: 'center',
  },
  ptsBadgeReady: {
    backgroundColor: 'rgba(48,209,88,0.15)',
    borderColor: 'rgba(48,209,88,0.5)',
  },
  ptsBadgeNum: {
    color: PRIMARY,
    fontSize: 22,
    fontWeight: '900',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  ptsBadgeNumReady: { color: ACCENT },
  ptsBadgeLabel: {
    color: TEXT2,
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 2,
  },
  ptsBadgeLabelReady: { color: ACCENT },
  statusWrap: { flex: 1 },
  statusTxt: { color: TEXT2, fontSize: 13, lineHeight: 18 },
  statusTxtReady: { color: ACCENT, fontWeight: '700' },
  coordCountLabel: { color: TEXT1, fontSize: 12, fontWeight: '700', marginBottom: 3 },

  // Progress bar
  progRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progLabel: { color: TEXT3, fontSize: 10, fontWeight: '700', width: 22, textAlign: 'center' },
  progTrack: {
    flex: 1,
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progMinMark: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    zIndex: 2,
  },
  progFill: {
    height: '100%',
    borderRadius: 3,
    minWidth: 4,
  },

  // Map
  mapWrap: { flex: 1 },
  map:     { flex: 1 },
  mapLoader: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapLoaderTxt: { color: TEXT2, fontSize: 13 },

  // Bottom toolbar
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    padding: 12,
    paddingBottom: Platform.OS === 'ios' ? 32 : 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: SURFACE2,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    borderWidth: 1,
    borderColor: BORDER,
  },
  undoIcon: { color: TEXT1, fontSize: 16 },
  undoTxt:  { color: TEXT1, fontSize: 13, fontWeight: '700' },
  clearBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(255,69,58,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,69,58,0.35)',
  },
  clearIcon: { fontSize: 18 },
  saveBtn: {
    flex: 1,
    backgroundColor: PRIMARY,
    borderRadius: 14,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: PRIMARY,
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 6,
  },
  saveBtnDisabled: {
    backgroundColor: SURFACE2,
    shadowOpacity: 0,
    elevation: 0,
    borderWidth: 1,
    borderColor: BORDER,
  },
  saveTxt: { color: TEXT1, fontSize: 14, fontWeight: '800' },
  saveTxtDisabled: { color: TEXT3 },
  btnDisabled: { opacity: 0.35 },
});
