/**
 * LoginScreen.js  —  MAX Hospital · Patient Delight & Helpdesk Management
 *
 * Premium redesign by DreamSol.
 * All original logic preserved; only the UI/styles have been reworked.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { AUTH_CONFIG } from '../config/authConfig';
import {
  loadRememberedUsername,
  performLogin,
  saveRememberedUsername,
  saveSession,
} from '../services/AuthService';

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
};

// Keep AUTH_CONFIG.COLORS alias for the small handful of places that read it.
const C = AUTH_CONFIG.COLORS;

// ─────────────────────────────────────────────────────────────────────────────
//  Animated Pulse Rings  (loop around the cross icon)
// ─────────────────────────────────────────────────────────────────────────────
function PulseRings() {
  const r1 = useRef(new Animated.Value(0)).current;
  const r2 = useRef(new Animated.Value(0)).current;
  const r3 = useRef(new Animated.Value(0)).current;

  const makeRing = (val, delay) =>
    Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(val, {
          toValue: 1,
          duration: 2000,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(val, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );

  useEffect(() => {
    const a1 = makeRing(r1, 0);
    const a2 = makeRing(r2, 600);
    const a3 = makeRing(r3, 1200);
    a1.start(); a2.start(); a3.start();
    return () => { a1.stop(); a2.stop(); a3.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ring = (val, baseSize) => {
    const scale = val.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] });
    const opacity = val.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 0.2, 0] });
    return (
      <Animated.View
        style={{
          position: 'absolute',
          width: baseSize,
          height: baseSize,
          borderRadius: baseSize / 2,
          borderWidth: 1.5,
          borderColor: DS.PRIMARY,
          opacity,
          transform: [{ scale }],
        }}
      />
    );
  };

  return (
    <View style={pr.wrap} pointerEvents="none">
      {ring(r1, 90)}
      {ring(r2, 90)}
      {ring(r3, 90)}
    </View>
  );
}

const pr = StyleSheet.create({
  wrap: {
    position: 'absolute',
    width: 160,
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Hospital Cross icon  (built from Views, no SVG needed)
// ─────────────────────────────────────────────────────────────────────────────
function HospitalCross({ size = 52 }) {
  const bar = size / 3;
  const full = size;
  return (
    <View style={{ width: full, height: full, alignItems: 'center', justifyContent: 'center' }}>
      {/* vertical bar */}
      <View
        style={{
          position: 'absolute',
          width: bar,
          height: full,
          borderRadius: bar / 2,
          backgroundColor: DS.TEXT1,
        }}
      />
      {/* horizontal bar */}
      <View
        style={{
          position: 'absolute',
          width: full,
          height: bar,
          borderRadius: bar / 2,
          backgroundColor: DS.TEXT1,
        }}
      />
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Outlined input field with animated focus glow
// ─────────────────────────────────────────────────────────────────────────────
function OutlinedField({
  label,
  placeholder,
  value,
  onChangeText,
  secureTextEntry,
  autoCapitalize = 'none',
  keyboardType = 'default',
  leadingIcon,
  trailing,
  onSubmitEditing,
  inputRef,
  error,
}) {
  const [focused, setFocused] = useState(false);
  const glowAnim = useRef(new Animated.Value(0)).current;

  const handleFocus = () => {
    setFocused(true);
    Animated.timing(glowAnim, { toValue: 1, duration: 200, useNativeDriver: false }).start();
  };
  const handleBlur = () => {
    setFocused(false);
    Animated.timing(glowAnim, { toValue: 0, duration: 200, useNativeDriver: false }).start();
  };

  const borderColor = error
    ? DS.DANGER
    : glowAnim.interpolate({ inputRange: [0, 1], outputRange: [DS.BORDER, DS.PRIMARY] });

  const shadowOpacity = glowAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.4] });

  return (
    <View style={of.outer}>
      <Text style={[of.label, error && { color: DS.DANGER }, focused && { color: DS.PRIMARY }]}>
        {label}
      </Text>
      <Animated.View
        style={[
          of.box,
          { borderColor, shadowColor: DS.PRIMARY, shadowOpacity, shadowRadius: 8, elevation: focused ? 4 : 0 },
        ]}>
        {leadingIcon && <View style={of.icon}>{leadingIcon}</View>}
        <TextInput
          ref={inputRef}
          style={of.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={DS.TEXT3}
          secureTextEntry={secureTextEntry}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          keyboardType={keyboardType}
          returnKeyType={secureTextEntry ? 'done' : 'next'}
          onSubmitEditing={onSubmitEditing}
          onFocus={handleFocus}
          onBlur={handleBlur}
          underlineColorAndroid="transparent"
        />
        {trailing && <View style={of.trailing}>{trailing}</View>}
      </Animated.View>
      {!!error && <Text style={of.error}>{error}</Text>}
    </View>
  );
}

