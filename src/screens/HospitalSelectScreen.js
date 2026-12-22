/**
 * HospitalSelectScreen.js  —  Step 2
 *
 * MAX Hospital – Patient Delight & Helpdesk Management  |  DreamSol
 *
 * Premium redesign: dark navy design system with animated radio buttons,
 * city-coloured avatars, configured badges, gradient header and pill search.
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

// ─── Design tokens ────────────────────────────────────────────────────────────
const PRIMARY    = '#0A84FF';
const PRIMARY_DK = '#005EC4';
const ACCENT     = '#30D158';
const BG         = '#0C0F1E';
const SURFACE    = '#131729';
const SURFACE2   = '#1C2033';
const BORDER     = '#2A2F4A';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#A0AABF';
const TEXT3      = '#4A5168';

// City → avatar colour palette
const CITY_COLORS = {
  Delhi:     '#5E5CE6',
  Noida:     '#0A84FF',
  Gurgaon:   '#30D158',
  Faridabad: '#FF9F0A',
  Ghaziabad: '#FF453A',
};
const cityColor = city => CITY_COLORS[city] || '#6E6E73';

// ─── Hospital data ────────────────────────────────────────────────────────────
export const HOSPITALS = [
  { id: 101, name: 'ABC Multispeciality Hospital',  code: '#HOS101', city: 'Delhi',     latitude: 28.6353, longitude: 77.2089 },
  { id: 102, name: 'City Care Hospital',            code: '#HOS102', city: 'Noida',     latitude: 28.5700, longitude: 77.3210 },
  { id: 103, name: 'Metro Health Centre',           code: '#HOS103', city: 'Gurgaon',   latitude: 28.4600, longitude: 77.0720 },
  { id: 104, name: 'Sunrise Hospital',              code: '#HOS104', city: 'Faridabad', latitude: 28.3800, longitude: 77.3100 },
  { id: 105, name: 'Wellness Hospital',             code: '#HOS105', city: 'Ghaziabad', latitude: 28.6420, longitude: 77.3490 },
  { id: 106, name: 'Max Super Speciality – Saket',  code: '#HOS106', city: 'Delhi',     latitude: 28.5248, longitude: 77.2167 },
  { id: 107, name: 'Apollo Hospital – Delhi',       code: '#HOS107', city: 'Delhi',     latitude: 28.5591, longitude: 77.2070 },
  { id: 108, name: 'Fortis Hospital – Gurgaon',     code: '#HOS108', city: 'Gurgaon',   latitude: 28.4595, longitude: 77.0266 },
  { id: 109, name: 'AIIMS – New Delhi',             code: '#HOS109', city: 'Delhi',     latitude: 28.5672, longitude: 77.2100 },
  { id: 110, name: 'Safdarjung Hospital',           code: '#HOS110', city: 'Delhi',     latitude: 28.5705, longitude: 77.2040 },
];

// ─── Animated radio button ────────────────────────────────────────────────────
function RadioButton({ selected }) {
  const dot  = useRef(new Animated.Value(selected ? 1 : 0)).current;
  const ring = useRef(new Animated.Value(selected ? 1 : 0)).current;

  React.useEffect(() => {
    Animated.parallel([
      Animated.spring(dot,  { toValue: selected ? 1 : 0, friction: 6, tension: 100, useNativeDriver: true }),
      Animated.timing(ring, { toValue: selected ? 1 : 0, duration: 180, useNativeDriver: false }),
    ]).start();
  }, [selected, dot, ring]);

  const borderColor = ring.interpolate({ inputRange: [0, 1], outputRange: [TEXT3, PRIMARY] });

  return (
    <Animated.View style={[s.radio, { borderColor }]}>
      <Animated.View style={[s.radioDot, { transform: [{ scale: dot }], opacity: dot }]} />
    </Animated.View>
  );
}

// ─── Hospital row card ────────────────────────────────────────────────────────
function HospitalRow({ item, selected, configured, onPress }) {
  const color = cityColor(item.city);
  const initial = item.name.charAt(0).toUpperCase();

  return (
    <TouchableOpacity
      style={[s.card, selected && s.cardSelected]}
      onPress={onPress}
      activeOpacity={0.75}>

      {/* Left glow bar when selected */}
      {selected && <View style={s.cardGlow} />}

      {/* Avatar */}
      <View style={[s.avatar, { backgroundColor: color + '28', borderColor: color + '55' }]}>
        <Text style={[s.avatarLetter, { color }]}>{initial}</Text>
      </View>

      {/* Info */}
      <View style={s.cardBody}>
        <View style={s.cardNameRow}>
          <Text style={[s.cardName, selected && s.cardNameSelected]} numberOfLines={1}>
            {item.name}
          </Text>
        </View>
        <View style={s.cardMeta}>
          <Text style={s.cardCode}>{item.code}</Text>
          <View style={s.metaDot} />
          <Text style={s.cardCity}>{item.city}</Text>
        </View>
        {configured && (
          <View style={s.configBadge}>
            <Text style={s.configTxt}>✓  Configured</Text>
          </View>
        )}
      </View>

      {/* Radio */}
      <RadioButton selected={selected} />
    </TouchableOpacity>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────
