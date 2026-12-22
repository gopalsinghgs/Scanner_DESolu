/**
 * StaffLoginScreen.js — Step 2
 *
 * "Staff Login & Unit Coordinates"
 *
 * Image shows exactly:
 *  • White card on dark background, header "Staff Login"
 *  • "Staff ID / Email" field  with placeholder "staff.jones@facilityops.com"
 *  • "Password" field with dots + eye toggle
 *  • Full-width blue "Log In" button
 *  • After login: green "Login Successful!" badge appears below the button
 *  • "Respective Unit Assigned:" section showing:
 *      Staff:         Sarah Jones
 *      Assigned Unit: Sector-4 Logistics Hub
 *
 * The unit details are fetched SILENTLY in the background — no spinner shown,
 * no "fetching..." loading state. They simply appear once ready.
 *
 * Props
 *   onLoginSuccess(session)  — called after login + unit fetch complete
 *   onBack()                 — back to splash
 */

import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  performLogin,
  saveSession,
  loadRememberedUsername,
  saveRememberedUsername,
} from '../services/AuthService';
import { getHospitalForUser }   from '../services/HospitalConfigService';
import { startBackgroundGPS }   from '../services/BackgroundGPS';

// ─── Exact colours from the image ────────────────────────────────────────────
const BG        = '#0D1B2E';
const CARD_BG   = '#FFFFFF';
const PRIMARY   = '#1565C0';
const PRIMARY_L = '#2196F3';
const SUCCESS   = '#4CAF50';
const DANGER    = '#EF5350';
const TEXT_DARK = '#1A2744';
const TEXT_MED  = '#546E7A';
const TEXT_LIGHT= '#90A4AE';
const BORDER    = '#CFD8DC';
const INPUT_BG  = '#F5F7FA';

