/**
 * AdminLoginScreen.js  —  MAX Hospital Admin Portal
 *
 * Premium redesign by DreamSol.
 * All original logic (performAdminLogin, submit handler, props) preserved.
 */

import React, { useCallback, useRef, useState, useEffect } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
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

const { width: SW } = Dimensions.get('window');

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
  ORANGE:     '#FF9F0A',
};

// ─────────────────────────────────────────────────────────────────────────────
//  Auth logic — accept any non-empty username + password (no hard-coded creds)
// ─────────────────────────────────────────────────────────────────────────────
async function performAdminLogin(username, password) {
  await new Promise(r => setTimeout(r, 500));
  return {
    username: username.trim(),
    displayName:
      username.trim().charAt(0).toUpperCase() + username.trim().slice(1),
    role: 'admin',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Animated radial glow background
// ─────────────────────────────────────────────────────────────────────────────
function RadialGlow() {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.15,
          duration: 2500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 2500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [pulse]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* static outer glow */}
      <View style={rg.outer} />
      {/* animated inner glow */}
      <Animated.View style={[rg.inner, { transform: [{ scale: pulse }] }]} />
      {/* corner blobs */}
      <View style={rg.blobTR} />
      <View style={rg.blobBL} />
    </View>
  );
}

const rg = StyleSheet.create({
  outer: {
    position: 'absolute',
    alignSelf: 'center',
    top: '10%',
    width: SW * 1.2,
    height: SW * 1.2,
    borderRadius: (SW * 1.2) / 2,
    backgroundColor: DS.PRIMARY_DK,
    opacity: 0.07,
  },
  inner: {
    position: 'absolute',
    alignSelf: 'center',
    top: '20%',
    width: SW * 0.7,
    height: SW * 0.7,
    borderRadius: (SW * 0.7) / 2,
    backgroundColor: DS.PRIMARY,
    opacity: 0.09,
  },
  blobTR: {
    position: 'absolute',
    top: -60, right: -60,
    width: 200, height: 200, borderRadius: 100,
    backgroundColor: DS.ORANGE,
    opacity: 0.06,
  },
  blobBL: {
    position: 'absolute',
    bottom: -40, left: -40,
    width: 150, height: 150, borderRadius: 75,
    backgroundColor: DS.PRIMARY,
    opacity: 0.07,
  },
});