export default function HospitalSelectScreen({ onSelect, configuredIds = [], onBack }) {
  const [query,      setQuery]      = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    if (!q) { return HOSPITALS; }
    return HOSPITALS.filter(h =>
      h.name.toLowerCase().includes(q) ||
      h.city.toLowerCase().includes(q) ||
      h.code.toLowerCase().includes(q),
    );
  }, [query]);

  const proceed = useCallback(() => {
    const h = HOSPITALS.find(x => x.id === selectedId);
    if (h && onSelect) { onSelect(h); }
  }, [selectedId, onSelect]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* ── Gradient-style header (layered Views) ── */}
      <View style={s.header}>
        {/* Background layers */}
        <View style={s.headerLayerDark} />
        <View style={s.headerLayerMid} />
        <View style={s.headerLayerTop} />

        {/* Safe-area top padding */}
        <View style={{ height: Platform.OS === 'ios' ? 50 : 36 }} />

        {/* Back button */}
        {onBack && (
          <TouchableOpacity
            style={s.backBtn}
            onPress={onBack}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={s.backBtnTxt}>‹  Back</Text>
          </TouchableOpacity>
        )}

        {/* Cross / plus icon made from Views */}
        <View style={s.headerIconWrap}>
          <View style={s.crossH} />
          <View style={s.crossV} />
          <View style={s.crossRing} />
        </View>

        <Text style={s.headerTitle}>Select Hospital</Text>
        <Text style={s.headerSub}>Choose your facility</Text>
        <View style={{ height: 20 }} />
      </View>

      {/* ── Pill search bar ── */}
      <View style={s.searchOuter}>
        <View style={s.searchBar}>
          {/* Magnifier icon (Views) */}
          <View style={s.magnifierWrap}>
            <View style={s.magnifierCircle} />
            <View style={s.magnifierHandle} />
          </View>
          <TextInput
            style={s.searchInput}
            placeholder="Search hospital, city or code…"
            placeholderTextColor={TEXT3}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <View style={s.clearBtn}>
                <Text style={s.clearTxt}>✕</Text>
              </View>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* ── Section label ── */}
      <View style={s.sectionRow}>
        <Text style={s.sectionLbl}>HOSPITALS</Text>
        <View style={s.countPill}>
          <Text style={s.countTxt}>{filtered.length}</Text>
        </View>
      </View>

      {/* ── Hospital list ── */}
      <FlatList
        data={filtered}
        keyExtractor={h => String(h.id)}
        contentContainerStyle={s.list}
        style={s.flex}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <HospitalRow
            item={item}
            selected={item.id === selectedId}
            configured={configuredIds.includes(item.id)}
            onPress={() => setSelectedId(item.id)}
          />
        )}
        ItemSeparatorComponent={() => null}
        ListEmptyComponent={
          <View style={s.emptyWrap}>
            <Text style={s.emptyIcon}>🔍</Text>
            <Text style={s.emptyTxt}>No hospitals found</Text>
            <Text style={s.emptySub}>Try a different search term</Text>
          </View>
        }
      />

      {/* ── Next button ── */}
      <View style={s.footer}>
        <TouchableOpacity
          style={[s.nextBtn, !selectedId && s.nextBtnOff]}
          onPress={proceed}
          disabled={!selectedId}
          activeOpacity={0.85}>
          <View style={s.nextInner}>
            <Text style={s.nextTxt}>Next</Text>
            <View style={s.nextArrowWrap}>
              <Text style={s.nextArrow}>→</Text>
            </View>
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  flex:  { flex: 1 },
  root:  { flex: 1, backgroundColor: BG },

  // Back button (inside header)
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginLeft: 16,
    marginBottom: 10,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  backBtnTxt: {
    color: TEXT1,
    fontSize: 15,
    fontWeight: '700',
  },

  // Header gradient layers
  header: { overflow: 'hidden' },
  headerLayerDark: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: PRIMARY_DK,
  },
  headerLayerMid: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: PRIMARY,
    opacity: 0.6,
    transform: [{ skewY: '-8deg' }, { translateY: -20 }],
  },
  headerLayerTop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#3DA6FF',
    opacity: 0.25,
    transform: [{ skewY: '5deg' }, { translateY: 10 }],
  },
  headerIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  crossH: { position: 'absolute', width: 24, height: 4, borderRadius: 2, backgroundColor: TEXT1 },
  crossV: { position: 'absolute', width: 4, height: 24, borderRadius: 2, backgroundColor: TEXT1 },
  crossRing: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  headerTitle: {
    color: TEXT1,
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  headerSub: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
    fontWeight: '500',
  },

  // Search
  searchOuter: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 16,
    height: 52,
    gap: 10,
  },
  magnifierWrap: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  magnifierCircle: {
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: TEXT3,
    position: 'absolute',
    top: 0,
    left: 0,
  },
  magnifierHandle: {
    width: 2,
    height: 7,
    borderRadius: 1,
    backgroundColor: TEXT3,
    position: 'absolute',
    bottom: 0,
    right: 1,
    transform: [{ rotate: '-45deg' }],
  },
  searchInput: {
    flex: 1,
    color: TEXT1,
    fontSize: 14,
    fontWeight: '500',
  },
  clearBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: TEXT3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearTxt: { color: BG, fontSize: 9, fontWeight: '900' },

  // Section label
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 10,
  },
  sectionLbl: {
    color: TEXT2,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  countPill: {
    backgroundColor: SURFACE2,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: BORDER,
  },
  countTxt: { color: TEXT2, fontSize: 10, fontWeight: '700' },

  // List
  list: { paddingHorizontal: 20, paddingBottom: 20 },

  // Card
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
    marginBottom: 10,
    overflow: 'hidden',
  },
  cardSelected: {
    borderColor: PRIMARY,
    backgroundColor: 'rgba(10,132,255,0.07)',
  },
  cardGlow: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: PRIMARY,
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
  },

  // Avatar
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    flexShrink: 0,
  },
  avatarLetter: { fontSize: 18, fontWeight: '900' },

  // Card body
  cardBody:    { flex: 1, minWidth: 0 },
  cardNameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 3 },
  cardName:    { color: TEXT2, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  cardNameSelected: { color: TEXT1 },
  cardMeta:    { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardCode:    { color: TEXT3, fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  metaDot:     { width: 3, height: 3, borderRadius: 1.5, backgroundColor: TEXT3 },
  cardCity:    { color: TEXT3, fontSize: 11 },

  // Configured badge
  configBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    backgroundColor: 'rgba(48,209,88,0.12)',
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: 'rgba(48,209,88,0.3)',
    alignSelf: 'flex-start',
  },
  configTxt: { color: ACCENT, fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },

  // Radio
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: TEXT3,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
    flexShrink: 0,
  },
  radioDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: PRIMARY,
  },

  // Empty state
  emptyWrap: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: { fontSize: 36, marginBottom: 10 },
  emptyTxt:  { color: TEXT2, fontSize: 15, fontWeight: '700' },
  emptySub:  { color: TEXT3, fontSize: 12, marginTop: 4 },

  // Footer / button
  footer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 36 : 20,
    backgroundColor: BG,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  nextBtn: {
    height: 56,
    borderRadius: 16,
    backgroundColor: PRIMARY,
    overflow: 'hidden',
    shadowColor: PRIMARY,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  nextBtnOff: { opacity: 0.35, shadowOpacity: 0 },
  nextInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  nextTxt: { color: TEXT1, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },
  nextArrowWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextArrow: { color: TEXT1, fontSize: 16, fontWeight: '800' },
});