// ─────────────────────────────────────────────────────────────────────────────
//  Styled text input (white card style from image)
// ─────────────────────────────────────────────────────────────────────────────
function StaffInput({ label, value, onChangeText, secureTextEntry, placeholder, inputRef, onSubmitEditing, trailing, keyboardType }) {
  return (
    <View style={f.wrap}>
      <Text style={f.label}>{label}</Text>
      <View style={f.row}>
        <TextInput
          ref={inputRef}
          style={f.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#B0BEC5"
          secureTextEntry={secureTextEntry}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={keyboardType || 'default'}
          returnKeyType={secureTextEntry ? 'done' : 'next'}
          onSubmitEditing={onSubmitEditing}
          underlineColorAndroid="transparent"
        />
        {trailing}
      </View>
    </View>
  );
}
const f = StyleSheet.create({
  wrap:  { marginBottom: 18 },
  label: { color: TEXT_MED, fontSize: 13, fontWeight: '600', marginBottom: 7 },
  row:   {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: INPUT_BG, borderWidth: 1, borderColor: BORDER,
    borderRadius: 8, paddingHorizontal: 14, height: 50,
  },
  input: { flex: 1, color: TEXT_DARK, fontSize: 15 },
});

// ─────────────────────────────────────────────────────────────────────────────
//  "Login Successful" card  (Step 2 — appears below the Log In button)
//  Exactly matches the image: green badge + Staff name + Assigned Unit
//  Shows a smooth progress bar counting down ~2 seconds before auto-navigate
// ─────────────────────────────────────────────────────────────────────────────
function SuccessCard({ staffName, unitName }) {
  const opacity    = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;
  const progress   = useRef(new Animated.Value(0)).current;   // 0 → 1 over 2 s

  React.useEffect(() => {
    // Slide in
    Animated.parallel([
      Animated.timing(opacity,    { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 350, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    ]).start();

    // Progress bar fills over 2 seconds
    Animated.timing(progress, {
      toValue:  1,
      duration: 2000,
      easing:   Easing.linear,
      useNativeDriver: false,   // width interpolation needs JS driver
    }).start();
  }, [opacity, translateY, progress]);

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <Animated.View style={[sc.wrap, { opacity, transform: [{ translateY }] }]}>
      {/* Green success badge row */}
      <View style={sc.badgeRow}>
        <View style={sc.dot} />
        <Text style={sc.badgeTxt}>Login Successful!</Text>
      </View>

      {/* Respective Unit Assigned label */}
      <Text style={sc.sectionLbl}>Respective Unit Assigned:</Text>

      {/* Staff row */}
      <View style={sc.infoRow}>
        <Text style={sc.infoKey}>Staff:</Text>
        <Text style={sc.infoVal}>{staffName}</Text>
      </View>

      {/* Assigned Unit row */}
      <View style={sc.infoRow}>
        <Text style={sc.infoKey}>Assigned Unit:</Text>
        <Text style={sc.infoVal}>{unitName || '—'}</Text>
      </View>

      {/* Auto-navigate countdown bar */}
      <View style={sc.barTrack}>
        <Animated.View style={[sc.barFill, { width: barWidth }]} />
      </View>
      <Text style={sc.barLabel}>Redirecting to QR menu…</Text>
    </Animated.View>
  );
}

const sc = StyleSheet.create({
  wrap: {
    marginTop: 16,
    backgroundColor: '#F1F8E9',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C8E6C9',
    padding: 14,
  },
  badgeRow:   { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  dot:        { width: 10, height: 10, borderRadius: 5, backgroundColor: SUCCESS, marginRight: 8 },
  badgeTxt:   { color: SUCCESS, fontSize: 14, fontWeight: '800' },
  sectionLbl: { color: TEXT_MED, fontSize: 12, marginBottom: 8 },
  infoRow:    { flexDirection: 'row', marginBottom: 5 },
  infoKey:    { color: TEXT_MED, fontSize: 13, width: 110 },
  infoVal:    { color: TEXT_DARK, fontSize: 13, fontWeight: '700', flex: 1 },

  // Countdown bar
  barTrack: {
    marginTop: 14,
    height: 4,
    backgroundColor: '#C8E6C9',
    borderRadius: 2,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: SUCCESS,
    borderRadius: 2,
  },
  barLabel: {
    color: TEXT_MED,
    fontSize: 11,
    marginTop: 5,
    textAlign: 'center',
  },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Main screen
// ─────────────────────────────────────────────────────────────────────────────
export default function StaffLoginScreen({ onLoginSuccess, onBack }) {
  const [username,     setUsername]     = useState('');
  const [password,     setPassword]     = useState('');
  const [showPwd,      setShowPwd]      = useState(false);
  const [loading,      setLoading]      = useState(false);
  const [error,        setError]        = useState('');
  const [loginDone,    setLoginDone]    = useState(false);   // show success card
  const [staffName,    setStaffName]    = useState('');
  const [assignedUnit, setAssignedUnit] = useState(null);

  const pwdRef = useRef(null);

  const submit = useCallback(async () => {
    if (loading) { return; }
    setError('');
    setLoading(true);

    try {
      // 1. Authenticate
      const session = await performLogin(username, password);
      await saveSession(session);

      const displayName = session.displayName || session.username;
      setStaffName(displayName);

      // 2. Show success card immediately
      setLoginDone(true);

      // 3. Start GPS early (runs in background — user doesn't see this)
      startBackgroundGPS();

      // 4. Silently fetch the assigned hospital/unit (no loading spinner shown)
      let unitInfo = null;
      try {
        unitInfo = await getHospitalForUser(session.username);
      } catch {}

      setAssignedUnit(unitInfo);

      // 5. Wait approx 2.5 seconds so the user can clearly read the
      //    "Login Successful" card with their name and assigned unit
      //    before the app navigates to the next screen automatically.
      //    NOTE: matches the 2-second progress bar animation + a small buffer.
      await new Promise(r => setTimeout(r, 2500));

      // 6. Pass session + unit info upstream → navigate to next screen
      if (onLoginSuccess) {
        onLoginSuccess({ ...session, assignedUnit: unitInfo });
      }
    } catch (e) {
      setLoginDone(false);
      setError(e?.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  }, [loading, username, password, onLoginSuccess]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* Background blobs */}
      <View style={s.blob1} />
      <View style={s.blob2} />

      <KeyboardAvoidingView
        style={s.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>

          {/* Back button */}
          <TouchableOpacity style={s.backBtn} onPress={onBack} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={s.backTxt}>‹  Back</Text>
          </TouchableOpacity>

          {/* White login card */}
          <View style={s.card}>
            <Text style={s.cardTitle}>Staff Login</Text>

            {/* Staff ID / Email */}
            <StaffInput
              label="Staff ID / Email"
              placeholder="staff.jones@facilityops.com"
              value={username}
              onChangeText={setUsername}
              keyboardType="email-address"
              onSubmitEditing={() => pwdRef.current?.focus()}
            />

            {/* Password */}
            <StaffInput
              label="Password"
              placeholder="••••••••••••"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPwd}
              inputRef={pwdRef}
              onSubmitEditing={submit}
              trailing={
                <TouchableOpacity
                  onPress={() => setShowPwd(v => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={{ fontSize: 18 }}>{showPwd ? '🙈' : '👁️'}</Text>
                </TouchableOpacity>
              }
            />

            {/* Error message */}
            {!!error && (
              <View style={s.errorBox}>
                <Text style={s.errorTxt}>⚠  {error}</Text>
              </View>
            )}

            {/* Log In button */}
            <TouchableOpacity
              style={[s.loginBtn, loading && s.loginBtnOff]}
              onPress={submit}
              disabled={loading}
              activeOpacity={1.84}>
              {loading
                ? <ActivityIndicator color="#FFFFFF" size="small" />
                : <Text style={s.loginBtnTxt}>Log In</Text>}
            </TouchableOpacity>

            {/* ── SUCCESS CARD (Step 2) — appears after login ── */}
            {loginDone && (
              <SuccessCard
                staffName={staffName}
                unitName={assignedUnit?.hospitalName || null}
              />
            )}
          </View>

          {/* Powered by */}
          <Text style={s.powered}>Powered by  DreamSol TeleSolutions Pvt. Ltd.</Text>

        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  flex:   { flex: 1 },
  root:   { flex: 1, backgroundColor: BG },
  scroll: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 24, paddingTop: Platform.OS === 'ios' ? 60 : 40, paddingBottom: 40 },

  // Background
  blob1: { position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(21,101,192,0.12)', top: -60, right: -60 },
  blob2: { position: 'absolute', width: 180, height: 180, borderRadius: 90,  backgroundColor: 'rgba(21,101,192,0.08)', bottom: 60, left: -50 },

  // Back
  backBtn: { alignSelf: 'flex-start', marginBottom: 24, paddingVertical: 6, paddingHorizontal: 4 },
  backTxt: { color: '#90A4AE', fontSize: 15, fontWeight: '600' },

  // Card — matches image (white card)
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: CARD_BG,
    borderRadius: 18,
    padding: 24,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  cardTitle: {
    color: TEXT_DARK,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 22,
  },

  // Error
  errorBox: {
    backgroundColor: '#FFEBEE',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FFCDD2',
    padding: 10,
    marginBottom: 14,
  },
  errorTxt: { color: DANGER, fontSize: 13, fontWeight: '600' },

  // Log In button — matches image exactly (full-width blue)
  loginBtn: {
    height: 50,
    borderRadius: 10,
    backgroundColor: PRIMARY_L,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: PRIMARY_L,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6,
  },
  loginBtnOff: { opacity: 0.55 },
  loginBtnTxt: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },

  // Powered by
  powered: { color: '#546E7A', fontSize: 11, marginTop: 24, textAlign: 'center' },
});