const of = StyleSheet.create({
  outer: { marginBottom: 20 },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: DS.TEXT2,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    backgroundColor: DS.SURFACE2,
    paddingHorizontal: 14,
  },
  icon: { marginRight: 10 },
  trailing: { marginLeft: 8 },
  input: {
    flex: 1,
    color: DS.TEXT1,
    fontSize: 15,
    paddingVertical: 0,
  },
  error: { color: DS.DANGER, fontSize: 11, marginTop: 5, marginLeft: 2 },
});

// ─────────────────────────────────────────────────────────────────────────────
//  EyeToggle
// ─────────────────────────────────────────────────────────────────────────────
const EyeToggle = ({ visible, onPress }) => (
  <TouchableOpacity onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
    <Text style={{ fontSize: 18 }}>{visible ? '🙈' : '👁️'}</Text>
  </TouchableOpacity>
);

// ─────────────────────────────────────────────────────────────────────────────
//  PersonIcon & LockIcon (kept for interface compatibility)
// ─────────────────────────────────────────────────────────────────────────────
const PersonIcon = () => <Text style={{ fontSize: 17 }}>👤</Text>;
const LockIcon   = () => <Text style={{ fontSize: 17 }}>🔒</Text>;

// ─────────────────────────────────────────────────────────────────────────────
//  Logo Header (real image or fallback wordmark)
// ─────────────────────────────────────────────────────────────────────────────
const LogoHeader = () => {
  const { LOGO, APP_ICON, CLIENT_NAME } = AUTH_CONFIG;
  if (LOGO) {
    return (
      <View style={lh.wrap}>
        <Image source={LOGO} style={lh.logoImg} resizeMode="contain" />
        {APP_ICON && <Image source={APP_ICON} style={lh.appIconImg} resizeMode="contain" />}
      </View>
    );
  }
  return null; // The hero area renders its own wordmark when no image is set
};

const lh = StyleSheet.create({
  wrap:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  logoImg:    { width: 160, height: 48 },
  appIconImg: { width: 36, height: 36 },
});

