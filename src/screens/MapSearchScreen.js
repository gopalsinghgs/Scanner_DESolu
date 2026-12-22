/**
 * MapSearchScreen.js  —  Step 3
 *
 * "Open Google Maps & Search Location"
 *
 * Props
 *   hospital   — { id, name, code, latitude, longitude }
 *   onConfirm(lat, lon, label)
 *   onBack()
 */

import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Keyboard,
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { HOSPITALS } from './HospitalSelectScreen';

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
//  Leaflet map HTML
// ─────────────────────────────────────────────────────────────────────────────
const buildMapHTML = (initLat, initLon, hospName) => `<!DOCTYPE html>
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
.pin{width:28px;height:36px;position:relative;}
.pin::before{
  content:'';position:absolute;top:0;left:50%;
  width:24px;height:24px;border-radius:50% 50% 50% 0;
  background:#0A84FF;transform:rotate(-45deg) translateX(-3px);
  box-shadow:0 2px 12px rgba(10,132,255,.7);
}
.pin::after{
  content:'';position:absolute;top:7px;left:50%;
  transform:translateX(-50%);width:9px;height:9px;
  border-radius:50%;background:#fff;z-index:2;
}
</style>
</head>
<body>
<div id="map"></div>
<script>
(function(){
  var initLat=${initLat}, initLon=${initLon};
  var map=L.map('map',{center:[initLat,initLon],zoom:16,zoomControl:false});
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);

  var ri=L.divIcon({className:'',html:'<div class="pin"></div>',iconSize:[28,36],iconAnchor:[14,36]});
  var pin=L.marker([initLat,initLon],{icon:ri})
    .bindPopup('${hospName.replace(/'/g,"\\'")}')
    .addTo(map).openPopup();

  function post(t,p){
    if(window.ReactNativeWebView){
      window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({type:t},p||{})));
    }
  }

  map.on('click',function(e){
    var lat=e.latlng.lat, lon=e.latlng.lng;
    if(pin){map.removeLayer(pin);}
    pin=L.marker([lat,lon],{icon:ri}).addTo(map);
    post('pick',{lat:lat,lon:lon});
  });

  window.flyTo=function(json){
    try{
      var c=typeof json==='string'?JSON.parse(json):json;
      if(pin){map.removeLayer(pin);}
      pin=L.marker([c.lat,c.lon],{icon:ri}).bindPopup(c.label||'').addTo(map).openPopup();
      map.setView([c.lat,c.lon],16,{animate:true,duration:0.9});
    }catch(e){}
  };

  map.whenReady(function(){post('ready',{});});
})();
</script>
</body>
</html>`;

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
    return d?.display_name || `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  } catch {
    return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Forward-geocoding helper
// ─────────────────────────────────────────────────────────────────────────────
async function geocode(query) {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1&countrycodes=in`,
      { headers: { 'User-Agent': 'DreamSolAdmin/1.0', 'Accept-Language': 'en' } },
    );
    const data = await r.json();
    if (!data?.length) { return null; }
    return { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon), label: data[0].display_name };
  } catch { return null; }
}

