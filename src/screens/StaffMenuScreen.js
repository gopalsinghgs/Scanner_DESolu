/**
 * StaffMenuScreen.js — Step 3 (Staff flow)
 *
 * "Menu → QR Code By Location"
 *
 * Image shows exactly:
 *  • Simple dark background
 *  • Hamburger icon top-left
 *  • "Menu" header title
 *  • ONE prominent blue highlighted button: "QR Code By Location"
 *    (with QR icon, blue background/border, clearly the main action)
 *  • "Location Access Required" modal appears when GPS is off
 *
 * This is the STAFF-ONLY simplified menu.
 * It does NOT show admin items (Hospital Directory, Reports, etc.)
 *
 * Props
 *   session    — { username, displayName, assignedUnit }
 *   onQRByLocation()   — navigate to QRByLocationScreen
 *   onLogout()         — back to entry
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

// ─── Design tokens (matches image — dark navy) ────────────────────────────────
const BG        = '#0A1628';
const CARD      = '#102B52';
const PRIMARY   = '#1565C0';
const PRIMARY_L = '#2196F3';
const BORDER    = '#1E3A6E';
const TEXT1     = '#FFFFFF';
const TEXT2     = '#90A4AE';
const TEXT3     = '#4A6480';
const DANGER    = '#EF5350';

export default function StaffMenuScreen({ session, onQRByLocation, onLogout, onBack }) {
  const headerAnim  = useRef(new Animated.Value(0)).current;
  const btnAnim     = useRef(new Animated.Value(30)).current;
  const btnOpac     = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.timing(headerAnim, { toValue: 1, duration: 280, useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(btnAnim, { toValue: 0, duration: 320, easing: Easing.out(Easing.ease), useNativeDriver: true }),
        Animated.timing(btnOpac, { toValue: 1, duration: 320, useNativeDriver: true }),
      ]),
    ]).start();
  }, [headerAnim, btnAnim, btnOpac]);

  const displayName = session?.displayName || session?.username || 'Staff';
  const unitName    = session?.assignedUnit?.hospitalName || null;

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* ── Header (matches image) ── */}
      <Animated.View style={[s.header, { opacity: headerAnim }]}>
        {/* Hamburger icon */}
        {/* <View style={s.hamburger}>
          <View style={s.hLine} />
          <View style={s.hLine} />
          <View style={s.hLine} />
        </View> */}
        {/* Back button */}
           <TouchableOpacity style={s.backBtn} onPress={onBack} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Text style={{color:'white', fontSize:18,fontWeight:'500'}}>‹  Back</Text>
            </TouchableOpacity>
        <Text style={s.headerTitle}>Menu</Text>
        {/* Avatar */}
        <View style={s.avatar}>
          <Text style={s.avatarTxt}>{displayName.charAt(0).toUpperCase()}</Text>
        </View>
      </Animated.View>

      {/* ── Welcome strip with assigned unit ── */}
      <View style={s.welcomeStrip}>
        <Text style={s.welcomeTxt}>
          Welcome, <Text style={s.welcomeName}>{displayName}</Text>
        </Text>
        {!!unitName && (
          <Text style={s.unitTxt}>📍 {unitName}</Text>
        )}
      </View>

      {/* ── Body ── */}
      <View style={s.body}>

        {/* Section label */}
        <Text style={s.sectionLbl}>QUICK ACTIONS</Text>

        {/* QR Code By Location — the MAIN prominent button (matches image Step 3) */}
        <Animated.View style={{ transform: [{ translateY: btnAnim }], opacity: btnOpac }}>
          <TouchableOpacity
            style={s.qrBtn}
            onPress={onQRByLocation}
            activeOpacity={0.84}>
            {/* Left accent bar */}
            <View style={s.qrAccentBar} />
            {/* Icon */}
            <View style={s.qrIconWrap}>
              <Text style={s.qrIcon}>📲</Text>
            </View>
            {/* Text */}
            <View style={s.qrTextWrap}>
              <Text style={s.qrTitle}>QR Code By Location</Text>
              <Text style={s.qrSubtitle}>Scan QR code with GPS verification</Text>
            </View>
            {/* Arrow */}
            <View style={s.qrArrowWrap}>
              <Text style={s.qrArrow}>›</Text>
            </View>
          </TouchableOpacity>
        </Animated.View>

        {/* Info card — explains what happens next */}
        <Animated.View style={[s.infoCard, { opacity: btnOpac }]}>
          <Text style={s.infoText}>
            Tap <Text style={s.infoBold}>QR Code By Location</Text> to verify your location
            and scan hospital QR codes. Location services must be enabled.
          </Text>
        </Animated.View>

      </View>

      {/* ── Footer: logout ── */}
      <View style={s.footer}>
        <TouchableOpacity style={s.logoutBtn} onPress={onLogout} activeOpacity={0.8}>
          <Text style={s.logoutTxt}>↩  Logout</Text>
        </TouchableOpacity>
        <Text style={s.footerPowered}>Powered by DreamSol TeleSolutions Pvt. Ltd.</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PRIMARY,
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 16, paddingHorizontal: 20,
  },
  hamburger:  { gap: 4 },
  hLine:      { width: 20, height: 2.5, borderRadius: 1.5, backgroundColor: TEXT1 },
  headerTitle:{ color: TEXT1, fontSize: 18, fontWeight: '800' },
  avatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarTxt: { color: TEXT1, fontSize: 14, fontWeight: '900' },

  // Welcome strip
  welcomeStrip: {
    backgroundColor: CARD, paddingHorizontal: 20, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: BORDER,
  },
  welcomeTxt:  { color: TEXT2, fontSize: 13 },
  welcomeName: { color: PRIMARY_L, fontWeight: '800' },
  unitTxt:     { color: TEXT3, fontSize: 11, marginTop: 3 },

  // Body
  body: { flex: 1, padding: 20 },
  sectionLbl: {
    color: TEXT2, fontSize: 11, fontWeight: '800',
    letterSpacing: 1.5, textTransform: 'uppercase',
    marginBottom: 14, marginTop: 4,
  },

  // QR Button — prominent blue highlighted (matches image Step 3)
  qrBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(33,150,243,0.12)',
    borderRadius: 14, borderWidth: 1.5, borderColor: PRIMARY_L,
    padding: 16, gap: 14, overflow: 'hidden',
    shadowColor: PRIMARY_L, shadowOpacity: 0.3, shadowRadius: 12, elevation: 6,
  },
  qrAccentBar: {
    position: 'absolute', left: 0, top: 0, bottom: 0,
    width: 4, backgroundColor: PRIMARY_L,
  },
  qrIconWrap: {
    width: 48, height: 48, borderRadius: 14,
    backgroundColor: 'rgba(33,150,243,0.2)',
    borderWidth: 1, borderColor: 'rgba(33,150,243,0.5)',
    alignItems: 'center', justifyContent: 'center',
  },
  qrIcon:    { fontSize: 22 },
  qrTextWrap:{ flex: 1 },
  qrTitle:   { color: TEXT1, fontSize: 15, fontWeight: '800', marginBottom: 3 },
  qrSubtitle:{ color: TEXT2, fontSize: 12 },
  qrArrowWrap:{
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: PRIMARY_L,
    alignItems: 'center', justifyContent: 'center',
  },
  qrArrow: { color: TEXT1, fontSize: 20, fontWeight: '800', lineHeight: 24 },

  // Info card
  infoCard: {
    marginTop: 16, backgroundColor: CARD, borderRadius: 12,
    borderWidth: 1, borderColor: BORDER, padding: 14,
  },
  infoText:  { color: TEXT3, fontSize: 12, lineHeight: 18 },
  infoBold:  { color: TEXT2, fontWeight: '700' },

  // Footer
  footer: {
    paddingHorizontal: 20, paddingVertical: 14,
    paddingBottom: Platform.OS === 'ios' ? 32 : 14,
    borderTopWidth: 1, borderTopColor: BORDER,
    alignItems: 'center', gap: 8,
  },
  logoutBtn:     { paddingVertical: 8, paddingHorizontal: 24 },
  logoutTxt:     { color: DANGER, fontSize: 13, fontWeight: '700' },
  footerPowered: { color: TEXT3, fontSize: 11 },
});
