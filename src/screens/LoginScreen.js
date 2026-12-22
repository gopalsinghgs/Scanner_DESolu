/**
 * LoginScreen.js  —  Single Unified Login
 *
 * ONE login form for everyone.
 * After the user submits, the app silently detects the role:
 *
 *   isAdmin(username)  →  true  →  Admin flow  (polygon config portal)
 *   isAdmin(username)  →  false →  Staff flow  (QR by location)
 *
 * Role detection rules (demo / no-backend mode):
 *   • username === 'admin'              → admin
 *   • username starts with 'admin'      → admin
 *   • server returns role: 'admin'      → admin (real-API mode)
 *   • everything else                   → staff
 *
 * STAFF POST-LOGIN (Step 2 from images):
 *   • Show "Login Successful!" green card
 *   • Silently fetch assigned hospital unit in background
 *   • Show  Staff name + Assigned Unit name
 *   • 2-second countdown bar → auto-navigate to StaffMenuScreen
 *
 * ADMIN POST-LOGIN:
 *   • Show brief blue "Admin Login Successful!" card
 *   • 1 second → navigate to Admin MenuScreen
 *
 * Props
 *   onAdminLoginSuccess(session)   – session has { username, displayName, role:'admin' }
 *   onStaffLoginSuccess(session)   – session has { username, displayName, assignedUnit }
 */

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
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

import { AUTH_CONFIG }            from '../config/authConfig';
import {
  loadRememberedUsername,
  performLogin,
  saveRememberedUsername,
  saveSession,
}                                 from '../services/AuthService';
import { getHospitalForUser }     from '../services/HospitalConfigService';
import { startBackgroundGPS }     from '../services/BackgroundGPS';

// ─────────────────────────────────────────────────────────────────────────────
//  Design tokens  (dark navy theme matching the existing app)
// ─────────────────────────────────────────────────────────────────────────────
const C = {
  BG:         '#0A1628',
  SURFACE:    '#0D2040',
  SURFACE2:   '#0B1C36',
  CARD:       '#102B52',
  BORDER:     '#1E3A6E',
  PRIMARY:    '#1565C0',
  PRIMARY_L:  '#2196F3',
  PRIMARY_DK: '#0D47A1',
  ACCENT:     '#4CAF50',
  DANGER:     '#EF5350',
  TEXT1:      '#FFFFFF',
  TEXT2:      '#90A4AE',
  TEXT3:      '#4A6480',
  ADMIN_GRN:  '#1B5E20',
};

// ─────────────────────────────────────────────────────────────────────────────
//  Role detection
//  In demo mode: username "admin" or any "admin*" string → admin
//  With a real API: the server can return role:'admin' in the payload
// ─────────────────────────────────────────────────────────────────────────────
function detectRole(username, serverRole) {
  if (serverRole === 'admin') { return 'admin'; }
  const u = (username || '').trim().toLowerCase();
  if (u === 'admin' || u.startsWith('admin')) { return 'admin'; }
  return 'staff';
}