// ─────────────────────────────────────────────────────────────────────────────
export default function MapSearchScreen({ hospital, onConfirm, onBack }) {
  const wvRef   = useRef(null);
  const inputRef = useRef(null);
  const [inputFocused, setInputFocused] = useState(false);

  const initLat = hospital?.latitude  ?? 28.5700;
  const initLon = hospital?.longitude ?? 77.2000;

  const [ready,     setReady]  = useState(false);
  const [query,     setQuery]  = useState(hospital?.name || '');
  const [result,    setResult] = useState({
    lat:   initLat,
    lon:   initLon,
    label: `${hospital?.name || 'Hospital'}, ${hospital?.city || ''}`,
  });
  const [searching, setSrch]  = useState(false);
  const [error,     setError] = useState('');

  // Hospital suggestions dropdown
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const flyToResult = useCallback((lat, lon, label) => {
    wvRef.current?.injectJavaScript(
      `window.flyTo(${JSON.stringify(JSON.stringify({ lat, lon, label }))});true;`,
    );
  }, []);

  // Filter hospitals from master list as suggestions
  const handleQueryChange = useCallback(text => {
    setQuery(text);
    setError('');
    if (text.trim().length >= 2) {
      const q = text.toLowerCase();
      const matches = HOSPITALS.filter(h =>
        h.name.toLowerCase().includes(q) ||
        h.city.toLowerCase().includes(q) ||
        h.code.toLowerCase().includes(q),
      ).slice(0, 5);
      setSuggestions(matches);
      setShowSuggestions(matches.length > 0);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  }, []);

  const pickSuggestion = useCallback(h => {
    setQuery(h.name);
    setShowSuggestions(false);
    Keyboard.dismiss();
    const r = { lat: h.latitude, lon: h.longitude, label: `${h.name}, ${h.city}` };
    setResult(r);
    flyToResult(r.lat, r.lon, r.label);
  }, [flyToResult]);

  const search = useCallback(async () => {
    Keyboard.dismiss();
    setShowSuggestions(false);
    if (!query.trim()) { return; }
    setError(''); setSrch(true);

    // 1. Check master HOSPITALS list first (instant, no network)
    const q = query.trim().toLowerCase();
    const local = HOSPITALS.find(h =>
      h.name.toLowerCase().includes(q) || h.city.toLowerCase().includes(q),
    );
    if (local) {
      setSrch(false);
      const r = { lat: local.latitude, lon: local.longitude, label: `${local.name}, ${local.city}` };
      setResult(r);
      flyToResult(r.lat, r.lon, r.label);
      return;
    }

    // 2. Fall back to Nominatim geocoding
    const r = await geocode(query.trim());
    setSrch(false);
    if (!r) { setError('Location not found. Try a more specific name.'); return; }
    setResult(r);
    flyToResult(r.lat, r.lon, r.label);
  }, [query, flyToResult]);

  const handleMsg = useCallback(async e => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready') { setReady(true); }
      if (m.type === 'pick') {
        setSrch(true);
        const address = await reverseGeocode(m.lat, m.lon);
        setSrch(false);
        setResult({ lat: m.lat, lon: m.lon, label: address });
      }
    } catch {}
  }, []);

  const confirm = useCallback(() => {
    if (!result) { return; }
    if (onConfirm) { onConfirm(result.lat, result.lon, result.label); }
  }, [result, onConfirm]);

  const coordStr = result
    ? `${result.lat.toFixed(6)}°N    ${result.lon.toFixed(6)}°E`
    : '';

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={PRIMARY_DK} />

      {/* ── Header ── */}
      <View style={s.header}>
        {/* left gradient accent strip */}
        <View style={s.headerAccent} />
        <TouchableOpacity onPress={onBack} style={s.backBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.backArrow}>‹</Text>
        </TouchableOpacity>
        <View style={s.headerText}>
          <Text style={s.headerTitle}>Select Location</Text>
          <Text style={s.headerSub} numberOfLines={1}>{hospital?.name}</Text>
        </View>
        {/* subtle hospital code badge */}
        {!!hospital?.code && (
          <View style={s.codeBadge}>
            <Text style={s.codeTxt}>{hospital.code}</Text>
          </View>
        )}
      </View>

      {/* ── Search bar ── */}
      <View style={s.searchOuter}>
        <View style={[s.searchPill, inputFocused && s.searchPillFocused]}>
          <Text style={s.searchIcon}>🔍</Text>
          <TextInput
            ref={inputRef}
            style={s.searchInput}
            value={query}
            onChangeText={handleQueryChange}
            placeholder="Search hospital or location…"
            placeholderTextColor={TEXT3}
            returnKeyType="search"
            onSubmitEditing={search}
            onFocus={() => setInputFocused(true)}
            onBlur={() => { setInputFocused(false); setTimeout(() => setShowSuggestions(false), 150); }}
          />
        </View>
        <TouchableOpacity style={s.searchBtn} onPress={search} activeOpacity={0.82}>
          {searching
            ? <ActivityIndicator color={TEXT1} size="small" />
            : <Text style={s.searchBtnTxt}>Go</Text>}
        </TouchableOpacity>
      </View>

      {/* ── Error banner ── */}
      {!!error && (
        <View style={s.errorBanner}>
          <Text style={s.errorIcon}>⚠</Text>
          <Text style={s.errorTxt}>{error}</Text>
        </View>
      )}

      {/* ── Hospital suggestions dropdown ── */}
      {showSuggestions && (
        <View style={s.suggestionsWrap}>
          {suggestions.map(h => (
            <TouchableOpacity
              key={h.id}
              style={s.suggestionRow}
              onPress={() => pickSuggestion(h)}
              activeOpacity={0.8}>
              <View style={s.suggestionIcon}>
                <Text style={{ fontSize: 14 }}>🏥</Text>
              </View>
              <View style={s.suggestionBody}>
                <Text style={s.suggestionName} numberOfLines={1}>{h.name}</Text>
                <Text style={s.suggestionSub}>{h.city}  ·  {h.code}</Text>
              </View>
              <Text style={s.suggestionArrow}>›</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* ── Map ── */}
      <View style={s.mapCard}>
        <WebView
          ref={wvRef}
          style={s.map}
          source={{ html: buildMapHTML(initLat, initLon, hospital?.name || 'Hospital') }}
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
          <View style={s.mapOverlay}>
            <ActivityIndicator color={PRIMARY} size="large" />
            <Text style={s.mapOverlayTxt}>Loading map…</Text>
          </View>
        )}
      </View>

      {/* ── Coordinate info card ── */}
      {!!result && (
        <View style={s.coordCard}>
          <View style={s.coordLeft}>
            <Text style={s.coordPin}>📍</Text>
          </View>
          <View style={s.coordBody}>
            <Text style={s.coordVal}>{coordStr}</Text>
            <Text style={s.coordAddr} numberOfLines={2}>{result.label}</Text>
          </View>
        </View>
      )}

      {/* ── Continue button ── */}
      <View style={s.footer}>
        <TouchableOpacity
          style={[s.continueBtn, !result && s.continueBtnDisabled]}
          disabled={!result}
          onPress={confirm}
          activeOpacity={0.84}>
          <Text style={s.continueTxt}>Continue  →</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },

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
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: PRIMARY,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrow:   { color: TEXT1, fontSize: 24, fontWeight: '700', lineHeight: 28, marginTop: -2 },
  headerText:  { flex: 1 },
  headerTitle: { color: TEXT1, fontSize: 17, fontWeight: '800', letterSpacing: 0.2 },
  headerSub:   { color: 'rgba(255,255,255,0.65)', fontSize: 11, marginTop: 2 },
  codeBadge:   {
    backgroundColor: 'rgba(10,132,255,0.25)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(10,132,255,0.5)',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  codeTxt: { color: '#7EC8FF', fontSize: 11, fontWeight: '700' },

  // Search bar
  searchOuter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginTop: 14,
    marginBottom: 10,
    gap: 8,
  },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: BORDER,
    paddingLeft: 14,
    paddingRight: 6,
    height: 48,
  },
  searchPillFocused: {
    borderColor: PRIMARY,
    shadowColor: PRIMARY,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  searchIcon:  { fontSize: 16, marginRight: 8 },
  searchInput: {
    flex: 1,
    color: TEXT1,
    fontSize: 14,
    paddingVertical: 0,
    height: 48,
  },
  searchBtn: {
    backgroundColor: PRIMARY,
    borderRadius: 14,
    paddingHorizontal: 18,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: PRIMARY,
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 5,
  },
  searchBtnTxt: { color: TEXT1, fontSize: 14, fontWeight: '800' },

  // Error banner
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,69,58,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,69,58,0.4)',
    borderRadius: 10,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  errorIcon: { fontSize: 14, color: DANGER },
  errorTxt:  { color: DANGER, fontSize: 12, flex: 1 },

  // Map
  mapCard: {
    flex: 1,
    marginHorizontal: 14,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: SURFACE,
  },
  map: { flex: 1 },
  mapOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(12,15,30,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  mapOverlayTxt: { color: TEXT2, fontSize: 13, marginTop: 4 },

  // Coord card
  coordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    marginHorizontal: 14,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  coordLeft: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(10,132,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(10,132,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coordPin: { fontSize: 18 },
  coordBody: { flex: 1 },
  coordVal: {
    color: TEXT1,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    letterSpacing: 0.5,
  },
  coordAddr: { color: TEXT2, fontSize: 11, marginTop: 3, lineHeight: 16 },

  // Suggestions dropdown
  suggestionsWrap: {
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    marginHorizontal: 14,
    marginTop: -4,
    marginBottom: 8,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
    zIndex: 100,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    gap: 12,
  },
  suggestionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(10,132,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(10,132,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestionBody:  { flex: 1 },
  suggestionName:  { color: TEXT1, fontSize: 13, fontWeight: '700' },
  suggestionSub:   { color: TEXT3, fontSize: 11, marginTop: 2 },
  suggestionArrow: { color: TEXT3, fontSize: 20 },

  // Footer
  footer: {
    padding: 14,
    paddingBottom: Platform.OS === 'ios' ? 32 : 14,
  },
  continueBtn: {
    backgroundColor: PRIMARY,
    borderRadius: 16,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: PRIMARY,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  continueBtnDisabled: { opacity: 0.38 },
  continueTxt: { color: TEXT1, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },
});