// ─────────────────────────────────────────────────────────────────────────────
//  Shield / Lock icon (Views only, no SVG)
// ─────────────────────────────────────────────────────────────────────────────
function ShieldIcon({ size = 64 }) {
  const s = size;
  return (
    <View style={{ width: s, height: s * 1.1, alignItems: 'center', justifyContent: 'center' }}>
      {/* shield body */}
      <View
        style={{
          width: s,
          height: s,
          borderRadius: s * 0.18,
          borderTopLeftRadius: s * 0.18,
          borderTopRightRadius: s * 0.18,
          borderBottomLeftRadius: s * 0.5,
          borderBottomRightRadius: s * 0.5,
          backgroundColor: DS.PRIMARY,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}>
        {/* inner highlight */}
        <View
          style={{
            position: 'absolute',
            top: 0, left: 0, right: 0,
            height: s * 0.45,
            backgroundColor: 'rgba(255,255,255,0.12)',
            borderTopLeftRadius: s * 0.18,
            borderTopRightRadius: s * 0.18,
          }}
        />
        {/* lock shackle */}
        <View
          style={{
            width: s * 0.3,
            height: s * 0.22,
            borderTopLeftRadius: s * 0.15,
            borderTopRightRadius: s * 0.15,
            borderWidth: s * 0.055,
            borderColor: DS.TEXT1,
            borderBottomWidth: 0,
            marginBottom: -s * 0.03,
          }}
        />
        {/* lock body */}
        <View
          style={{
            width: s * 0.44,
            height: s * 0.3,
            borderRadius: s * 0.06,
            backgroundColor: DS.TEXT1,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <View
            style={{
              width: s * 0.1,
              height: s * 0.1,
              borderRadius: s * 0.05,
              backgroundColor: DS.PRIMARY,
            }}
          />
        </View>
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Input row with leading icon
// ─────────────────────────────────────────────────────────────────────────────
function InputRow({ icon, label, value, onChangeText, secureTextEntry, placeholder, inputRef, onSubmitEditing, trailing }) {
  const [focused, setFocused] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  const onFocus = () => {
    setFocused(true);
    Animated.timing(anim, { toValue: 1, duration: 180, useNativeDriver: false }).start();
  };
  const onBlur = () => {
    setFocused(false);
    Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: false }).start();
  };

  const borderColor = anim.interpolate({ inputRange: [0, 1], outputRange: [DS.BORDER, DS.PRIMARY] });

  return (
    <View style={ir.wrap}>
      <Text style={[ir.label, focused && { color: DS.PRIMARY }]}>
        {label}
      </Text>
      <Animated.View style={[ir.row, { borderColor }]}>
        <Text style={ir.iconTxt}>{icon}</Text>
        <TextInput
          ref={inputRef}
          style={ir.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={DS.TEXT3}
          secureTextEntry={secureTextEntry}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType={secureTextEntry ? 'done' : 'next'}
          onFocus={onFocus}
          onBlur={onBlur}
          onSubmitEditing={onSubmitEditing}
          underlineColorAndroid="transparent"
        />
        {trailing}
      </Animated.View>
    </View>
  );
}

const ir = StyleSheet.create({
  wrap: { marginBottom: 20 },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: DS.TEXT2,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    backgroundColor: DS.SURFACE2,
    paddingHorizontal: 14,
  },
  iconTxt: { fontSize: 18, marginRight: 10 },
  input: { flex: 1, color: DS.TEXT1, fontSize: 15 },
});

// ─────────────────────────────────────────────────────────────────────────────
//  AdminLoginScreen
// ─────────────────────────────────────────────────────────────────────────────
export default function AdminLoginScreen({ onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd,  setShowPwd]  = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');

  const pwdRef = useRef(null);

  // Card slide-in animation
  const slideAnim = useRef(new Animated.Value(80)).current;
  const fadeAnim  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(slideAnim, { toValue: 0, duration: 500, delay: 100, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fadeAnim,  { toValue: 1, duration: 500, delay: 100, useNativeDriver: true }),
    ]).start();
  }, [slideAnim, fadeAnim]);

  const submit = useCallback(async () => {
    if (loading) { return; }
    setError('');
    if (!username.trim()) { setError('Username is required.'); return; }
    if (!password)        { setError('Password is required.');  return; }
    setLoading(true);
    try {
      const session = await performAdminLogin(username, password);
      if (onLoginSuccess) { onLoginSuccess(session); }
    } catch (e) {
      setError(e?.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [loading, username, password, onLoginSuccess]);

  return (
    <View style={al.root}>
      <StatusBar barStyle="light-content" backgroundColor={DS.BG} />

      <RadialGlow />

      <KeyboardAvoidingView
        style={al.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={al.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>

          {/* ── Shield + badges ── */}
          <View style={al.topSection}>
            <View style={al.shieldWrap}>
              <ShieldIcon size={72} />
            </View>

            <View style={al.badgeRow}>
              <View style={al.badge}>
                <Text style={al.badgeTxt}>🔐  ADMIN PORTAL</Text>
              </View>
            </View>

            <Text style={al.heading}>Hospital Zone{'\n'}Configuration</Text>
            <Text style={al.subheading}>
              Secure access for authorized administrators only
            </Text>
          </View>

          {/* ── Form card ── */}
          <Animated.View
            style={[
              al.card,
              { transform: [{ translateY: slideAnim }], opacity: fadeAnim },
            ]}>

            {/* Username */}
            <InputRow
              icon="👤"
              label="Username"
              placeholder="Enter admin username"
              value={username}
              onChangeText={setUsername}
              onSubmitEditing={() => pwdRef.current?.focus()}
            />

            {/* Password */}
            <InputRow
              icon="🔒"
              label="Password"
              placeholder="Enter password"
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
              <View style={al.errBox}>
                <Text style={al.errTxt}>⚠  {error}</Text>
              </View>
            )}

            {/* Login button */}
            <TouchableOpacity
              style={[al.btn, loading && al.btnOff]}
              onPress={submit}
              disabled={loading}
              activeOpacity={0.82}>
              {loading
                ? <ActivityIndicator color={DS.TEXT1} />
                : <Text style={al.btnTxt}>Login to Admin Portal</Text>}
            </TouchableOpacity>

            {/* Separator */}
            <View style={al.sep} />

            {/* Footer note */}
            <Text style={al.note}>
              Enter admin credentials to access the hospital zone configuration portal
            </Text>
          </Animated.View>

          {/* Powered by */}
          <Text style={al.powered}>
            Powered by  DreamSol TeleSolutions Pvt. Ltd.
          </Text>

        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Styles
// ─────────────────────────────────────────────────────────────────────────────
const al = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: DS.BG },

  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },

  // top section
  topSection: {
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 32,
    width: '100%',
  },
  shieldWrap: {
    marginBottom: 20,
    shadowColor: DS.PRIMARY,
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  badgeRow: { flexDirection: 'row', marginBottom: 16 },
  badge: {
    backgroundColor: 'rgba(255,159,10,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,159,10,0.4)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  badgeTxt: {
    color: DS.ORANGE,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  heading: {
    fontSize: 28,
    fontWeight: '900',
    color: DS.TEXT1,
    textAlign: 'center',
    letterSpacing: 0.5,
    lineHeight: 36,
    marginBottom: 10,
  },
  subheading: {
    fontSize: 13,
    color: DS.TEXT2,
    textAlign: 'center',
    lineHeight: 18,
  },

  // form card
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: DS.SURFACE,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: DS.BORDER,
    padding: 24,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    elevation: 12,
  },

  // error
  errBox: {
    backgroundColor: 'rgba(255,69,58,0.1)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,69,58,0.3)',
    padding: 11,
    marginBottom: 16,
  },
  errTxt: { color: DS.DANGER, fontSize: 13, fontWeight: '600' },

  // button
  btn: {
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
  btnOff: { opacity: 0.5 },
  btnTxt: {
    color: DS.TEXT1,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },

  sep: {
    height: 1,
    backgroundColor: DS.BORDER,
    marginTop: 20,
    marginBottom: 14,
  },

  note: {
    fontSize: 12,
    color: DS.TEXT3,
    textAlign: 'center',
    lineHeight: 17,
  },

  powered: {
    fontSize: 11,
    color: DS.TEXT3,
    marginTop: 28,
    textAlign: 'center',
    letterSpacing: 0.3,
  },
});
