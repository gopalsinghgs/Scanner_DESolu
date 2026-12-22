/**
 * AppEntryScreen.js
 *
 * The very first screen when the app launches.
 * Shows two options:
 *   1. "Admin Login"  → AdminLoginScreen (hospital polygon config flow)
 *   2. "Staff Login"  → StaffSplashScreen → StaffLoginScreen (QR by location flow)
 *
 * Props
 *   onAdminLogin()  — go to AdminLoginScreen
 *   onStaffLogin()  — go to StaffSplashScreen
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

const BG        = '#0A1628';
const PRIMARY   = '#1565C0';
const PRIMARY_L = '#2196F3';
const TEXT1     = '#FFFFFF';
const TEXT2     = '#90A4AE';
const TEXT3     = '#546E7A';
const BORDER    = '#1E3A6E';
const CARD      = '#102B52';

export default function AppEntryScreen({ onAdminLogin, onStaffLogin }) {
  const logoAnim  = useRef(new Animated.Value(0)).current;
  const card1Anim = useRef(new Animated.Value(40)).current;
  const card2Anim = useRef(new Animated.Value(60)).current;
  const fadeAnim  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(logoAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(card1Anim, { toValue: 0, duration: 380, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      ]),
      Animated.timing(card2Anim, { toValue: 0, duration: 380, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    ]).start();
  }, [logoAnim, card1Anim, card2Anim, fadeAnim]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* Background blobs */}
      <View style={s.blob1} />
      <View style={s.blob2} />
      <View style={s.blob3} />

      {/* Logo */}
      <Animated.View style={[s.logoWrap, { opacity: fadeAnim, transform: [{ scale: logoAnim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}>
        <View style={s.logoCircle}>
          <View style={s.crossH} />
          <View style={s.crossV} />
        </View>
        <View style={s.logoTextWrap}>
          <Text style={s.brandName}>DreamSol</Text>
          <Text style={s.brandSub}>Patient Feedback Portal</Text>
        </View>
      </Animated.View>

      {/* Welcome text */}
      <Animated.View style={{ opacity: fadeAnim, alignItems: 'center', marginBottom: 36 }}>
        <Text style={s.welcomeTitle}>Welcome</Text>
        <Text style={s.welcomeSub}>Choose how you'd like to sign in</Text>
      </Animated.View>

      {/* Admin Login card */}
      <Animated.View style={[s.optionCard, { transform: [{ translateY: card1Anim }], opacity: fadeAnim }]}>
        <TouchableOpacity
          style={s.optionBtn}
          onPress={onAdminLogin}
          activeOpacity={0.84}>
          <View style={s.optionIconWrap}>
            {/* Shield icon */}
            <Text style={s.optionIcon}>🛡️</Text>
          </View>
          <View style={s.optionText}>
            <Text style={s.optionTitle}>Admin Login</Text>
            <Text style={s.optionDesc}>Hospital polygon configuration & management</Text>
          </View>
          <Text style={s.optionArrow}>›</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Staff Login card */}
      <Animated.View style={[s.optionCard, { transform: [{ translateY: card2Anim }], opacity: fadeAnim }]}>
        <TouchableOpacity
          style={[s.optionBtn, s.optionBtnStaff]}
          onPress={onStaffLogin}
          activeOpacity={0.84}>
          <View style={[s.optionIconWrap, s.optionIconWrapStaff]}>
            <Text style={s.optionIcon}>👤</Text>
          </View>
          <View style={s.optionText}>
            <Text style={s.optionTitle}>Staff Login</Text>
            <Text style={s.optionDesc}>QR code scanning by location verification</Text>
          </View>
          <Text style={s.optionArrow}>›</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Footer */}
      <Animated.View style={{ opacity: fadeAnim, marginTop: 32 }}>
        <Text style={s.footer}>Powered by  DreamSol TeleSolutions Pvt. Ltd.</Text>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1, backgroundColor: BG,
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 24,
  },

  // Blobs
  blob1: { position: 'absolute', width: 320, height: 320, borderRadius: 160, backgroundColor: '#0D47A1', opacity: 0.2, top: -100, right: -80 },
  blob2: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: '#1565C0', opacity: 0.15, bottom: -40, left: -60 },
  blob3: { position: 'absolute', width: 100, height: 100, borderRadius: 50,  backgroundColor: '#2196F3', opacity: 0.08, top: '35%', right: 20 },

  // Logo
  logoWrap: {
    flexDirection: 'row', alignItems: 'center',
    marginBottom: 32, gap: 14,
  },
  logoCircle: {
    width: 60, height: 60, borderRadius: 30,
    backgroundColor: PRIMARY_L,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: PRIMARY_L, shadowOpacity: 0.5, shadowRadius: 14, elevation: 8,
  },
  crossH: { position: 'absolute', width: 28, height: 6, borderRadius: 3, backgroundColor: TEXT1 },
  crossV: { position: 'absolute', width: 6, height: 28, borderRadius: 3, backgroundColor: TEXT1 },
  logoTextWrap: {},
  brandName: { color: TEXT1, fontSize: 24, fontWeight: '900', letterSpacing: 0.5 },
  brandSub:  { color: TEXT2, fontSize: 12, marginTop: 2 },

  // Welcome
  welcomeTitle: { color: TEXT1, fontSize: 28, fontWeight: '900', marginBottom: 8, textAlign: 'center' },
  welcomeSub:   { color: TEXT2, fontSize: 14, textAlign: 'center' },

  // Option cards
  optionCard: { width: '100%', marginBottom: 14 },
  optionBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: CARD,
    borderRadius: 16, borderWidth: 1.5, borderColor: BORDER,
    padding: 18, gap: 14,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, elevation: 6,
  },
  optionBtnStaff: {
    backgroundColor: 'rgba(21,101,192,0.2)',
    borderColor: PRIMARY_L,
  },
  optionIconWrap: {
    width: 48, height: 48, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: BORDER,
  },
  optionIconWrapStaff: {
    backgroundColor: 'rgba(33,150,243,0.2)',
    borderColor: 'rgba(33,150,243,0.5)',
  },
  optionIcon: { fontSize: 22 },
  optionText: { flex: 1 },
  optionTitle:  { color: TEXT1, fontSize: 16, fontWeight: '800', marginBottom: 4 },
  optionDesc:   { color: TEXT2, fontSize: 12, lineHeight: 17 },
  optionArrow:  { color: TEXT2, fontSize: 24, fontWeight: '600' },

  // Footer
  footer: { color: TEXT3, fontSize: 11, textAlign: 'center' },
});
