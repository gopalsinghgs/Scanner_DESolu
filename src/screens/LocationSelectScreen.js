/**
 * LocationSelectScreen.js
 *
 * Shown immediately after the splash screen.
 * The user picks their current location from a categorised dropdown list
 * (Hospital A, Hospital B, Clinic A, Lab A, etc.).
 *
 * On selection → navigates to MapScreen, centred on that location.
 *
 * DESIGN
 *   • Dark card design consistent with the rest of the app
 *   • Grouped by category with section headers
 *   • Search filter bar to quickly find a location
 *   • Each row shows: icon  |  name  |  category badge  |  address
 *   • Selected item gets a green accent ring
 *   • "Confirm & Open Map" CTA at the bottom
 *
 * Props
 *   onLocationSelected(location) — called with the full location object
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  FlatList,
  Platform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LOCATIONS, getLocationsByCategory } from '../data/locations';

const { width: SW } = Dimensions.get('window');

// ─────────────────────────────────────────────────────────────────────────────
// Category section header
// ─────────────────────────────────────────────────────────────────────────────
const SectionHeader = ({ title, count }) => (
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionTitle}>{title.toUpperCase()}</Text>
    <View style={styles.sectionCountBadge}>
      <Text style={styles.sectionCountText}>{count}</Text>
    </View>
  </View>
);

// ─────────────────────────────────────────────────────────────────────────────
// Individual location row
// ─────────────────────────────────────────────────────────────────────────────
const LocationRow = ({ item, isSelected, onPress }) => {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePress = useCallback(() => {
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.97, duration: 80, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 5, useNativeDriver: true }),
    ]).start();
    onPress(item);
  }, [item, onPress, scale]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity
        style={[
          styles.locationRow,
          isSelected && styles.locationRowSelected,
          { borderLeftColor: item.color },
        ]}
        onPress={handlePress}
        activeOpacity={0.75}>

        {/* Icon circle */}
        <View style={[styles.iconCircle, { backgroundColor: item.color + '22' }]}>
          <Text style={styles.iconText}>{item.icon}</Text>
        </View>

        {/* Text block */}
        <View style={styles.rowBody}>
          <View style={styles.rowTitleRow}>
            <Text style={[styles.rowName, isSelected && styles.rowNameSelected]}>
              {item.name}
            </Text>
            <View style={[styles.categoryBadge, { backgroundColor: item.color + '22' }]}>
              <Text style={[styles.categoryBadgeText, { color: item.color }]}>
                {item.category}
              </Text>
            </View>
          </View>
          <Text style={styles.rowAddress} numberOfLines={2}>
            {item.address}
          </Text>
          <Text style={styles.rowCoords}>
            {item.latitude.toFixed(4)}°N, {item.longitude.toFixed(4)}°E
            {'  ·  '}±{item.allowedRadius} m zone
          </Text>
        </View>

        {/* Selection indicator */}
        <View style={[
          styles.selectDot,
          isSelected && { backgroundColor: item.color, borderColor: item.color },
        ]}>
          {isSelected && <Text style={styles.selectDotTick}>✓</Text>}
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Main screen
// ─────────────────────────────────────────────────────────────────────────────
const LocationSelectScreen = ({ onLocationSelected }) => {
  const [selectedId, setSelectedId] = useState(null);
  const [searchText, setSearchText] = useState('');
  const confirmScale = useRef(new Animated.Value(1)).current;

  // ── Filter locations by search text ─────────────────────────────────────
  const filteredSections = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) { return getLocationsByCategory(); }

    const filtered = LOCATIONS.filter(
      loc =>
        loc.name.toLowerCase().includes(q) ||
        loc.category.toLowerCase().includes(q) ||
        loc.address.toLowerCase().includes(q),
    );
    // Re-group filtered results
    const map = {};
    filtered.forEach(loc => {
      if (!map[loc.category]) { map[loc.category] = []; }
      map[loc.category].push(loc);
    });
    return Object.entries(map).map(([category, items]) => ({ category, items }));
  }, [searchText]);

  // ── Build flat list data from sections ───────────────────────────────────
  const listData = useMemo(() => {
    const rows = [];
    filteredSections.forEach(section => {
      rows.push({ type: 'header', key: `header_${section.category}`, ...section });
      section.items.forEach(item => {
        rows.push({ type: 'item', key: item.id, item });
      });
    });
    return rows;
  }, [filteredSections]);

  const handleSelect = useCallback((location) => {
    setSelectedId(location.id);
  }, []);

  const handleConfirm = useCallback(() => {
    if (!selectedId) { return; }
    const loc = LOCATIONS.find(l => l.id === selectedId);
    if (!loc) { return; }

    Animated.sequence([
      Animated.timing(confirmScale, { toValue: 0.93, duration: 100, useNativeDriver: true }),
      Animated.spring(confirmScale, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start(() => {
      onLocationSelected(loc);
    });
  }, [selectedId, confirmScale, onLocationSelected]);

  const selectedLocation = selectedId ? LOCATIONS.find(l => l.id === selectedId) : null;

  const renderItem = useCallback(({ item: row }) => {
    if (row.type === 'header') {
      return <SectionHeader title={row.category} count={row.items.length} />;
    }
    return (
      <LocationRow
        item={row.item}
        isSelected={row.item.id === selectedId}
        onPress={handleSelect}
      />
    );
  }, [selectedId, handleSelect]);

  const keyExtractor = useCallback((row) => row.key, []);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#060614" />

      {/* ════════════════════════ HEADER ════════════════════════════ */}
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Text style={styles.headerIconText}>📍</Text>
        </View>
        <View style={styles.headerTextBlock}>
          <Text style={styles.headerTitle}>Select Your Location</Text>
          <Text style={styles.headerSub}>
            Choose the site where you will scan QR codes
          </Text>
        </View>
      </View>

      {/* ════════════════════════ SEARCH BAR ════════════════════════ */}
      <View style={styles.searchWrap}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.searchInput}
          value={searchText}
          onChangeText={setSearchText}
          placeholder="Search hospitals, clinics, labs…"
          placeholderTextColor="#555577"
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
        />
        {searchText.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearchText('')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.searchClear}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ════════════════════════ RESULTS COUNT ═════════════════════ */}
      <View style={styles.resultsMeta}>
        <Text style={styles.resultsMetaText}>
          {listData.filter(r => r.type === 'item').length} location
          {listData.filter(r => r.type === 'item').length !== 1 ? 's' : ''}
          {searchText ? ' found' : ' available'}
        </Text>
      </View>

      {/* ════════════════════════ LIST ══════════════════════════════ */}
      <FlatList
        data={listData}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyIcon}>🔍</Text>
            <Text style={styles.emptyTitle}>No locations found</Text>
            <Text style={styles.emptySub}>
              Try a different search term
            </Text>
          </View>
        }
      />

      {/* ════════════════════════ BOTTOM CTA ════════════════════════ */}
      <View style={styles.bottomBar}>
        {/* Selected preview */}
        {selectedLocation ? (
          <View style={styles.selectedPreview}>
            <View style={[
              styles.selectedPreviewIcon,
              { backgroundColor: selectedLocation.color + '22' },
            ]}>
              <Text style={styles.selectedPreviewIconText}>{selectedLocation.icon}</Text>
            </View>
            <View style={styles.selectedPreviewBody}>
              <Text style={styles.selectedPreviewName}>{selectedLocation.name}</Text>
              <Text style={styles.selectedPreviewAddr} numberOfLines={1}>
                {selectedLocation.address}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.noSelectionHint}>
            <Text style={styles.noSelectionText}>
              Tap a location above to select it
            </Text>
          </View>
        )}

        {/* Confirm button */}
        <Animated.View style={{ transform: [{ scale: confirmScale }] }}>
          <TouchableOpacity
            style={[
              styles.confirmBtn,
              !selectedId && styles.confirmBtnDisabled,
              selectedLocation && { backgroundColor: selectedLocation.color },
            ]}
            onPress={handleConfirm}
            disabled={!selectedId}
            activeOpacity={0.85}>
            <Text style={styles.confirmBtnIcon}>🗺️</Text>
            <Text style={styles.confirmBtnText}>Open Map</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </SafeAreaView>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────