// ─────────────────────────────────────────────────────────────────────────────
//  Admin login stub  (same as AdminLoginScreen — accepts any non-empty creds)
// ─────────────────────────────────────────────────────────────────────────────
async function performAdminLogin(username, password) {
  await new Promise(r => setTimeout(r, 500));
  const u = (username || '').trim();
  if (!u)       { throw new Error('Username is required.'); }
  if (!password){ throw new Error('Password is required.'); }
  return {
    username:    u,
    displayName: u.charAt(0).toUpperCase() + u.slice(1),
    role:        'admin',
    token:       `admin_${Date.now()}`,
    loggedInAt:  new Date().toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Animated Pulse Rings  (loops around the cross icon)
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
          toValue:  1,
          duration: 2000,
          easing:   Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(val, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );

  useEffect(() => {
    const a1 = makeRing(r1, 0);
    const a2 = makeRing(r2, 650);
    const a3 = makeRing(r3, 1300);
    a1.start(); a2.start(); a3.start();
    return () => { a1.stop(); a2.stop(); a3.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ring = (val, base) => {
    const scale   = val.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] });
    const opacity = val.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 0.2, 0] });
    return (
      <Animated.View
        style={{
          position:  'absolute',
          width:     base,
          height:    base,
          borderRadius: base / 2,
          borderWidth: 1.5,
          borderColor: C.PRIMARY_L,
          opacity,
          transform: [{ scale }],
        }}
      />
    );
  };

  return (
    <View style={pr.wrap} pointerEvents="none">
      {ring(r1, 88)}
      {ring(r2, 88)}
      {ring(r3, 88)}
    </View>
  );
}
const pr = StyleSheet.create({
  wrap: {
    position: 'absolute',
    width: 160, height: 160,
    alignItems: 'center', justifyContent: 'center',
  },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Hospital Cross icon  (pure Views)
// ─────────────────────────────────────────────────────────────────────────────
function HospitalCross({ size = 40 }) {
  const bar = size / 3;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: bar, height: size, borderRadius: bar / 2, backgroundColor: C.TEXT1 }} />
      <View style={{ position: 'absolute', width: size, height: bar, borderRadius: bar / 2, backgroundColor: C.TEXT1 }} />
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Outlined input field with animated focus glow
// ─────────────────────────────────────────────────────────────────────────────
function InputField({
  label, placeholder, value, onChangeText,
  secureTextEntry, keyboardType = 'default',
  leadingIcon, trailing, onSubmitEditing, inputRef,
}) {
  const [focused, setFocused] = useState(false);
  const glow = useRef(new Animated.Value(0)).current;

  const onFocus = () => {
    setFocused(true);
    Animated.timing(glow, { toValue: 1, duration: 180, useNativeDriver: false }).start();
  };
  const onBlur = () => {
    setFocused(false);
    Animated.timing(glow, { toValue: 0, duration: 180, useNativeDriver: false }).start();
  };

  const borderColor   = glow.interpolate({ inputRange: [0, 1], outputRange: [C.BORDER, C.PRIMARY_L] });
  const shadowOpacity = glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.4] });

  return (
    <View style={fi.outer}>
      <Text style={[fi.label, focused && { color: C.PRIMARY_L }]}>{label}</Text>
      <Animated.View
        style={[
          fi.box,
          { borderColor, shadowColor: C.PRIMARY_L, shadowOpacity, shadowRadius: 8, elevation: focused ? 4 : 0 },
        ]}>
        {leadingIcon && <View style={fi.icon}>{leadingIcon}</View>}
        <TextInput
          ref={inputRef}
          style={fi.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={C.TEXT3}
          secureTextEntry={secureTextEntry}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={keyboardType}
          returnKeyType={secureTextEntry ? 'done' : 'next'}
          onSubmitEditing={onSubmitEditing}
          onFocus={onFocus}
          onBlur={onBlur}
          underlineColorAndroid="transparent"
        />
        {trailing && <View style={fi.trailing}>{trailing}</View>}
      </Animated.View>
    </View>
  );
}
const fi = StyleSheet.create({
  outer: { marginBottom: 18 },
  label: {
    fontSize: 11, fontWeight: '700',
    color: C.TEXT2, letterSpacing: 1.4,
    textTransform: 'uppercase', marginBottom: 7,
  },
  box: {
    flexDirection: 'row', alignItems: 'center',
    height: 54, borderRadius: 14, borderWidth: 1.5,
    backgroundColor: C.SURFACE2, paddingHorizontal: 14,
  },
  icon:     { marginRight: 10 },
  trailing: { marginLeft: 8 },
  input:    { flex: 1, color: C.TEXT1, fontSize: 15, paddingVertical: 0 },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Staff "Login Successful" card  (Step 2 — green card, unit info, countdown)
// ─────────────────────────────────────────────────────────────────────────────
function StaffSuccessCard({ staffName, unitName }) {
  const opacity    = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(16)).current;
  const progress   = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity,    { toValue: 1, duration: 320, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 320, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    ]).start();
    Animated.timing(progress, {
      toValue: 1, duration: 50000,
      easing: Easing.linear, useNativeDriver: false,
    }).start();
  }, [opacity, translateY, progress]);

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <Animated.View style={[ssc.wrap, { opacity, transform: [{ translateY }] }]}>
      {/* Badge row */}
      <View style={ssc.badgeRow}>
        <View style={ssc.dot} />
        <Text style={ssc.badgeTxt}>Login Successful!</Text>
      </View>

      {/* Unit info */}
      <Text style={ssc.sectionLbl}>Respective Unit Assigned:</Text>
      <View style={ssc.infoRow}>
        <Text style={ssc.infoKey}>Staff:</Text>
        <Text style={ssc.infoVal}>{staffName || '—'}</Text>
      </View>
      <View style={ssc.infoRow}>
        <Text style={ssc.infoKey}>Assigned Unit:</Text>
        <Text style={ssc.infoVal}>{unitName || '—'}</Text>
      </View>

      {/* Countdown bar */}
      <View style={ssc.barTrack}>
        <Animated.View style={[ssc.barFill, { width: barWidth }]} />
      </View>
      <Text style={ssc.barLabel}>Redirecting to QR menu…</Text>
    </Animated.View>
  );
}
const ssc = StyleSheet.create({
  wrap: {
    marginTop: 16,
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A5D6A7',
    padding: 16,
  },
  badgeRow:   { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  dot:        { width: 10, height: 10, borderRadius: 5, backgroundColor: '#4CAF50', marginRight: 8 },
  badgeTxt:   { color: '#2E7D32', fontSize: 14, fontWeight: '800' },
  sectionLbl: { color: '#546E7A', fontSize: 12, marginBottom: 8 },
  infoRow:    { flexDirection: 'row', marginBottom: 5 },
  infoKey:    { color: '#546E7A', fontSize: 13, width: 110 },
  infoVal:    { color: '#1A2744', fontSize: 13, fontWeight: '700', flex: 1 },
  barTrack:   { marginTop: 12, height: 4, backgroundColor: '#C8E6C9', borderRadius: 2, overflow: 'hidden' },
  barFill:    { height: '100%', backgroundColor: '#4CAF50', borderRadius: 2 },
  barLabel:   { color: '#546E7A', fontSize: 11, marginTop: 5, textAlign: 'center' },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Admin "Login Successful" brief indicator
// ─────────────────────────────────────────────────────────────────────────────
function AdminSuccessCard({ adminName }) {
  const opacity    = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity,    { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 300, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    ]).start();
  }, [opacity, translateY]);

  return (
    <Animated.View style={[asc.wrap, { opacity, transform: [{ translateY }] }]}>
      <View style={asc.badgeRow}>
        <View style={asc.dot} />
        <Text style={asc.badgeTxt}>Admin Login Successful!</Text>
      </View>
      <Text style={asc.sub}>
        Welcome, <Text style={asc.name}>{adminName}</Text>.{'\n'}Loading admin portal…
      </Text>
    </Animated.View>
  );
}
const asc = StyleSheet.create({
  wrap: {
    marginTop: 16,
    backgroundColor: '#E3F2FD',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#90CAF9',
    padding: 16,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  dot:      { width: 10, height: 10, borderRadius: 5, backgroundColor: C.PRIMARY, marginRight: 8 },
  badgeTxt: { color: C.PRIMARY_DK, fontSize: 14, fontWeight: '800' },
  sub:      { color: '#546E7A', fontSize: 13, lineHeight: 20 },
  name:     { fontWeight: '800', color: '#1A2744' },
});

// ─────────────────────────────────────────────────────────────────────────────
//  MAIN SCREEN
// ─────────────────────────────────────────────────────────────────────────────
export default function LoginScreen({
  onAdminLoginSuccess,
  onStaffLoginSuccess,
  onLoginSuccess,       // legacy prop — mapped to staff success if no specific prop provided
}) {
  const [username,     setUsername]     = useState('');
  const [password,     setPassword]     = useState('');
  const [showPwd,      setShowPwd]      = useState(false);
  const [remember,     setRemember]     = useState(false);
  const [loading,      setLoading]      = useState(false);
  const [error,        setError]        = useState('');

  // Post-login state
  const [loginDone,    setLoginDone]    = useState(false);
  const [detectedRole, setDetectedRole] = useState(null);   // 'admin' | 'staff' | null
  const [staffName,    setStaffName]    = useState('');
  const [adminName,    setAdminName]    = useState('');
  const [assignedUnit, setAssignedUnit] = useState(null);

  const passwordRef = useRef(null);

  // Card slide-in on mount
  const cardAnim    = useRef(new Animated.Value(60)).current;
  const cardOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(cardAnim,    { toValue: 0, duration: 500, delay: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(cardOpacity, { toValue: 1, duration: 500, delay: 200, useNativeDriver: true }),
    ]).start();
  }, [cardAnim, cardOpacity]);

  // Pre-fill remembered username
  useEffect(() => {
    let alive = true;
    loadRememberedUsername().then(saved => {
      if (!alive || !saved) { return; }
      setUsername(saved);
      setRemember(true);
    });
    return () => { alive = false; };
  }, []);

  const forgotPassword = useCallback(() => {
    Alert.alert(
      'Forgot Password',
      'Please contact your administrator or the hospital helpdesk to reset your password.',
      [{ text: 'OK' }],
    );
  }, []);

  // ── SUBMIT ──────────────────────────────────────────────────────────────
  const submit = useCallback(async () => {
    if (loading) { return; }
    setError('');
    const u = (username || '').trim();
    const p = password || '';
    if (!u) { setError('Please enter your username or Staff ID.'); return; }
    if (!p) { setError('Please enter your password.'); return; }

    setLoading(true);
    try {
      // ── Step 1: Authenticate ─────────────────────────────────────────────
      // Detect if this looks like an admin username before even calling login.
      // For real API: the server returns role:'admin'; for demo: username check.
      const looksAdmin = u.toLowerCase() === 'admin' || u.toLowerCase().startsWith('admin');

      let session;
      let serverRole = null;

      if (looksAdmin) {
        // Admin path — use admin stub (accepts any non-empty credentials)
        session    = await performAdminLogin(u, p);
        serverRole = 'admin';
      } else {
        // Staff path — use standard AuthService
        session    = await performLogin(u, p);
        serverRole = session.role ?? null;   // server may return role
      }

      await saveSession(session);
      await saveRememberedUsername(remember ? u : '');

      // ── Step 2: Determine final role ─────────────────────────────────────
      const role = detectRole(u, serverRole);
      setDetectedRole(role);

      if (role === 'admin') {
        // ── Admin post-login ─────────────────────────────────────────────
        setAdminName(session.displayName || u);
        setLoginDone(true);

        await new Promise(r => setTimeout(r, 1200));

        if (onAdminLoginSuccess) {
          onAdminLoginSuccess({ ...session, role: 'admin' });
        }
      } else {
        // ── Staff post-login ─────────────────────────────────────────────
        const displayName = session.displayName || u;
        setStaffName(displayName);
        setLoginDone(true);

        // Start GPS early — runs silently in background
        startBackgroundGPS();

        // Silently fetch assigned hospital/unit — no spinner shown
        let unitInfo = null;
        try { unitInfo = await getHospitalForUser(session.username); } catch {}
        setAssignedUnit(unitInfo);

        // Wait for the 2-second countdown bar to finish, then navigate
        await new Promise(r => setTimeout(r, 2500));

        const enrichedSession = { ...session, assignedUnit: unitInfo };

        if (onStaffLoginSuccess) {
          onStaffLoginSuccess(enrichedSession);
        } else if (onLoginSuccess) {
          // Legacy fallback
          onLoginSuccess(enrichedSession);
        }
      }
    } catch (e) {
      setLoginDone(false);
      setDetectedRole(null);
      setError(e?.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  }, [loading, username, password, remember, onAdminLoginSuccess, onStaffLoginSuccess, onLoginSuccess]);

  // ── RENDER ───────────────────────────────────────────────────────────────
  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.BG} />

      {/* Background blobs */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={s.blob1} />
        <View style={s.blob2} />
        <View style={s.blob3} />
      </View>

      <KeyboardAvoidingView
        style={s.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          style={s.flex}
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>

          {/* ══════════════════════════════════════════════
              HERO — Logo + Pulse rings + App name
          ══════════════════════════════════════════════ */}
          <View style={s.hero}>
            {/* DreamSol wordmark */}
            <View style={s.brandRow}>
              <View style={s.brandCircle}>
                <HospitalCross size={26} />
              </View>
              <View>
                <Text style={s.brandName}>DreamSol</Text>
                <Text style={s.brandTagline}>Patient Feedback Portal</Text>
              </View>
            </View>

            {/* Pulse rings + cross icon */}
            <View style={s.crossWrap}>
              <PulseRings />
              <View style={s.crossCircle}>
                <HospitalCross size={40} />
              </View>
            </View>

            {/* App name */}
            <Text style={s.appName}>{AUTH_CONFIG.CLIENT_NAME || 'MAX Hospital'}</Text>
            <Text style={s.appTagline}>{AUTH_CONFIG.TAGLINE}</Text>
          </View>

          {/* ══════════════════════════════════════════════
              FLOATING CARD — single login form
          ══════════════════════════════════════════════ */}
          <Animated.View
            style={[
              s.card,
              { transform: [{ translateY: cardAnim }], opacity: cardOpacity },
            ]}>

            <Text style={s.cardTitle}>Sign In</Text>
            <Text style={s.cardSub}>Enter your credentials to continue</Text>

            {/* Username / Staff ID field */}
            <InputField
              label="Username / Staff ID"
              placeholder="Enter your username or Staff ID"
              value={username}
              onChangeText={setUsername}
              keyboardType="email-address"
              leadingIcon={<Text style={{ fontSize: 17 }}>👤</Text>}
              onSubmitEditing={() => passwordRef.current?.focus()}
            />

            {/* Password field */}
            <InputField
              label="Password"
              placeholder="Enter your password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPwd}
              leadingIcon={<Text style={{ fontSize: 17 }}>🔒</Text>}
              trailing={
                <TouchableOpacity
                  onPress={() => setShowPwd(v => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={{ fontSize: 18 }}>{showPwd ? '🙈' : '👁️'}</Text>
                </TouchableOpacity>
              }
              inputRef={passwordRef}
              onSubmitEditing={submit}
            />

            {/* Remember me + Forgot password row */}
            <View style={s.optRow}>
              <TouchableOpacity
                style={s.remRow}
                onPress={() => setRemember(v => !v)}
                activeOpacity={0.75}>
                <View style={[s.checkbox, remember && s.checkboxOn]}>
                  {remember && <Text style={s.checkmark}>✓</Text>}
                </View>
                <Text style={s.remTxt}>Remember Me</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={forgotPassword}
                hitSlop={{ top: 8, bottom: 8 }}>
                <Text style={s.forgotTxt}>Forgot Password?</Text>
              </TouchableOpacity>
            </View>

            {/* Error banner */}
            {!!error && (
              <View style={s.errorBox}>
                <Text style={s.errorTxt}>⚠  {error}</Text>
              </View>
            )}

            {/* Login button */}
            <TouchableOpacity
              style={[s.loginBtn, loading && s.loginBtnOff]}
              onPress={submit}
              disabled={loading}
              activeOpacity={0.84}>
              {loading
                ? <ActivityIndicator color="#FFFFFF" size="small" />
                : <Text style={s.loginBtnTxt}>Login</Text>}
            </TouchableOpacity>

            {/* ── Post-login success cards ── */}
            {loginDone && detectedRole === 'staff' && (
              <StaffSuccessCard
                staffName={staffName}
                unitName={assignedUnit?.hospitalName ?? null}
              />
            )}
            {loginDone && detectedRole === 'admin' && (
              <AdminSuccessCard adminName={adminName} />
            )}

            {/* Separator + Powered by */}
            <View style={s.sep} />
            <TouchableOpacity
              style={s.footerRow}
              onPress={() => Linking.openURL(AUTH_CONFIG.POWERED_BY_URL).catch(() => {})}
              activeOpacity={0.75}>
              <Text style={s.footerTxt}>Powered by </Text>
              <Text style={s.footerBrand}>DreamSol</Text>
            </TouchableOpacity>

          </Animated.View>

        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Styles
// ─────────────────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: C.BG },
  scroll: { flexGrow: 1, paddingBottom: 48 },

  // Background blobs
  blob1: { position: 'absolute', width: 320, height: 320, borderRadius: 160, backgroundColor: C.PRIMARY_DK, opacity: 0.2, top: -100, right: -80 },
  blob2: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: C.PRIMARY,    opacity: 0.08, bottom: 100, left: -60 },
  blob3: { position: 'absolute', width: 100, height: 100, borderRadius: 50,  backgroundColor: C.ACCENT,     opacity: 0.07, top: '30%', right: 20 },

  // Hero
  hero: {
    alignItems: 'center',
    paddingTop:  Platform.OS === 'ios' ? 64 : 52,
    paddingBottom: 28,
    paddingHorizontal: 20,
  },
  brandRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24,
  },
  brandCircle: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: C.PRIMARY_L,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: C.PRIMARY_L, shadowOpacity: 0.5, shadowRadius: 10, elevation: 6,
  },
  brandName:    { color: C.TEXT1, fontSize: 20, fontWeight: '900', letterSpacing: 0.4 },
  brandTagline: { color: C.TEXT2, fontSize: 11, marginTop: 2 },

  crossWrap: {
    width: 155, height: 155,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 16,
  },
  crossCircle: {
    width: 82, height: 82, borderRadius: 41,
    backgroundColor: C.PRIMARY,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: C.PRIMARY, shadowOpacity: 0.65, shadowRadius: 20, elevation: 14,
  },

  appName: {
    fontSize: 34, fontWeight: '900', color: C.TEXT1,
    letterSpacing: 3, marginBottom: 6,
  },
  appTagline: {
    fontSize: 12, color: C.TEXT2,
    textAlign: 'center', letterSpacing: 0.3,
    paddingHorizontal: 24,
  },

  // Floating card
  card: {
    marginHorizontal: 20,
    backgroundColor: C.CARD,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: C.BORDER,
    padding: 26,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  cardTitle: { color: C.TEXT1, fontSize: 22, fontWeight: '800', marginBottom: 4 },
  cardSub:   { color: C.TEXT2, fontSize: 12, marginBottom: 24 },

  // Options row
  optRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  remRow:    { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: {
    width: 20, height: 20, borderRadius: 5,
    borderWidth: 1.5, borderColor: C.BORDER,
    backgroundColor: C.SURFACE,
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: C.PRIMARY_L, borderColor: C.PRIMARY_L },
  checkmark:  { color: C.TEXT1, fontSize: 12, fontWeight: '900' },
  remTxt:     { color: C.TEXT2, fontSize: 12.5 },
  forgotTxt:  { color: C.PRIMARY_L, fontSize: 12.5, fontWeight: '600' },

  // Error
  errorBox: {
    backgroundColor: 'rgba(239,83,80,0.12)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(239,83,80,0.3)',
    padding: 11,
    marginBottom: 14,
  },
  errorTxt: { color: '#EF5350', fontSize: 12.5, fontWeight: '600' },

  // Login button
  loginBtn: {
    height: 54, borderRadius: 14,
    backgroundColor: C.PRIMARY_L,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: C.PRIMARY_L, shadowOpacity: 0.5, shadowRadius: 12, elevation: 7,
  },
  loginBtnOff: { opacity: 0.5 },
  loginBtnTxt: { color: C.TEXT1, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },

  // Separator
  sep: { height: 1, backgroundColor: C.BORDER, marginVertical: 22 },

  // Footer
  footerRow:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  footerTxt:  { color: C.TEXT3, fontSize: 11 },
  footerBrand:{ color: C.PRIMARY_L, fontSize: 11, fontWeight: '700' },
});
