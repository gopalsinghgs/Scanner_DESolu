/**
 * HomeScreen.js
 *
 * Landing screen — the user sees two clearly labelled options:
 *
 *   1. "Scan QR Code"           — standard scan, camera permission only
 *   2. "Scan QR by Location"    — scan that is locked to a configured GPS radius
 *
 * Props
 *   onStartScan()         — navigate to the plain QR scanner
 *   onStartLocationScan() — navigate to the location-based QR scanner
 */

import React from 'react';
import {
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

// ─── individual menu card ─────────────────────────────────────────────────────

const MenuCard = ({icon, title, description, accent, onPress}) => (
  <TouchableOpacity
    style={[styles.card, {borderColor: accent + '55'}]}
    onPress={onPress}
    activeOpacity={0.75}>
    <View style={[styles.cardIconWrap, {backgroundColor: accent + '22'}]}>
      <Text style={styles.cardIcon}>{icon}</Text>
    </View>
    <View style={styles.cardBody}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardDesc}>{description}</Text>
    </View>
    <Text style={[styles.chevron, {color: accent}]}>›</Text>
  </TouchableOpacity>
);

// ─── screen ───────────────────────────────────────────────────────────────────

const HomeScreen = ({onStartScan, onStartLocationScan}) => (
  <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="light-content" backgroundColor="#0d0d18" />

    {/* ── Top hero area ── */}
    <View style={styles.hero}>
      <Text style={styles.heroIcon}>▣</Text>
      <Text style={styles.heroTitle}>QR Scanner</Text>
      <Text style={styles.heroSubtitle}>
        Choose how you want to scan your QR code
      </Text>
    </View>

    {/* ── Menu label ── */}
    <Text style={styles.sectionLabel}>SELECT AN OPTION</Text>

    {/* ── Menu cards ── */}
    <View style={styles.menu}>
      <MenuCard
        icon="📷"
        title="Scan QR Code"
        description="Open the camera and scan any QR code instantly"
        accent="#00C853"
        onPress={onStartScan}
      />

      <MenuCard
        icon="📍"
        title="Scan QR by Location"
        description="Scan a QR code only when you are within the allowed GPS radius"
        accent="#2979FF"
        onPress={onStartLocationScan}
      />
    </View>

    {/* ── Footer note ── */}
    <Text style={styles.footer}>
      Both modes require camera access.{'\n'}Location scan also uses GPS.
    </Text>
  </SafeAreaView>
);

// ─── styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#0d0d18',
  },

  // hero
  hero: {
    alignItems: 'center',
    paddingTop: 48,
    paddingBottom: 32,
    paddingHorizontal: 24,
  },
  heroIcon: {
    fontSize: 76,
    color: '#00C853',
    marginBottom: 10,
  },
  heroTitle: {
    fontSize: 30,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  heroSubtitle: {
    fontSize: 15,
    color: '#7a7a9a',
    textAlign: 'center',
    lineHeight: 22,
  },

  // section label
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#555577',
    letterSpacing: 1.4,
    marginLeft: 24,
    marginBottom: 10,
  },

  // menu
  menu: {
    paddingHorizontal: 16,
    gap: 12,
  },

  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#16162a',
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 16,
    // shadow
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: {width: 0, height: 4},
    elevation: 5,
  },
  cardIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  cardIcon: {
    fontSize: 26,
  },
  cardBody: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 4,
  },
  cardDesc: {
    fontSize: 13,
    color: '#7a7a9a',
    lineHeight: 18,
  },
  chevron: {
    fontSize: 26,
    fontWeight: '300',
    marginLeft: 8,
  },

  // footer
  footer: {
    marginTop: 32,
    fontSize: 12,
    color: '#444466',
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 24,
  },
});

export default HomeScreen;
