/**
 * UnitSelectScreen.js
 *
 * MAX Hospital – Patient Delight & Helpdesk Management  |  DreamSol
 *
 * Premium redesign: glassmorphism dropdowns, animated chips,
 * map card with LIVE PREVIEW badge, pill verdict, stacked CTA.
 *
 * ALL LOGIC PRESERVED — only UI / styles replaced.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

import {
  ROLES,
  loadUnits,
  saveAccess,
  validateSelection,
} from '../services/UnitService';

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

// Single unit access — exactly one branch may be selected.
const ACCESS_ROLE = ROLES.MANAGEMENT;

// ─────────────────────────────────────────────────────────────────────────────
//  Leaflet preview map  (unchanged HTML logic)
// ─────────────────────────────────────────────────────────────────────────────
const PREVIEW_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body,#map{width:100%;height:100%;background:#0C0F1E}
  .leaflet-control-attribution{font-size:8px !important;background:rgba(255,255,255,.5)!important}
  .leaflet-control-zoom{display:none}
  .pin{position:relative;width:34px;height:44px}
  .pinbody{
    width:26px;height:26px;
    border-radius:50% 50% 50% 0;
    background:#0A84FF;
    transform:rotate(-45deg);
    position:absolute;top:0;left:4px;
    box-shadow:0 2px 6px rgba(0,0,0,.45);
  }
  .pinbody::after{
    content:'';position:absolute;
    top:50%;left:50%;
    width:9px;height:9px;border-radius:50%;
    background:#fff;
    transform:translate(-50%,-50%);
  }
  .pn{position:absolute;top:-7px;left:18px;min-width:16px;text-align:center;
      background:#0A84FF;color:#fff;font-size:9px;font-weight:800;border-radius:8px;
      padding:0 4px;border:1.5px solid #fff;z-index:2}
  .lbl{background:rgba(12,15,30,.85);color:#fff;font-size:9px;padding:2px 5px;
      border-radius:4px;white-space:nowrap;border:1px solid rgba(255,255,255,.25)}
</style>
</head>
<body>
<div id="map"></div>
<script>
(function(){
  var map = L.map('map', {
    center: [28.5900, 77.2000], zoom: 9,
    zoomControl: false, attributionControl: true
  });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18, attribution: '© OpenStreetMap'
  }).addTo(map);

  var layers = [];

  function icon(n) {
    return L.divIcon({
      className: '',
      html: '<div class="pin"><div class="pinbody"></div><div class="pn">' + n + '</div></div>',
      iconSize: [34, 44], iconAnchor: [17, 40]
    });
  }

  window.pu = function(json) {
    try {
      var c = typeof json === 'string' ? JSON.parse(json) : json;
      layers.forEach(function(l){ map.removeLayer(l); });
      layers = [];
      var pts = (c && c.points) || [];
      if (!pts.length) { return; }
      var ll = pts.map(function(p){ return [p.lat, p.lon]; });
      pts.forEach(function(p, i) {
        var m = L.marker([p.lat, p.lon], { icon: icon(i + 1) }).addTo(map);
        if (p.name) { m.bindTooltip('<span class="lbl">' + p.name + '</span>',
          { permanent: false, direction: 'top', offset: [0, -30] }); }
        layers.push(m);
        layers.push(L.circle([p.lat, p.lon], {
          radius: p.radius || 150, color: '#0A84FF', weight: 1,
          fillColor: '#0A84FF', fillOpacity: 0.10
        }).addTo(map));
      });
      if (ll.length >= 2) {
        layers.push(L.polyline(ll, { color:'#0A84FF', weight:3, opacity:0.9 }).addTo(map));
      }
      map.fitBounds(L.latLngBounds(ll).pad(0.25));
    } catch (e) { console.error(e); }
  };
})();
</script>
</body>
</html>`;

// ─── Screen ───────────────────────────────────────────────────────────────────
export default function UnitSelectScreen({ session, onDone, onLogout, onBack }) {
  const wvRef = useRef(null);
  const [ready,       setReady]       = useState(false);
  const [units,       setUnits]       = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [pickerOpen,  setPickerOpen]  = useState(false);
  const [search,      setSearch]      = useState('');
  const [saving,      setSaving]      = useState(false);

  // ── Load unit master ────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    loadUnits().then(list => {
      if (!alive) { return; }
      setUnits(list);
      if (list.length) { setSelectedIds([list[0].id]); }
    });
    return () => { alive = false; };
  }, []);

  const selected = useMemo(
    () => (units || []).filter(u => selectedIds.includes(u.id)),
    [units, selectedIds],
  );
  const verdict = validateSelection(ACCESS_ROLE, selected.length);

  // ── Map sync ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!ready || !wvRef.current) { return; }
    const points = selected.map(u => ({
      lat: u.latitude, lon: u.longitude, name: u.name, radius: u.allowedRadius,
    }));
    wvRef.current.injectJavaScript(
      `window.pu(${JSON.stringify(JSON.stringify({ points }))});true;`,
    );
  }, [ready, selected]);

  // ── Branch toggle — single unit ─────────────────────────────────────────
  const toggleUnit = useCallback(id => {
    setSelectedIds(prev => (prev[0] === id ? [] : [id]));
    setSearch('');
  }, []);

  // ── Continue ────────────────────────────────────────────────────────────
  const continueAccess = useCallback(async () => {
    if (!verdict.ok || saving) { return; }
    setSaving(true);
    await saveAccess(ACCESS_ROLE, selected);
    if (onDone) { onDone({ role: ACCESS_ROLE, units: selected }); }
    setSaving(false);
  }, [verdict, saving, selected, onDone]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) { return units || []; }
    return (units || []).filter(u =>
      u.name.toLowerCase().includes(q) ||
      (u.category || '').toLowerCase().includes(q) ||
      (u.address || '').toLowerCase().includes(q),
    );
  }, [units, search]);

  const dropLabel = !selected.length ? 'Select branch…' : selected[0].name;
  const displayName = session?.displayName || session?.username || 'User';

  // ── Loading skeleton ────────────────────────────────────────────────────
  if (!units) {
    return (
      <View style={s.loadingRoot}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <ActivityIndicator color={PRIMARY} size="large" />
        <Text style={s.loadingTxt}>Loading unit master…</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* ── Header with back button ── */}
      <View style={s.header}>
        {onBack ? (
          <TouchableOpacity
            style={s.backBtn}
            onPress={onBack}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={s.backBtnTxt}>‹  Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={s.backBtnPlaceholder} />
        )}
        <Text style={s.headerTitle}>Select Branch</Text>
        <View style={s.backBtnPlaceholder} />
      </View>

      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>

          {/* ── Welcome banner ── */}
          <View style={s.welcomeCard}>
            <View style={s.welcomeAccentBar} />
            <View style={s.welcomeInner}>
              <Text style={s.welcomeLabel}>WELCOME BACK</Text>
              <Text style={s.welcomeName}>{displayName}</Text>
              <Text style={s.welcomeSub}>
                Select your branch unit to continue to the map.
              </Text>
            </View>
            {/* Decorative circle */}
            <View style={s.welcomeCircle} />
          </View>

          {/* ── Section: Select Branch ── */}
          <View style={s.sectionRow}>
            <Text style={s.sectionLbl}>SELECT BRANCH</Text>
            <View style={[s.pillBadge, { backgroundColor: 'rgba(10,132,255,0.15)', borderColor: 'rgba(10,132,255,0.3)' }]}>
              <Text style={[s.pillBadgeTxt, { color: PRIMARY }]}>1 unit</Text>
            </View>
          </View>

          {/* ── Glassmorphism dropdown button ── */}
          <TouchableOpacity
            style={s.dropBtn}
            onPress={() => setPickerOpen(true)}
            activeOpacity={0.8}>
            <View style={s.dropIconWrap}>
              <Text style={s.dropIconEmoji}>🏥</Text>
            </View>
            <Text style={[s.dropTxt, !selected.length && s.dropTxtPlaceholder]} numberOfLines={1}>
              {dropLabel}
            </Text>
            <View style={s.dropChevWrap}>
              <Text style={s.dropChev}>▾</Text>
            </View>
          </TouchableOpacity>

          {/* ── Selected unit chip ── */}
          {selected.length > 0 && (
            <View style={s.chips}>
              {selected.map(u => (
                <View key={u.id} style={s.chip}>
                  <View style={s.chipAccent} />
                  <Text style={s.chipName} numberOfLines={1}>{u.name}</Text>
                  <TouchableOpacity
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={() => toggleUnit(u.id)}>
                    <View style={s.chipX}>
                      <Text style={s.chipXTxt}>✕</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          {/* ── Map preview card ── */}
          <View style={s.sectionRow}>
            <Text style={s.sectionLbl}>BRANCH LOCATION</Text>
          </View>

          <View style={s.mapCard}>
            <WebView
              ref={wvRef}
              style={s.map}
              source={{ html: PREVIEW_HTML }}
              originWhitelist={['*']}
              javaScriptEnabled
              onLoadEnd={() => setReady(true)}
              scrollEnabled={false}
              bounces={false}
              overScrollMode="never"
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
            />
            {/* LIVE PREVIEW badge — top right */}
            <View style={s.livePreviewBadge} pointerEvents="none">
              <View style={s.liveDot} />
              <Text style={s.livePreviewTxt}>LIVE PREVIEW</Text>
            </View>
            {/* Legend bottom */}
            <View style={s.mapLegend} pointerEvents="none">
              <Text style={s.mapLegendTxt}>
                {selected.length ? '1 unit pinned · geo-fence shown' : 'No unit selected yet'}
              </Text>
            </View>
          </View>

          {/* ── Verdict badge ── */}
          <View style={[s.verdictPill, verdict.ok ? s.verdictPillOk : s.verdictPillBad]}>
            <Text style={[s.verdictTxt, verdict.ok ? s.verdictTxtOk : s.verdictTxtBad]}>
              {verdict.ok ? '✓  ' : '✕  '}{verdict.message}
            </Text>
          </View>

          {/* ── Continue CTA ── */}
          <TouchableOpacity
            style={[s.cta, (!verdict.ok || saving) && s.ctaOff]}
            disabled={!verdict.ok || saving}
            onPress={continueAccess}
            activeOpacity={0.85}>
            {saving
              ? <ActivityIndicator color={TEXT1} size="small" />
              : (
                <View style={s.ctaInner}>
                  <Text style={s.ctaTxt}>Continue to Map</Text>
                  <View style={s.ctaArrow}>
                    <Text style={s.ctaArrowTxt}>→</Text>
                  </View>
                </View>
              )}
          </TouchableOpacity>

          {/* ── Logout link ── */}
          <TouchableOpacity style={s.logoutBtn} onPress={onLogout} activeOpacity={0.7}>
            <Text style={s.logoutTxt}>← Logout</Text>
          </TouchableOpacity>

        </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Branch picker modal (bottom sheet) ── */}
      <Modal
        visible={pickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setPickerOpen(false)}>

        {/* Blur overlay */}
        <TouchableOpacity
          style={s.modalOverlay}
          activeOpacity={1}
          onPress={() => setPickerOpen(false)}
        />

        <View style={s.sheetWrap}>
          {/* Drag handle */}
          <View style={s.sheetHandle} />

          {/* Sheet header */}
          <View style={s.sheetHeader}>
            <View>
              <Text style={s.sheetTitle}>Select Branch</Text>
              <Text style={s.sheetSub}>Choose 1 unit to continue</Text>
            </View>
            <TouchableOpacity
              style={s.sheetClose}
              onPress={() => setPickerOpen(false)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={s.sheetCloseTxt}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Search */}
          <View style={s.sheetSearch}>
            <Text style={s.sheetSearchIcon}>🔍</Text>
            <TextInput
              style={s.sheetSearchInput}
              placeholder="Search branch, category or address…"
              placeholderTextColor={TEXT3}
              value={search}
              onChangeText={setSearch}
            />
          </View>

          {/* Unit list */}
          <FlatList
            data={filtered}
            keyExtractor={u => u.id}
            style={s.sheetList}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => {
              const on = selectedIds.indexOf(item.id) !== -1;
              return (
                <TouchableOpacity
                  style={[s.sheetRow, on && s.sheetRowOn]}
                  onPress={() => { toggleUnit(item.id); setPickerOpen(false); }}
                  activeOpacity={0.75}>

                  {/* Checkbox */}
                  <View style={[s.checkbox, on && s.checkboxOn]}>
                    {on && <Text style={s.checkboxTick}>✓</Text>}
                  </View>

                  {/* Info */}
                  <View style={s.sheetRowInfo}>
                    <Text style={s.sheetRowName} numberOfLines={1}>{item.name}</Text>
                    <Text style={s.sheetRowSub} numberOfLines={1}>
                      {item.category}{item.category && item.address ? ' · ' : ''}{item.address}
                    </Text>
                    <Text style={s.sheetRowCoord}>
                      {item.latitude.toFixed(4)}°, {item.longitude.toFixed(4)}°
                      {item.allowedRadius ? `  ·  ±${item.allowedRadius} m` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            }}
            ItemSeparatorComponent={() => <View style={s.sheetSep} />}
          />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: BG },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: SURFACE,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingHorizontal: 16,
    paddingVertical: 35,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE2,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },
  backBtnTxt: {
    color: TEXT1,
    fontSize: 15,
    fontWeight: '700',
  },
  backBtnPlaceholder: { width: 80 },
  headerTitle: {
    color: TEXT1,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  loadingRoot: {
    flex: 1,
    backgroundColor: BG,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  loadingTxt: { color: TEXT2, fontSize: 13 },
  scroll: { padding: 20, paddingBottom: 48 },

  // Welcome banner
  welcomeCard: {
    backgroundColor: SURFACE,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 24,
  },
  welcomeAccentBar: {
    width: 4,
    backgroundColor: PRIMARY,
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
  },
  welcomeInner: { flex: 1, padding: 16, paddingLeft: 14 },
  welcomeLabel: {
    color: PRIMARY,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  welcomeName: { color: TEXT1, fontSize: 20, fontWeight: '800', marginBottom: 4 },
  welcomeSub:  { color: TEXT2, fontSize: 12, lineHeight: 17 },
  welcomeCircle: {
    position: 'absolute',
    right: -20,
    top: -20,
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(10,132,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(10,132,255,0.15)',
  },

  // Section label
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
    marginTop: 4,
  },
  sectionLbl: {
    color: TEXT2,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  pillBadge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
  },
  pillBadgeTxt: { fontSize: 10, fontWeight: '700' },

  // Glassmorphism dropdown
  dropBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(10,132,255,0.3)',
    paddingHorizontal: 14,
    height: 56,
    gap: 10,
    shadowColor: PRIMARY,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 2,
  },
  dropIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(10,132,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropIconEmoji: { fontSize: 16 },
  dropTxt: { flex: 1, color: TEXT1, fontSize: 14, fontWeight: '600' },
  dropTxtPlaceholder: { color: TEXT3 },
  dropChevWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropChev: { color: PRIMARY, fontSize: 14, fontWeight: '900' },

  // Chips
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, marginBottom: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(10,132,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(10,132,255,0.3)',
    borderRadius: 20,
    overflow: 'hidden',
    paddingRight: 10,
    paddingVertical: 7,
    maxWidth: 300,
    gap: 8,
  },
  chipAccent: { width: 4, height: 30, backgroundColor: PRIMARY },
  chipName:   { flex: 1, color: TEXT1, fontSize: 12, fontWeight: '700' },
  chipX: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(160,170,191,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipXTxt: { color: TEXT2, fontSize: 9, fontWeight: '900' },

  // Map card
  mapCard: {
    height: 260,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE,
    marginBottom: 16,
  },
  map: { flex: 1 },
  livePreviewBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(12,15,30,0.85)',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 5,
    borderWidth: 1,
    borderColor: BORDER,
  },
  liveDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: ACCENT },
  livePreviewTxt: {
    color: ACCENT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  mapLegend: {
    position: 'absolute',
    bottom: 10,
    alignSelf: 'center',
    backgroundColor: 'rgba(12,15,30,0.85)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: BORDER,
  },
  mapLegendTxt: { color: TEXT2, fontSize: 10, fontWeight: '600' },

  // Verdict pill
  verdictPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginBottom: 16,
    borderWidth: 1,
  },
  verdictPillOk:  { backgroundColor: 'rgba(48,209,88,0.12)',  borderColor: 'rgba(48,209,88,0.3)'  },
  verdictPillBad: { backgroundColor: 'rgba(255,69,58,0.12)',  borderColor: 'rgba(255,69,58,0.3)'  },
  verdictTxt:     { fontSize: 12, fontWeight: '700' },
  verdictTxtOk:   { color: ACCENT },
  verdictTxtBad:  { color: DANGER },

  // CTA
  cta: {
    height: 56,
    borderRadius: 16,
    backgroundColor: PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    shadowColor: PRIMARY,
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  ctaOff:  { opacity: 0.35, shadowOpacity: 0 },
  ctaInner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ctaTxt:   { color: TEXT1, fontSize: 16, fontWeight: '800', letterSpacing: 0.4 },
  ctaArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaArrowTxt: { color: TEXT1, fontSize: 15, fontWeight: '800' },

  // Logout
  logoutBtn: { alignItems: 'center', paddingVertical: 16 },
  logoutTxt: { color: TEXT3, fontSize: 13, fontWeight: '700' },

  // Modal overlay
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },

  // Bottom sheet
  sheetWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '82%',
    backgroundColor: SURFACE,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 32 : 20,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: BORDER,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingTop: 10,
    paddingBottom: 14,
  },
  sheetTitle: { color: TEXT1, fontSize: 18, fontWeight: '800' },
  sheetSub:   { color: TEXT2, fontSize: 12, marginTop: 2 },
  sheetClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: SURFACE2,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCloseTxt: { color: TEXT2, fontSize: 13, fontWeight: '800' },

  // Sheet search
  sheetSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE2,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 14,
    height: 48,
    gap: 10,
    marginBottom: 10,
  },
  sheetSearchIcon:  { fontSize: 14 },
  sheetSearchInput: { flex: 1, color: TEXT1, fontSize: 13, fontWeight: '500' },

  // Sheet list
  sheetList: { flex: 1 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 12,
    borderRadius: 14,
    paddingHorizontal: 10,
  },
  sheetRowOn: { backgroundColor: 'rgba(10,132,255,0.08)' },
  sheetSep: { height: 1, backgroundColor: BORDER, marginHorizontal: 10 },

  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  checkboxOn:  { backgroundColor: PRIMARY, borderColor: PRIMARY },
  checkboxTick:{ color: TEXT1, fontSize: 12, fontWeight: '900' },

  sheetRowInfo:  { flex: 1 },
  sheetRowName:  { color: TEXT1, fontSize: 13.5, fontWeight: '700' },
  sheetRowSub:   { color: TEXT2, fontSize: 10.5, marginTop: 2 },
  sheetRowCoord: {
    color: PRIMARY,
    fontSize: 10,
    marginTop: 3,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
});
