/**
 * AdminLoginScreen.js — Step 1
 * "Open Mobile App & Login with Admin"
 *
 * Blueprint image shows:
 *  • DreamSol Patient Feedback logo + cross icon
 *  • "Admin Login" title
 *  • Username field (person icon) with "admin" placeholder
 *  • Password field (lock icon) with dots
 *  • "Login" full-width blue button
 *  • "Forgot Password?" link
 */

import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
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

const PRIMARY    = '#1565C0';
const PRIMARY_LT = '#2196F3';
const BG         = '#0A1628';
const CARD       = '#102B52';
const BORDER     = '#1E3A6E';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#90A4AE';
const TEXT3      = '#4A6480';
const DANGER     = '#EF5350';

async function performAdminLogin(username, password) {
  await new Promise(r => setTimeout(r, 500));
  if (!username.trim() || !password) { throw new Error('Username and password are required.'); }
  return {
    username:    username.trim(),
    displayName: username.trim().charAt(0).toUpperCase() + username.trim().slice(1),
    role:        'admin',
  };
}

export default function AdminLoginScreen({ onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd,  setShowPwd]  = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');
  const pwdRef = useRef(null);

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
    } finally { setLoading(false); }
  }, [loading, username, password, onLoginSuccess]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      {/* Background blobs */}
      <View style={s.blob1} />
      <View style={s.blob2} />

      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">

          {/* Logo area */}
          <View style={s.logoWrap}>
            <View style={s.logoCircle}>
              {/* Hospital cross icon */}
              <View style={s.crossH} />
              <View style={s.crossV} />
            </View>
            <View style={s.logoText}>
              <Text style={s.brandName}>DreamSol</Text>
              <Text style={s.brandSub}>Patient Feedback</Text>
            </View>
          </View>

          {/* Card */}
          <View style={s.card}>
            <Text style={s.cardTitle}>Admin Login</Text>
            <Text style={s.cardSub}>Hospital Zone Configuration Portal</Text>

            {/* Username */}
            <View style={s.fieldWrap}>
              <Text style={s.fieldLbl}>USERNAME</Text>
              <View style={s.fieldRow}>
                <Text style={s.fieldIcon}>👤</Text>
                <TextInput
                  style={s.input}
                  value={username}
                  onChangeText={setUsername}
                  placeholder="admin"
                  placeholderTextColor={TEXT3}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="next"
                  onSubmitEditing={() => pwdRef.current?.focus()}
                />
              </View>
            </View>

            {/* Password */}
            <View style={s.fieldWrap}>
              <Text style={s.fieldLbl}>PASSWORD</Text>
              <View style={s.fieldRow}>
                <Text style={s.fieldIcon}>🔒</Text>
                <TextInput
                  ref={pwdRef}
                  style={s.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor={TEXT3}
                  secureTextEntry={!showPwd}
                  returnKeyType="done"
                  onSubmitEditing={submit}
                />
                <TouchableOpacity
                  onPress={() => setShowPwd(v => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={s.eye}>{showPwd ? '🙈' : '👁️'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Error */}
            {!!error && (
              <View style={s.errBox}>
                <Text style={s.errTxt}>⚠  {error}</Text>
              </View>
            )}

            {/* Login button */}
            <TouchableOpacity
              style={[s.btn, loading && s.btnOff]}
              onPress={submit}
              disabled={loading}
              activeOpacity={0.84}>
              {loading
                ? <ActivityIndicator color={TEXT1} />
                : <Text style={s.btnTxt}>Login</Text>}
            </TouchableOpacity>

            {/* Forgot password */}
            <TouchableOpacity style={s.forgotWrap}>
              <Text style={s.forgotTxt}>Forgot Password?</Text>
            </TouchableOpacity>

            <Text style={s.note}>
              Enter admin credentials to access the hospital zone configuration portal
            </Text>
          </View>

          <Text style={s.powered}>Powered by  DreamSol TeleSolutions Pvt. Ltd.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  flex:   { flex: 1 },
  root:   { flex: 1, backgroundColor: BG },
  scroll: { flexGrow: 1, alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 },

  blob1: { position: 'absolute', width: 300, height: 300, borderRadius: 150, backgroundColor: '#0D47A1', opacity: 0.3, top: -80, right: -80 },
  blob2: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: '#1565C0', opacity: 0.2, bottom: -40, left: -60 },

  logoWrap:   { flexDirection: 'row', alignItems: 'center', marginBottom: 36, gap: 14 },
  logoCircle: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: PRIMARY_LT,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: PRIMARY_LT, shadowOpacity: 0.5, shadowRadius: 16, elevation: 8,
  },
  crossH: { position: 'absolute', width: 32, height: 7, borderRadius: 3.5, backgroundColor: TEXT1 },
  crossV: { position: 'absolute', width: 7, height: 32, borderRadius: 3.5, backgroundColor: TEXT1 },
  logoText:  {},
  brandName: { color: TEXT1, fontSize: 26, fontWeight: '900', letterSpacing: 0.5 },
  brandSub:  { color: TEXT2, fontSize: 13, marginTop: 2 },

  card: {
    width: '100%', maxWidth: 420,
    backgroundColor: CARD, borderRadius: 20,
    padding: 24, borderWidth: 1, borderColor: BORDER,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, elevation: 10,
  },
  cardTitle: { fontSize: 22, fontWeight: '800', color: TEXT1, textAlign: 'center' },
  cardSub:   { fontSize: 12, color: TEXT2, textAlign: 'center', marginTop: 4, marginBottom: 24 },

  fieldWrap: { marginBottom: 18 },
  fieldLbl:  { fontSize: 11, fontWeight: '700', color: TEXT2, marginBottom: 7, letterSpacing: 1, textTransform: 'uppercase' },
  fieldRow:  {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#0B1E3A', borderWidth: 1.5, borderColor: BORDER,
    borderRadius: 12, paddingHorizontal: 12, height: 52,
  },
  fieldIcon: { fontSize: 16, marginRight: 10 },
  input:     { flex: 1, color: TEXT1, fontSize: 15 },
  eye:       { fontSize: 18, paddingLeft: 8 },

  errBox: {
    backgroundColor: 'rgba(239,83,80,0.12)', borderRadius: 10, padding: 10, marginBottom: 14,
    borderWidth: 1, borderColor: 'rgba(239,83,80,0.3)',
  },
  errTxt: { color: DANGER, fontSize: 12.5, fontWeight: '600' },

  btn: {
    backgroundColor: PRIMARY, borderRadius: 14, height: 52,
    alignItems: 'center', justifyContent: 'center', marginTop: 4,
    shadowColor: PRIMARY, shadowOpacity: 0.5, shadowRadius: 10, elevation: 6,
  },
  btnOff: { opacity: 0.5 },
  btnTxt: { color: TEXT1, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },

  forgotWrap: { alignItems: 'center', marginTop: 14 },
  forgotTxt:  { color: PRIMARY_LT, fontSize: 13, fontWeight: '600' },

  note: { fontSize: 11, color: TEXT2, textAlign: 'center', marginTop: 14, lineHeight: 16 },

  powered: { fontSize: 11, color: TEXT3, marginTop: 28, textAlign: 'center' },
});