// ─────────────────────────────────────────────────────────────────────────────
//  LoginScreen
// ─────────────────────────────────────────────────────────────────────────────
export default function LoginScreen({ onLoginSuccess }) {
  const [username, setUsername]         = useState('');
  const [password, setPassword]         = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember]         = useState(false);
  const [loading, setLoading]           = useState(false);
  const [banner, setBanner]             = useState(null); // {type, text}

  // Entry animation for the floating card
  const cardAnim = useRef(new Animated.Value(60)).current;
  const cardOpacity = useRef(new Animated.Value(0)).current;

  const passwordRef = useRef(null);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(cardAnim, { toValue: 0, duration: 500, delay: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(cardOpacity, { toValue: 1, duration: 500, delay: 300, useNativeDriver: true }),
    ]).start();
  }, [cardAnim, cardOpacity]);

  // Pre-fill remembered username
  useEffect(() => {
    let alive = true;
    loadRememberedUsername().then(saved => {
      if (!alive) { return; }
      if (saved) { setUsername(saved); setRemember(true); }
    });
    return () => { alive = false; };
  }, []);

  const showBanner = useCallback((type, text) => setBanner({ type, text }), []);

  const submit = useCallback(async () => {
    if (loading) { return; }
    setBanner(null);
    setLoading(true);
    try {
      const session = await performLogin(username, password);
      await saveRememberedUsername(remember ? username.trim() : '');
      await saveSession(session);
      if (onLoginSuccess) { onLoginSuccess(session); }
    } catch (e) {
      showBanner('error', e?.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [loading, username, password, remember, onLoginSuccess, showBanner]);

  const forgotPassword = useCallback(() => {
    Alert.alert(
      'Forgot Password',
      'Please contact your administrator or the MAX Hospital helpdesk to reset your password.',
      [{ text: 'OK' }],
      { cancelable: true },
    );
  }, []);

  const openDreamsol = useCallback(() => {
    Linking.openURL(AUTH_CONFIG.POWERED_BY_URL).catch(() => {});
  }, []);

  return (
    <View style={ls.root}>
      <StatusBar barStyle="light-content" backgroundColor={DS.BG} />

      {/* ── Background blobs ── */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={ls.bgBlob1} />
        <View style={ls.bgBlob2} />
        <View style={ls.bgBlob3} />
      </View>

      <KeyboardAvoidingView
        style={ls.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}>
        <ScrollView
          style={ls.flex}
          contentContainerStyle={ls.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>

          {/* ══════════════════════════════════════════════
              HERO AREA  (top ~40%)
          ══════════════════════════════════════════════ */}
          <View style={ls.hero}>
            {/* Optional real logo */}
            <LogoHeader />

            {/* Pulse rings + cross icon */}
            <View style={ls.crossContainer}>
              <PulseRings />
              <View style={ls.crossCircle}>
                <HospitalCross size={44} />
              </View>
            </View>

            <Text style={ls.heroTitle}>MAX</Text>
            <Text style={ls.heroTagline}>{AUTH_CONFIG.TAGLINE}</Text>
            <Text style={ls.heroSubtitle}>{AUTH_CONFIG.SUBTITLE}</Text>
          </View>

          {/* ══════════════════════════════════════════════
              FLOATING CARD  (bottom 65%)
          ══════════════════════════════════════════════ */}
          <Animated.View
            style={[
              ls.card,
              { transform: [{ translateY: cardAnim }], opacity: cardOpacity },
            ]}>

            <Text style={ls.cardHeading}>Sign In</Text>
            <Text style={ls.cardSub}>Enter your credentials to continue</Text>

            {/* Mobile / Employee ID */}
            <OutlinedField
              label="Mobile / Employee ID"
              placeholder="Enter your ID or mobile number"
              value={username}
              onChangeText={setUsername}
              keyboardType="email-address"
              leadingIcon={<PersonIcon />}
              onSubmitEditing={() => passwordRef.current?.focus()}
            />

            {/* Password */}
            <OutlinedField
              label="Password"
              placeholder="Enter your password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              leadingIcon={<LockIcon />}
              trailing={
                <EyeToggle
                  visible={showPassword}
                  onPress={() => setShowPassword(v => !v)}
                />
              }
              onSubmitEditing={submit}
              inputRef={passwordRef}
            />

            {/* Remember me + Forgot password */}
            <View style={ls.optionRow}>
              <TouchableOpacity
                style={ls.rememberRow}
                onPress={() => setRemember(v => !v)}
                activeOpacity={0.7}>
                <View style={[ls.checkbox, remember && ls.checkboxOn]}>
                  {remember && <Text style={ls.checkmark}>✓</Text>}
                </View>
                <Text style={ls.rememberTxt}>Remember Me</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={forgotPassword} hitSlop={{ top: 8, bottom: 8 }}>
                <Text style={ls.forgotTxt}>Forgot Password?</Text>
              </TouchableOpacity>
            </View>

            {/* Error / info banner */}
            {!!banner && (
              <View style={[ls.banner, banner.type === 'error' ? ls.bannerErr : ls.bannerInfo]}>
                <Text style={ls.bannerTxt}>
                  {banner.type === 'error' ? '⚠  ' : 'ℹ  '}{banner.text}
                </Text>
              </View>
            )}

            {/* Login button */}
            <TouchableOpacity
              style={[ls.loginBtn, loading && ls.loginBtnOff]}
              onPress={submit}
              disabled={loading}
              activeOpacity={0.82}>
              {loading
                ? <ActivityIndicator color={DS.TEXT1} size="small" />
                : <Text style={ls.loginBtnTxt}>Login</Text>}
            </TouchableOpacity>

            {/* Separator + Powered by */}
            <View style={ls.separator} />
            <View style={ls.footer}>
              <Text style={ls.footerPowered}>Powered by </Text>
              <TouchableOpacity onPress={openDreamsol}>
                <Text style={ls.footerBrand}>DreamSol</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>

        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Styles
// ─────────────────────────────────────────────────────────────────────────────
const ls = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: DS.BG },

  scroll: {
    flexGrow: 1,
    paddingBottom: 40,
  },

  // background blobs
  bgBlob1: {
    position: 'absolute', width: 320, height: 320, borderRadius: 160,
    backgroundColor: DS.PRIMARY_DK, opacity: 0.18,
    top: -100, right: -80,
  },
  bgBlob2: {
    position: 'absolute', width: 200, height: 200, borderRadius: 100,
    backgroundColor: DS.PRIMARY, opacity: 0.08,
    bottom: 100, left: -60,
  },
  bgBlob3: {
    position: 'absolute', width: 100, height: 100, borderRadius: 50,
    backgroundColor: DS.ACCENT, opacity: 0.07,
    top: '30%', right: 20,
  },

  // hero
  hero: {
    minHeight: 300,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
    paddingBottom: 40,
    paddingHorizontal: 20,
    backgroundColor: DS.BG,
  },
  crossContainer: {
    width: 160,
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  crossCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: DS.PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: DS.PRIMARY,
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 12,
  },
  heroTitle: {
    fontSize: 44,
    fontWeight: '900',
    color: DS.TEXT1,
    letterSpacing: 6,
    marginBottom: 6,
  },
  heroTagline: {
    fontSize: 14,
    fontWeight: '700',
    color: DS.PRIMARY,
    textAlign: 'center',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  heroSubtitle: {
    fontSize: 12,
    color: DS.TEXT2,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 10,
  },

  // floating card
  card: {
    marginHorizontal: 16,
    backgroundColor: DS.SURFACE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    borderWidth: 1,
    borderColor: DS.BORDER,
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 24,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    elevation: 12,
  },
  cardHeading: {
    fontSize: 24,
    fontWeight: '800',
    color: DS.TEXT1,
    marginBottom: 4,
  },
  cardSub: {
    fontSize: 13,
    color: DS.TEXT2,
    marginBottom: 28,
  },

  // remember / forgot
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  rememberRow: { flexDirection: 'row', alignItems: 'center' },
  checkbox: {
    width: 20, height: 20, borderRadius: 5,
    borderWidth: 1.5, borderColor: DS.BORDER,
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: DS.PRIMARY, borderColor: DS.PRIMARY },
  checkmark: { color: DS.TEXT1, fontSize: 12, fontWeight: '900', lineHeight: 14 },
  rememberTxt: { color: DS.TEXT2, fontSize: 13, marginLeft: 8 },
  forgotTxt:   { color: DS.PRIMARY, fontSize: 13, fontWeight: '600' },

  // banner
  banner: {
    borderRadius: 10, padding: 12, marginBottom: 16,
    borderWidth: 1,
  },
  bannerErr: {
    backgroundColor: 'rgba(255,69,58,0.1)',
    borderColor: 'rgba(255,69,58,0.3)',
  },
  bannerInfo: {
    backgroundColor: 'rgba(10,132,255,0.1)',
    borderColor: 'rgba(10,132,255,0.3)',
  },
  bannerTxt: { color: DS.TEXT1, fontSize: 13, textAlign: 'center', lineHeight: 18 },

  // login button
  loginBtn: {
    height: 56,
    borderRadius: 16,
    backgroundColor: DS.PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: DS.PRIMARY,
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 8,
  },
  loginBtnOff: { opacity: 0.55 },
  loginBtnTxt: {
    color: DS.TEXT1,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.6,
  },

  // footer
  separator: {
    height: 1,
    backgroundColor: DS.BORDER,
    marginTop: 24,
    marginBottom: 16,
    marginHorizontal: 20,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerPowered: { color: DS.TEXT3, fontSize: 12 },
  footerBrand:   { color: DS.TEXT2, fontSize: 12, fontWeight: '700' },
});
