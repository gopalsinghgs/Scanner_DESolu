/**
 * AdminScreen.js  —  MAX Hospital Admin Panel
 *
 * Premium redesign by DreamSol.
 * All original logic, imports, handlers, ZoneForm, and ZoneCard preserved.
 *
 * FEATURES
 * ─────────
 *  • View all saved zones (name, centre, radius, URL, active/inactive)
 *  • Toggle a zone active / inactive
 *  • Add a new zone (name, lat, lon, radius in metres, QR URL)
 *  • Edit an existing zone
 *  • Delete a zone
 *  • View & clear the scan log
 *
 * Props
 *   onClose()  — go back to MapScreen
 */

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Animated,
  Easing,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  loadZones,
  addZone,
  updateZone,
  toggleZone,
  deleteZone,
} from '../services/AdminService';
import { loadScanLog, clearScanLog } from '../services/ScanLogService';

// ─────────────────────────────────────────────────────────────────────────────
//  Design system
// ─────────────────────────────────────────────────────────────────────────────
const DS = {
  PRIMARY:    '#0A84FF',
  PRIMARY_DK: '#005EC4',
  ACCENT:     '#30D158',
  DANGER:     '#FF453A',
  WARNING:    '#FFD60A',
  BG:         '#0C0F1E',
  SURFACE:    '#131729',
  SURFACE2:   '#1C2033',
  BORDER:     '#2A2F4A',
  TEXT1:      '#FFFFFF',
  TEXT2:      '#A0AABF',
  TEXT3:      '#4A5168',
  ORANGE:     '#FF9F0A',
};

// ─────────────────────────────────────────────────────────────────────────────
//  Animated input field for the form
// ─────────────────────────────────────────────────────────────────────────────
function FormField({ label, value, onChangeText, placeholder, keyboardType, error, autoCapitalize, inputRef, onSubmitEditing, returnKeyType }) {
  const [focused, setFocused] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  const onFocus = () => {
    setFocused(true);
    Animated.timing(anim, { toValue: 1, duration: 180, useNativeDriver: false }).start();
  };
  const onBlur = () => {
    setFocused(false);
    Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: false }).start();
  };

  const borderColor = error
    ? DS.DANGER
    : anim.interpolate({ inputRange: [0, 1], outputRange: [DS.BORDER, DS.PRIMARY] });

  return (
    <View style={ff.wrap}>
      <Text style={[ff.label, error && { color: DS.DANGER }, focused && !error && { color: DS.PRIMARY }]}>
        {label}
      </Text>
      <Animated.View style={[ff.field, { borderColor }]}>
        <TextInput
          ref={inputRef}
          style={ff.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={DS.TEXT3}
          keyboardType={keyboardType || 'default'}
          autoCapitalize={autoCapitalize || 'sentences'}
          autoCorrect={false}
          returnKeyType={returnKeyType || 'next'}
          onFocus={onFocus}
          onBlur={onBlur}
          onSubmitEditing={onSubmitEditing}
          underlineColorAndroid="transparent"
        />
      </Animated.View>
      {!!error && (
        <Text style={ff.errTxt}>⚠  {error}</Text>
      )}
    </View>
  );
}