const BG       = '#060614';
const CARD     = '#0d0d1e';
const CARD2    = '#111128';
const WHITE    = '#ffffff';
const GREY     = '#7a7a9a';
const BORDER   = 'rgba(255,255,255,0.07)';
const GREEN    = '#00C853';

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },

  // ── Header ───────────────────────────────────────────────────────────────
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 12 : 8,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    backgroundColor: '#0a0a1a',
    gap: 12,
  },
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,200,83,0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,200,83,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconText: { fontSize: 22 },
  headerTextBlock: { flex: 1 },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: WHITE,
    letterSpacing: 0.3,
  },
  headerSub: {
    fontSize: 12,
    color: GREY,
    marginTop: 3,
  },

  // ── Search ───────────────────────────────────────────────────────────────
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD2,
    marginHorizontal: 12,
    marginTop: 12,
    marginBottom: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 10 : 4,
    gap: 8,
  },
  searchIcon: { fontSize: 15 },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: WHITE,
    padding: 0,
  },
  searchClear: { fontSize: 13, color: GREY, paddingHorizontal: 4 },

  // ── Results meta ─────────────────────────────────────────────────────────
  resultsMeta: {
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  resultsMetaText: {
    fontSize: 11,
    color: '#444466',
    fontWeight: '600',
    letterSpacing: 0.5,
  },

  // ── List ─────────────────────────────────────────────────────────────────
  list: { flex: 1 },
  listContent: {
    paddingHorizontal: 12,
    paddingBottom: 12,
  },

  // ── Section header ───────────────────────────────────────────────────────
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 16,
    paddingBottom: 6,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#555577',
    letterSpacing: 1.6,
  },
  sectionCountBadge: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  sectionCountText: {
    fontSize: 10,
    color: '#555577',
    fontWeight: '700',
  },

  // ── Location row ─────────────────────────────────────────────────────────
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    borderLeftWidth: 3,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
  locationRowSelected: {
    backgroundColor: '#0d1a0d',
    borderColor: 'rgba(0,200,83,0.25)',
  },

  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconText: { fontSize: 20 },

  rowBody: { flex: 1 },
  rowTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  rowName: {
    fontSize: 15,
    fontWeight: '700',
    color: WHITE,
    flexShrink: 1,
  },
  rowNameSelected: { color: GREEN },

  categoryBadge: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 0,
  },
  categoryBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },

  rowAddress: {
    fontSize: 12,
    color: GREY,
    lineHeight: 17,
    marginBottom: 3,
  },
  rowCoords: {
    fontSize: 10,
    color: '#444466',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  selectDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#333355',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  selectDotTick: {
    fontSize: 12,
    color: WHITE,
    fontWeight: '800',
  },

  // ── Empty ────────────────────────────────────────────────────────────────
  emptyWrap: {
    alignItems: 'center',
    paddingTop: 60,
    paddingHorizontal: 32,
  },
  emptyIcon: { fontSize: 44, marginBottom: 12 },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: WHITE,
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 14,
    color: GREY,
    textAlign: 'center',
  },

  // ── Bottom bar ───────────────────────────────────────────────────────────
  bottomBar: {
    backgroundColor: '#0a0a1a',
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 32 : 14,
    gap: 10,
  },

  selectedPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  selectedPreviewIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedPreviewIconText: { fontSize: 18 },
  selectedPreviewBody: { flex: 1 },
  selectedPreviewName: {
    fontSize: 14,
    fontWeight: '700',
    color: WHITE,
  },
  selectedPreviewAddr: {
    fontSize: 11,
    color: GREY,
    marginTop: 1,
  },

  noSelectionHint: {
    paddingVertical: 6,
    alignItems: 'center',
  },
  noSelectionText: {
    fontSize: 13,
    color: '#333355',
    fontStyle: 'italic',
  },

  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GREEN,
    borderRadius: 14,
    paddingVertical: 15,
    gap: 10,
    elevation: 6,
    shadowColor: GREEN,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  confirmBtnDisabled: {
    backgroundColor: '#1a1a2e',
    shadowOpacity: 0,
    elevation: 0,
  },
  confirmBtnIcon: { fontSize: 20 },
  confirmBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: WHITE,
    letterSpacing: 0.3,
  },
});

export default LocationSelectScreen;
