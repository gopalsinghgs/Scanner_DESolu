/**
 * LocationVerificationScreen.js
 *
 * Shown IMMEDIATELY after login (when mobile_app_location_verification_enabled = true).
 *
 * Cases handled (spec §4):
 *   A — GPS disabled          → "Enable location services" message + Retry
 *   B — Permission denied     → permission request message + Retry
 *   C — Inside hospital zone  → "Verification successful" → proceed
 *   D — Outside hospital zone → blocked + distance shown + Retry
 *
 * Props
 *   session        — { username, displayName } from LoginScreen
 *   onVerified()   — navigate to next screen (UnitSelect / Map)
 *   onLogout()     — back to login
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Linking,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  verifyLocation,
  verifyLocationAgainstPolygon,
  formatDistance,
} from '../services/GeoVerificationService';
import { getHospitalForUser }   from '../services/HospitalConfigService';
import { loadPolygons }          from '../services/PolygonService';

// ─── Design tokens ────────────────────────────────────────────────────────────
const PRIMARY    = '#1565C0';
const PRIMARY_LT = '#2196F3';
const ACCENT     = '#4CAF50';
const DANGER     = '#EF5350';
const ORANGE     = '#FF9800';
const BG         = '#0A1628';
const CARD       = '#102B52';
const BORDER     = '#1E3A6E';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#90A4AE';
const TEXT3      = '#4A6480';

// ─────────────────────────────────────────────────────────────────────────────
//  Pulsing ring animation (shown while checking)
// ─────────────────────────────────────────────────────────────────────────────
function PulsingRing({ color = PRIMARY_LT, size = 100 }) {
  const scale   = useRef(new Animated.Value(0.7)).current;
  const opacity = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.parallel([
      Animated.timing(scale,   { toValue: 1.5, duration: 1400, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0,   duration: 1400, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [scale, opacity]);
  return (
    <Animated.View style={{
      position: 'absolute',
      width: size, height: size, borderRadius: size / 2,
      borderWidth: 2, borderColor: color,
      transform: [{ scale }], opacity,
    }} />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
export default function LocationVerificationScreen({ session, onVerified, onLogout }) {
  const [state, setState] = useState('checking'); // 'checking' | 'inside' | 'outside' | 'disabled' | 'denied' | 'no_gps' | 'no_config'
  const [result, setResult]       = useState(null);
  const [checking, setChecking]   = useState(false);
  const checkDone = useRef(false);

  const runCheck = useCallback(async () => {
    if (checking) { return; }
    setChecking(true);
    setState('checking');

    try {
      const username = session?.username || '';

      // 1. Find hospital config for this user
      const cfg = await getHospitalForUser(username);

      // 2. If no config → check if mobile_app verification is relevant
      //    Fall back to passing through (no config = no restriction)
      if (!cfg) {
        // Try to find ANY polygon and use it (demo mode — first polygon)
        const polys = await loadPolygons();
        if (polys.length) {
          const poly = polys[0];
          const coords = poly.geometry?.coordinates || [];
          const hospitalName = poly.properties?.hospitalName || 'Hospital';
          if (coords.length >= 3) {
            const r = await verifyLocationAgainstPolygon(coords, hospitalName, true);
            setResult(r);
            setState(mapStatusToState(r.status));
            return;
          }
        }
        // No polygon at all — skip verification
        setState('no_config');
        return;
      }

      // 3. Check mobile_app flag
      if (!cfg.mobile_app_location_verification_enabled) {
        setState('disabled');
        return;
      }

      // 4. Run the actual location verification
      const r = await verifyLocation(cfg, 'mobile_app');
      setResult(r);
      setState(mapStatusToState(r.status));
    } finally {
      setChecking(false);
    }
  }, [checking, session]);

  function mapStatusToState(status) {
    switch (status) {
      case 'INSIDE':           return 'inside';
      case 'OUTSIDE':          return 'outside';
      case 'GPS_DISABLED':     return 'no_gps';
      case 'PERMISSION_DENIED':return 'denied';
      case 'NO_CONFIG':        return 'no_config';
      default:                 return 'checking';
    }
  }

  // Run on mount
  useEffect(() => {
    if (!checkDone.current) {
      checkDone.current = true;
      runCheck();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-proceed when inside or no config
  useEffect(() => {
    if (state === 'inside' || state === 'no_config' || state === 'disabled') {
      const t = setTimeout(() => { if (onVerified) { onVerified(); } }, 1600);
      return () => clearTimeout(t);
    }
  }, [state, onVerified]);

  const openSettings = useCallback(() => {
    if (Platform.OS === 'ios') { Linking.openURL('app-settings:'); }
    else { Linking.openSettings(); }
  }, []);

  const displayName = session?.displayName || session?.username || 'User';

  // ── Checking state ─────────────────────────────────────────────────────────
  if (state === 'checking') {
    return (
      <View style={s.root}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={s.blob1} /><View style={s.blob2} />
        <View style={s.centerWrap}>
          <View style={s.iconRing}>
            <PulsingRing color={PRIMARY_LT} size={120} />
            <PulsingRing color={PRIMARY_LT} size={90} />
            <View style={s.iconCircle}>
              <Text style={s.iconEmoji}>📍</Text>
            </View>
          </View>
          <Text style={s.headline}>Verifying Location</Text>
          <Text style={s.sub}>Checking if you are within the permitted hospital area…</Text>
          <ActivityIndicator color={PRIMARY_LT} size="large" style={{ marginTop: 24 }} />
          <Text style={s.welcome}>Welcome, {displayName}</Text>
        </View>
      </View>
    );
  }

  // ── Success (inside) ───────────────────────────────────────────────────────
  if (state === 'inside' || state === 'no_config' || state === 'disabled') {
    return (
      <View style={s.root}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={s.blob1} /><View style={s.blob2} />
        <View style={s.centerWrap}>
          <View style={[s.iconCircle, { backgroundColor: ACCENT, width: 90, height: 90, borderRadius: 45 }]}>
            <Text style={{ fontSize: 42, lineHeight: 52 }}>✓</Text>
          </View>
          <Text style={[s.headline, { color: ACCENT }]}>Location Verified!</Text>
          <Text style={s.sub}>
            {state === 'inside'
              ? `You are within ${result?.hospitalName ?? 'the hospital'}. Access granted.`
              : 'Proceeding to the application…'}
          </Text>
          {result?.distance > 0 && (
            <View style={s.distChip}>
              <Text style={[s.distTxt, { color: ACCENT }]}>
                📍 {formatDistance(result.distance)} from hospital centre · ±{result.accuracy}m GPS
              </Text>
            </View>
          )}
        </View>
      </View>
    );
  }

  // ── GPS disabled ───────────────────────────────────────────────────────────
  if (state === 'no_gps') {
    return (
      <View style={s.root}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={s.blob1} /><View style={s.blob2} />
        <View style={s.card}>
          <Text style={s.cardIcon}>📵</Text>
          <Text style={s.cardTitle}>Location Services Disabled</Text>
          <Text style={s.cardMsg}>
            Your device location is disabled.{'\n'}Please enable location services to continue.
          </Text>
          <TouchableOpacity style={[s.btn, { backgroundColor: ORANGE }]} onPress={openSettings}>
            <Text style={s.btnTxt}>Open Device Settings</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.retryBtn} onPress={() => { checkDone.current = false; runCheck(); }} disabled={checking}>
            {checking
              ? <ActivityIndicator color={TEXT1} size="small" />
              : <Text style={s.retryTxt}>↺  Retry Verification</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={s.logoutBtn} onPress={onLogout}>
            <Text style={s.logoutTxt}>← Back to Login</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Permission denied ──────────────────────────────────────────────────────
  if (state === 'denied') {
    return (
      <View style={s.root}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={s.blob1} /><View style={s.blob2} />
        <View style={s.card}>
          <Text style={s.cardIcon}>🔒</Text>
          <Text style={s.cardTitle}>Location Permission Required</Text>
          <Text style={s.cardMsg}>
            Location permission is required to access the hospital application.{'\n\n'}
            Please allow location access when prompted, or enable it in your device settings.
          </Text>
          <TouchableOpacity style={[s.btn, { backgroundColor: PRIMARY_LT }]} onPress={openSettings}>
            <Text style={s.btnTxt}>Open App Settings</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.retryBtn} onPress={() => { checkDone.current = false; runCheck(); }} disabled={checking}>
            {checking
              ? <ActivityIndicator color={TEXT1} size="small" />
              : <Text style={s.retryTxt}>↺  Retry After Granting Permission</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={s.logoutBtn} onPress={onLogout}>
            <Text style={s.logoutTxt}>← Back to Login</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Outside hospital zone ──────────────────────────────────────────────────
  if (state === 'outside') {
    return (
      <View style={s.root}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={s.blob1} /><View style={s.blob2} />
        <View style={s.card}>
          <Text style={s.cardIcon}>🚫</Text>
          <Text style={[s.cardTitle, { color: DANGER }]}>Access Restricted</Text>
          <Text style={s.cardMsg}>
            You are not within the permitted geographical area of your assigned hospital.{'\n\n'}
            Please enter the hospital premises to continue.
          </Text>

          {/* Distance info */}
          {result && (
            <View style={[s.distChip, { borderColor: 'rgba(239,83,80,0.4)', backgroundColor: 'rgba(239,83,80,0.08)' }]}>
              <Text style={[s.distTxt, { color: DANGER }]}>
                📍 You are {formatDistance(result.distance)} from {result.hospitalName}
              </Text>
              <Text style={[s.distTxt, { color: TEXT3, marginTop: 3, fontSize: 11 }]}>
                Required boundary: {formatDistance(result.radius)} · GPS ±{result.accuracy}m
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={s.retryBtn}
            onPress={() => { checkDone.current = false; runCheck(); }}
            disabled={checking}>
            {checking
              ? <ActivityIndicator color={TEXT1} size="small" />
              : <Text style={s.retryTxt}>↺  Retry Verification</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={s.logoutBtn} onPress={onLogout}>
            <Text style={s.logoutTxt}>← Back to Login</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return null;
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  blob1: { position: 'absolute', width: 300, height: 300, borderRadius: 150, backgroundColor: '#0D47A1', opacity: 0.3, top: -80, right: -80 },
  blob2: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: '#1565C0', opacity: 0.2, bottom: -40, left: -60 },

  centerWrap: { alignItems: 'center', width: '100%' },
  iconRing:   { width: 120, height: 120, alignItems: 'center', justifyContent: 'center', marginBottom: 28 },
  iconCircle: { width: 70, height: 70, borderRadius: 35, backgroundColor: PRIMARY, alignItems: 'center', justifyContent: 'center' },
  iconEmoji:  { fontSize: 32 },
  headline:   { color: TEXT1, fontSize: 22, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  sub:        { color: TEXT2, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  welcome:    { color: TEXT3, fontSize: 12, marginTop: 16 },

  distChip: {
    marginTop: 16, backgroundColor: 'rgba(33,150,243,0.1)',
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(33,150,243,0.3)',
    paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center', width: '100%',
  },
  distTxt: { color: TEXT2, fontSize: 12, fontWeight: '700', textAlign: 'center' },

  card: {
    width: '100%', backgroundColor: CARD, borderRadius: 20,
    padding: 24, borderWidth: 1, borderColor: BORDER,
    alignItems: 'center',
  },
  cardIcon:  { fontSize: 52, marginBottom: 14 },
  cardTitle: { color: TEXT1, fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 12 },
  cardMsg:   { color: TEXT2, fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 20 },

  btn: {
    width: '100%', height: 50, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, elevation: 5,
  },
  btnTxt: { color: TEXT1, fontSize: 15, fontWeight: '800' },

  retryBtn:  { width: '100%', height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: PRIMARY_LT, alignItems: 'center', justifyContent: 'center', marginBottom: 10, backgroundColor: 'rgba(33,150,243,0.08)' },
  retryTxt:  { color: PRIMARY_LT, fontSize: 14, fontWeight: '700' },
  logoutBtn: { paddingVertical: 10 },
  logoutTxt: { color: TEXT3, fontSize: 13, fontWeight: '600' },
});