const ff = StyleSheet.create({
  wrap:  { marginBottom: 18 },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: DS.TEXT2,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  field: {
    height: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    backgroundColor: DS.SURFACE2,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  input: {
    color: DS.TEXT1,
    fontSize: 15,
    paddingVertical: 0,
  },
  errTxt: {
    color: DS.DANGER,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 5,
    marginLeft: 2,
  },
});

// ─────────────────────────────────────────────────────────────────────────────
//  ZoneForm — Add / Edit a zone
// ─────────────────────────────────────────────────────────────────────────────
function ZoneForm({ initial, onSave, onCancel }) {
  const [name,   setName]   = useState(initial?.name       || '');
  const [lat,    setLat]    = useState(String(initial?.latitude  ?? ''));
  const [lon,    setLon]    = useState(String(initial?.longitude ?? ''));
  const [radius, setRadius] = useState(String(initial?.radius    ?? '200'));
  const [url,    setUrl]    = useState(initial?.qrUrl      || '');
  const [busy,   setBusy]   = useState(false);
  const [errors, setErrors] = useState({});

  const isEdit = !!initial?.id;

  const latRef    = useRef(null);
  const lonRef    = useRef(null);
  const radiusRef = useRef(null);
  const urlRef    = useRef(null);

  const validate = () => {
    const e = {};
    if (!name.trim())                { e.name   = 'Zone name is required.'; }
    if (isNaN(parseFloat(lat)))      { e.lat    = 'Enter a valid latitude (e.g. 28.5591).'; }
    if (isNaN(parseFloat(lon)))      { e.lon    = 'Enter a valid longitude (e.g. 77.2070).'; }
    if (isNaN(parseInt(radius, 10))) { e.radius = 'Radius must be a number (metres).'; }
    if (!url.trim())                 { e.url    = 'QR URL is required.'; }
    return e;
  };

  const handleSave = async () => {
    const e = validate();
    if (Object.keys(e).length > 0) { setErrors(e); return; }
    setBusy(true);
    await onSave({
      ...(initial || {}),
      name:      name.trim(),
      latitude:  parseFloat(lat),
      longitude: parseFloat(lon),
      radius:    parseInt(radius, 10),
      qrUrl:     url.trim(),
    });
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={zf.root}>

      {/* ── Form header ── */}
      <View style={zf.header}>
        <TouchableOpacity onPress={onCancel} style={zf.backBtn}>
          <Text style={zf.backTxt}>←</Text>
        </TouchableOpacity>
        <Text style={zf.headerTitle}>{isEdit ? 'Edit Zone' : 'Add New Zone'}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={zf.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>

        {/* Section label */}
        <Text style={zf.sectionLabel}>Zone Details</Text>

        <FormField
          label="Zone Name *"
          value={name}
          onChangeText={v => { setName(v); setErrors(e => ({ ...e, name: '' })); }}
          placeholder="e.g. MAX Hospital, Delhi"
          error={errors.name}
          onSubmitEditing={() => latRef.current?.focus()}
        />

        <FormField
          label="Latitude *"
          value={lat}
          onChangeText={v => { setLat(v); setErrors(e => ({ ...e, lat: '' })); }}
          placeholder="28.5591"
          keyboardType="decimal-pad"
          error={errors.lat}
          inputRef={latRef}
          onSubmitEditing={() => lonRef.current?.focus()}
        />

        <FormField
          label="Longitude *"
          value={lon}
          onChangeText={v => { setLon(v); setErrors(e => ({ ...e, lon: '' })); }}
          placeholder="77.2070"
          keyboardType="decimal-pad"
          error={errors.lon}
          inputRef={lonRef}
          onSubmitEditing={() => radiusRef.current?.focus()}
        />

        <FormField
          label="Radius (metres) *"
          value={radius}
          onChangeText={v => { setRadius(v); setErrors(e => ({ ...e, radius: '' })); }}
          placeholder="200"
          keyboardType="number-pad"
          error={errors.radius}
          inputRef={radiusRef}
          onSubmitEditing={() => urlRef.current?.focus()}
        />

        <Text style={zf.sectionLabel}>Scan Target</Text>

        <FormField
          label="QR URL *"
          value={url}
          onChangeText={v => { setUrl(v); setErrors(e => ({ ...e, url: '' })); }}
          placeholder="https://www.example.com"
          keyboardType="url"
          autoCapitalize="none"
          error={errors.url}
          inputRef={urlRef}
          returnKeyType="done"
          onSubmitEditing={handleSave}
        />

        {/* Action buttons */}
        <View style={zf.btnRow}>
          <TouchableOpacity
            style={[zf.btn, zf.saveBtn, busy && { opacity: 0.55 }]}
            onPress={handleSave}
            disabled={busy}>
            <Text style={zf.saveBtnTxt}>
              {busy ? 'Saving…' : isEdit ? '✓  Update Zone' : '✓  Add Zone'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={[zf.btn, zf.cancelBtn]} onPress={onCancel}>
            <Text style={zf.cancelBtnTxt}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const zf = StyleSheet.create({
  root:   { flex: 1, backgroundColor: DS.BG },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 12 : 8,
    paddingBottom: 14,
    backgroundColor: DS.SURFACE,
    borderBottomWidth: 1,
    borderBottomColor: DS.BORDER,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: DS.SURFACE2,
    alignItems: 'center', justifyContent: 'center',
  },
  backTxt: { color: DS.TEXT1, fontSize: 20, fontWeight: '700' },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '800',
    color: DS.TEXT1,
  },

  scroll: { padding: 20, paddingBottom: 60 },

  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: DS.PRIMARY,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 14,
    marginTop: 4,
  },

  btnRow: { flexDirection: 'row', gap: 12, marginTop: 10 },
  btn: {
    flex: 1,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    backgroundColor: DS.PRIMARY,
    shadowColor: DS.PRIMARY,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 6,
  },
  saveBtnTxt: { color: DS.TEXT1, fontSize: 15, fontWeight: '800' },
  cancelBtn: {
    backgroundColor: DS.SURFACE2,
    borderWidth: 1.5,
    borderColor: DS.BORDER,
  },
  cancelBtnTxt: { color: DS.TEXT2, fontSize: 15, fontWeight: '700' },
});

// ─────────────────────────────────────────────────────────────────────────────
//  ZoneCard
// ─────────────────────────────────────────────────────────────────────────────
function ZoneCard({ zone, onToggle, onEdit, onDelete }) {
  const statusColor = zone.active ? DS.ACCENT : DS.TEXT3;
  const leftBorderColor = zone.active ? DS.ACCENT : DS.TEXT3;

  return (
    <View style={[zc.card, !zone.active && zc.cardOff]}>
      {/* colored left accent border */}
      <View style={[zc.leftBorder, { backgroundColor: leftBorderColor }]} />

      <View style={zc.inner}>
        {/* Header row */}
        <View style={zc.headerRow}>
          <View style={zc.nameRow}>
            <View style={[zc.statusDot, { backgroundColor: statusColor }]} />
            <Text style={zc.name} numberOfLines={1}>{zone.name}</Text>
          </View>
          <Switch
            value={zone.active}
            onValueChange={() => onToggle(zone.id)}
            trackColor={{ false: DS.SURFACE2, true: DS.ACCENT + '55' }}
            thumbColor={zone.active ? DS.ACCENT : DS.TEXT3}
          />
        </View>

        {/* Status pill */}
        <View style={[zc.statusPill, { backgroundColor: zone.active ? DS.ACCENT + '15' : DS.TEXT3 + '15', borderColor: zone.active ? DS.ACCENT + '40' : DS.TEXT3 + '40' }]}>
          <Text style={[zc.statusTxt, { color: statusColor }]}>
            {zone.active ? '● Active' : '● Inactive'}
          </Text>
        </View>

        {/* Info rows */}
        <View style={zc.infoGrid}>
          <View style={zc.infoItem}>
            <Text style={zc.infoLabel}>📍 Coordinates</Text>
            <Text style={zc.infoValue}>
              {zone.latitude.toFixed(5)}, {zone.longitude.toFixed(5)}
            </Text>
          </View>
          <View style={zc.infoItem}>
            <Text style={zc.infoLabel}>⬡ Radius</Text>
            <Text style={zc.infoValue}>{zone.radius} m</Text>
          </View>
          <View style={[zc.infoItem, { flex: 2 }]}>
            <Text style={zc.infoLabel}>🌐 QR URL</Text>
            <Text style={zc.infoUrl} numberOfLines={1}>{zone.qrUrl}</Text>
          </View>
        </View>

        {/* Action buttons */}
        <View style={zc.actionRow}>
          <TouchableOpacity style={zc.editBtn} onPress={() => onEdit(zone)} activeOpacity={0.75}>
            <Text style={zc.editTxt}>✏️  Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity style={zc.delBtn} onPress={() => onDelete(zone.id)} activeOpacity={0.75}>
            <Text style={zc.delTxt}>🗑  Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const zc = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: DS.SURFACE,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: DS.BORDER,
    marginBottom: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 4,
  },
  cardOff: { opacity: 0.6 },
  leftBorder: {
    width: 4,
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
  },
  inner: { flex: 1, padding: 16 },

  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 },
  statusDot: {
    width: 8, height: 8, borderRadius: 4, marginRight: 8,
  },
  name: { flex: 1, fontSize: 16, fontWeight: '800', color: DS.TEXT1 },

  statusPill: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: 14,
  },
  statusTxt: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },

  infoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  infoItem: { flex: 1, minWidth: 120 },
  infoLabel: { fontSize: 10, color: DS.TEXT3, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 3 },
  infoValue: { fontSize: 13, color: DS.TEXT2, fontWeight: '500' },
  infoUrl:   { fontSize: 12, color: DS.PRIMARY, fontWeight: '500' },

  actionRow: { flexDirection: 'row', gap: 10 },
  editBtn: {
    flex: 1, height: 38, borderRadius: 10,
    backgroundColor: 'rgba(10,132,255,0.12)',
    borderWidth: 1, borderColor: 'rgba(10,132,255,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  editTxt: { fontSize: 13, color: DS.PRIMARY, fontWeight: '700' },
  delBtn: {
    flex: 1, height: 38, borderRadius: 10,
    backgroundColor: 'rgba(255,69,58,0.1)',
    borderWidth: 1, borderColor: 'rgba(255,69,58,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  delTxt: { fontSize: 13, color: DS.DANGER, fontWeight: '700' },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Pill Tab component
// ─────────────────────────────────────────────────────────────────────────────
function PillTab({ label, active, onPress }) {
  const anim = useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: active ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [active, anim]);

  const bg = anim.interpolate({ inputRange: [0, 1], outputRange: ['rgba(26,32,51,0)', DS.PRIMARY] });

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.75} style={pt.wrap}>
      <Animated.View style={[pt.pill, { backgroundColor: bg }]}>
        <Text style={[pt.txt, active && pt.txtActive]}>{label}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

const pt = StyleSheet.create({
  wrap: { flex: 1, padding: 4 },
  pill: {
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  txt:       { fontSize: 13, fontWeight: '700', color: DS.TEXT2 },
  txtActive: { color: DS.TEXT1 },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Log entry card  (timeline style)
// ─────────────────────────────────────────────────────────────────────────────
function LogEntry({ item: e }) {
  const resultConfig = {
    OPENED:  { color: DS.ACCENT,   label: '✅ Opened',   bg: DS.ACCENT  + '15' },
    OUTSIDE: { color: DS.DANGER,   label: '🔴 Outside',  bg: DS.DANGER  + '12' },
    NO_ZONE: { color: DS.WARNING,  label: '⚠️ No Zone',  bg: DS.WARNING + '12' },
  };
  const cfg = resultConfig[e.result] || { color: DS.TEXT2, label: '📄 Text', bg: DS.TEXT2 + '12' };

  return (
    <View style={[le.card, { borderLeftColor: cfg.color }]}>
      {/* Badge + time */}
      <View style={le.topRow}>
        <View style={[le.badge, { backgroundColor: cfg.bg }]}>
          <Text style={[le.badgeTxt, { color: cfg.color }]}>{cfg.label}</Text>
        </View>
        <Text style={le.time}>{new Date(e.timestamp).toLocaleString('en-IN')}</Text>
      </View>

      {e.matchedZone && (
        <Text style={le.zone}>⬡  {e.matchedZone.name}</Text>
      )}
      {e.qrUrl && (
        <Text style={le.url} numberOfLines={1}>{e.qrUrl}</Text>
      )}
      {e.userLocation?.address && (
        <Text style={le.addr} numberOfLines={2}>📍 {e.userLocation.address}</Text>
      )}
      {e.distanceToZone != null && (
        <Text style={le.dist}>
          Distance: {e.distanceToZone < 1000
            ? `${Math.round(e.distanceToZone)} m`
            : `${(e.distanceToZone / 1000).toFixed(1)} km`}
        </Text>
      )}
    </View>
  );
}

const le = StyleSheet.create({
  card: {
    backgroundColor: DS.SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: DS.BORDER,
    borderLeftWidth: 4,
    padding: 14,
    marginBottom: 10,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  badge: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeTxt: { fontSize: 11, fontWeight: '800' },
  time:  { fontSize: 11, color: DS.TEXT3 },
  zone:  { fontSize: 13, fontWeight: '700', color: DS.TEXT1, marginBottom: 4 },
  url:   { fontSize: 12, color: DS.PRIMARY, marginBottom: 3 },
  addr:  { fontSize: 11, color: DS.TEXT2, lineHeight: 16, marginBottom: 3 },
  dist:  { fontSize: 11, color: DS.ORANGE },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Empty state component
// ─────────────────────────────────────────────────────────────────────────────
function EmptyState({ emoji, title, subtitle }) {
  return (
    <View style={es.wrap}>
      <Text style={es.emoji}>{emoji}</Text>
      <Text style={es.title}>{title}</Text>
      {!!subtitle && <Text style={es.subtitle}>{subtitle}</Text>}
    </View>
  );
}

const es = StyleSheet.create({
  wrap:     { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 70 },
  emoji:    { fontSize: 56, marginBottom: 16 },
  title:    { fontSize: 17, fontWeight: '800', color: DS.TEXT1, marginBottom: 8, textAlign: 'center' },
  subtitle: { fontSize: 13, color: DS.TEXT2, textAlign: 'center', lineHeight: 18, paddingHorizontal: 20 },
});

// ─────────────────────────────────────────────────────────────────────────────
//  AdminScreen
// ─────────────────────────────────────────────────────────────────────────────
export default function AdminScreen({ onClose }) {
  const [tab,     setTab]     = useState('zones');   // 'zones' | 'log'
  const [zones,   setZones]   = useState([]);
  const [log,     setLog]     = useState([]);
  const [editing, setEditing] = useState(null);      // zone being edited (or {} for add)

  // ── Load data ─────────────────────────────────────────────────────────────
  const refresh = useCallback(async () => {
    setZones(await loadZones());
  }, []);

  const refreshLog = useCallback(async () => {
    const entries = await loadScanLog();
    setLog(entries);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { if (tab === 'log') { refreshLog(); } }, [tab, refreshLog]);

  // ── Zone CRUD ─────────────────────────────────────────────────────────────
  const handleSave = useCallback(async (zone) => {
    if (zone.id) { await updateZone(zone.id, zone); }
    else         { await addZone(zone); }
    setEditing(null);
    await refresh();
  }, [refresh]);

  const handleToggle = useCallback(async (id) => {
    await toggleZone(id);
    await refresh();
  }, [refresh]);

  const handleDelete = useCallback((id) => {
    Alert.alert('Delete Zone', 'Are you sure you want to delete this zone?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await deleteZone(id);
        await refresh();
      }},
    ]);
  }, [refresh]);

  const handleClearLog = useCallback(() => {
    Alert.alert('Clear Scan Log', 'Delete all saved scan records?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear All', style: 'destructive', onPress: async () => {
        await clearScanLog();
        await refreshLog();
      }},
    ]);
  }, [refreshLog]);

  // ── Render: form ──────────────────────────────────────────────────────────
  if (editing !== null) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: DS.BG }}>
        <StatusBar barStyle="light-content" backgroundColor={DS.BG} />
        {/* Background blobs */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={ad.bgBlob1} />
          <View style={ad.bgBlob2} />
        </View>
        <ZoneForm
          initial={editing.id ? editing : undefined}
          onSave={handleSave}
          onCancel={() => setEditing(null)}
        />
      </SafeAreaView>
    );
  }

  // ── Render: main ──────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={ad.safe}>
      <StatusBar barStyle="light-content" backgroundColor={DS.BG} />

      {/* Background blobs */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={ad.bgBlob1} />
        <View style={ad.bgBlob2} />
      </View>

      {/* ── Header ── */}
      <View style={ad.header}>
        <View style={ad.headerAccent} />
        <Text style={ad.headerTitle}>🛡️  Admin Panel</Text>
        <TouchableOpacity
          style={ad.closeBtn}
          onPress={onClose}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={ad.closeTxt}>✕</Text>
        </TouchableOpacity>
      </View>

      {/* ── Pill Tabs ── */}
      <View style={ad.tabRow}>
        <PillTab
          label="⬡  Geo-Fence Zones"
          active={tab === 'zones'}
          onPress={() => setTab('zones')}
        />
        <PillTab
          label="📋  Scan Log"
          active={tab === 'log'}
          onPress={() => setTab('log')}
        />
      </View>

      {/* ════════════ ZONES TAB ════════════ */}
      {tab === 'zones' && (
        <FlatList
          data={zones}
          keyExtractor={z => z.id}
          contentContainerStyle={ad.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <TouchableOpacity
              style={ad.addBtn}
              onPress={() => setEditing({})}
              activeOpacity={0.82}>
              <Text style={ad.addBtnTxt}>＋  Add New Zone</Text>
            </TouchableOpacity>
          }
          renderItem={({ item }) => (
            <ZoneCard
              zone={item}
              onToggle={handleToggle}
              onEdit={z => setEditing(z)}
              onDelete={handleDelete}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              emoji="⬡"
              title="No zones configured yet"
              subtitle={'Tap "Add New Zone" above to create your first geo-fence zone.'}
            />
          }
        />
      )}

      {/* ════════════ LOG TAB ════════════ */}
      {tab === 'log' && (
        <View style={{ flex: 1 }}>
          {/* Log meta row */}
          <View style={ad.logMeta}>
            <Text style={ad.logMetaTxt}>
              {log.length} {log.length === 1 ? 'entry' : 'entries'} recorded
            </Text>
            {log.length > 0 && (
              <TouchableOpacity onPress={handleClearLog} style={ad.clearBtn}>
                <Text style={ad.clearTxt}>Clear All</Text>
              </TouchableOpacity>
            )}
          </View>

          {log.length === 0 ? (
            <EmptyState
              emoji="📋"
              title="No scans recorded yet"
              subtitle="Scan history will appear here once users start scanning QR codes."
            />
          ) : (
            <FlatList
              data={log}
              keyExtractor={e => e.id}
              contentContainerStyle={ad.listContent}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => <LogEntry item={item} />}
            />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Styles
// ─────────────────────────────────────────────────────────────────────────────
const ad = StyleSheet.create({
  safe: { flex: 1, backgroundColor: DS.BG },

  // background blobs
  bgBlob1: {
    position: 'absolute', top: -80, right: -80,
    width: 240, height: 240, borderRadius: 120,
    backgroundColor: DS.PRIMARY_DK, opacity: 0.1,
  },
  bgBlob2: {
    position: 'absolute', bottom: -60, left: -60,
    width: 180, height: 180, borderRadius: 90,
    backgroundColor: DS.ACCENT, opacity: 0.07,
  },

  // header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 14 : 10,
    paddingBottom: 14,
    backgroundColor: DS.SURFACE,
    borderBottomWidth: 1,
    borderBottomColor: DS.BORDER,
    overflow: 'hidden',
  },
  headerAccent: {
    position: 'absolute',
    left: 0, top: 0, bottom: 0,
    width: 4,
    backgroundColor: DS.PRIMARY,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    color: DS.TEXT1,
    marginLeft: 10,
  },
  closeBtn: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: DS.SURFACE2,
    borderWidth: 1, borderColor: DS.BORDER,
    alignItems: 'center', justifyContent: 'center',
  },
  closeTxt: { color: DS.TEXT1, fontSize: 14, fontWeight: '800' },

  // tabs
  tabRow: {
    flexDirection: 'row',
    backgroundColor: DS.SURFACE,
    borderBottomWidth: 1,
    borderBottomColor: DS.BORDER,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  // list
  listContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48 },

  // add button
  addBtn: {
    backgroundColor: DS.PRIMARY,
    borderRadius: 16,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    shadowColor: DS.PRIMARY,
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  addBtnTxt: { fontSize: 15, fontWeight: '800', color: DS.TEXT1, letterSpacing: 0.5 },

  // log meta bar
  logMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: DS.BORDER,
    backgroundColor: DS.SURFACE,
  },
  logMetaTxt: { fontSize: 12, color: DS.TEXT2, fontWeight: '600' },
  clearBtn: {
    backgroundColor: 'rgba(255,69,58,0.12)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,69,58,0.3)',
  },
  clearTxt: { fontSize: 12, color: DS.DANGER, fontWeight: '700' },
});
