/**
 * StaffSplashScreen.js — Step 1
 *
 * "Open Mobile App" — FACILITY OPS splash screen
 *
 * Image shows exactly:
 *  • Dark navy background
 *  • Large location-pin + QR code icon in the centre
 *  • Bold "FACILITY OPS" title
 *  • "Secure Staff Portal" subtitle
 *  • Loading bar at the bottom  "Initializing location services..."
 *  • Two buttons:  "Staff Login"  |  "Quick Scan"
 *
 * Props
 *   onStaffLogin()   — go to StaffLoginScreen
 *   onQuickScan()    — go directly to QR scanner (no location check)
 */

import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

// ─── Exact colours from the image ────────────────────────────────────────────
const BG        = '#0D1B2E';   // deep navy
const BG2       = '#112240';   // slightly lighter navy for card areas
const PRIMARY   = '#1565C0';   // the blue used in buttons
const PRIMARY_L = '#2196F3';   // lighter blue
const TEXT1     = '#FFFFFF';
const TEXT2     = '#90A4AE';
const TEXT3     = '#546E7A';
const BORDER    = '#1E3A6E';

// ─────────────────────────────────────────────────────────────────────────────
//  Animated loading bar  ("Initializing location services...")
// ─────────────────────────────────────────────────────────────────────────────
function LoadingBar() {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 1,
          duration: 2200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
        Animated.timing(anim, {
          toValue: 0,
          duration: 0,
          useNativeDriver: false,
        }),
      ]),
    ).start();
  }, [anim]);

  const width = anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <View style={lb.wrap}>
      <View style={lb.track}>
        <Animated.View style={[lb.fill, { width }]} />
      </View>
      <Text style={lb.label}>Initializing location services...</Text>
    </View>
  );
}

const lb = StyleSheet.create({
  wrap:  { width: '80%', alignItems: 'center' },
  track: { width: '100%', height: 3, backgroundColor: 'rgba(33,150,243,0.2)', borderRadius: 2, overflow: 'hidden', marginBottom: 8 },
  fill:  { height: '100%', backgroundColor: PRIMARY_L, borderRadius: 2 },
  label: { color: TEXT3, fontSize: 11, letterSpacing: 0.5 },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Centre icon — location pin + QR code badge (pure Views, no SVG)
// ─────────────────────────────────────────────────────────────────────────────
function CentreIcon() {
  return (
    <View style={ci.container}>
      {/* Outer glow circle */}
      <View style={ci.glowOuter}>
        <View style={ci.glowInner}>
          {/* Location pin body */}
          <View style={ci.pinBody}>
            {/* White inner circle of pin */}
            <View style={ci.pinHole} />
          </View>
          {/* Pin tail */}
          <View style={ci.pinTail} />
        </View>
      </View>

      {/* QR badge at bottom-right of the circle */}
      <View style={ci.qrBadge}>
        {/* QR code visual (3×3 grid) */}
        {[0,1,2].map(row => (
          <View key={row} style={ci.qrRow}>
            {[0,1,2].map(col => (
              <View
                key={col}
                style={[
                  ci.qrCell,
                  // Corner cells are filled, centre row/col is empty for QR look
                  (row === 1 && col === 1) ? ci.qrCellEmpty : ci.qrCellFilled,
                ]}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const ci = StyleSheet.create({
  container: { width: 140, height: 140, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  glowOuter: {
    width: 120, height: 120, borderRadius: 60,
    backgroundColor: 'rgba(21,101,192,0.15)',
    borderWidth: 1.5, borderColor: 'rgba(33,150,243,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  glowInner: {
    width: 88, height: 88, borderRadius: 44,
    backgroundColor: PRIMARY,
    alignItems: 'center', justifyContent: 'flex-start',
    paddingTop: 14,
    shadowColor: PRIMARY, shadowOpacity: 0.6, shadowRadius: 16, elevation: 10,
  },
  pinBody: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: TEXT1,
    alignItems: 'center', justifyContent: 'center',
  },
  pinHole: { width: 10, height: 10, borderRadius: 5, backgroundColor: PRIMARY },
  pinTail: { width: 4, height: 14, backgroundColor: TEXT1, borderRadius: 2, marginTop: 2 },
  qrBadge: {
    position: 'absolute', bottom: 2, right: 2,
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: PRIMARY_L,
    padding: 4,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 4, elevation: 4,
  },
  qrRow:        { flexDirection: 'row' },
  qrCell:       { width: 7, height: 7, margin: 0.5, borderRadius: 1 },
  qrCellFilled: { backgroundColor: TEXT1 },
  qrCellEmpty:  { backgroundColor: 'transparent' },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Main screen
// ─────────────────────────────────────────────────────────────────────────────
export default function StaffSplashScreen({ onStaffLogin, onQuickScan }) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 600, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    ]).start();
  }, [fadeAnim, slideAnim]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* Background gradient blobs */}
      <View style={s.blob1} />
      <View style={s.blob2} />
      <View style={s.blob3} />

      <Animated.View style={[s.content, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>

        {/* Centre Icon */}
        <CentreIcon />

        {/* Title */}
        <Text style={s.title}>FACILITY OPS</Text>
        <Text style={s.subtitle}>Secure Staff Portal</Text>

        {/* Loading bar */}
        <View style={s.loadingWrap}>
          <LoadingBar />
        </View>

        {/* Action buttons */}
        <View style={s.btnGroup}>
          {/* Staff Login — primary filled */}
          <TouchableOpacity
            style={s.staffLoginBtn}
            onPress={onStaffLogin}
            activeOpacity={0.84}>
            <Text style={s.staffLoginTxt}>Staff Login</Text>
          </TouchableOpacity>

          {/* Quick Scan — outlined ghost */}
          <TouchableOpacity
            style={s.quickScanBtn}
            onPress={onQuickScan}
            activeOpacity={0.84}>
            <Text style={s.quickScanTxt}>Quick Scan</Text>
          </TouchableOpacity>
        </View>

      </Animated.View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BG,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Background blobs
  blob1: { position: 'absolute', width: 280, height: 280, borderRadius: 140, backgroundColor: 'rgba(21,101,192,0.12)', top: -60, right: -80 },
  blob2: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(21,101,192,0.08)', bottom: 40, left: -60 },
  blob3: { position: 'absolute', width: 120, height: 120, borderRadius: 60,  backgroundColor: 'rgba(33,150,243,0.06)', top: '40%', right: 30 },

  content: {
    alignItems: 'center',
    paddingHorizontal: 36,
    width: '100%',
  },

  // Text
  title: {
    color: TEXT1,
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: 3,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    color: TEXT2,
    fontSize: 14,
    letterSpacing: 1,
    marginBottom: 36,
    textAlign: 'center',
  },

  // Loading bar
  loadingWrap: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 48,
  },

  // Buttons
  btnGroup: {
    width: '100%',
    gap: 14,
  },

  staffLoginBtn: {
    height: 54,
    borderRadius: 12,
    backgroundColor: PRIMARY_L,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: PRIMARY_L,
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 7,
  },
  staffLoginTxt: {
    color: TEXT1,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },

  quickScanBtn: {
    height: 54,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  quickScanTxt: {
    color: TEXT1,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
