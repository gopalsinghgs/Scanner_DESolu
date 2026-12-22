/**
 * QRGeneratorScreen.js
 *
 * Admin screen to generate QR code tokens for a hospital.
 *
 * Shows:
 *  • Dropdown to select hospital (from configured polygons)
 *  • List of existing QR tokens for that hospital
 *  • Add new token (label + URL)
 *  • Toggle active/inactive
 *  • Delete token
 *  • The QR "code" is displayed as the token URL in a styled card
 *    (actual QR image rendering requires a library; here we show a visual
 *     representation with the URL that can be printed/shared)
 *
 * Props
 *   onBack()
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Share,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ScrollView,
} from 'react-native';

import { loadPolygons }              from '../services/PolygonService';
import {
  loadAllConfigs,
  getOrCreateConfig,
  addQRToken,
  toggleQRToken,
  deleteQRToken,
  updateConfig,
}                                    from '../services/HospitalConfigService';

// ─── Design tokens ────────────────────────────────────────────────────────────
const PRIMARY    = '#1565C0';
const PRIMARY_LT = '#2196F3';
const ACCENT     = '#4CAF50';
const DANGER     = '#EF5350';
const BG         = '#0A1628';
const CARD       = '#102B52';
const CARD2      = '#0B1E3A';
const BORDER     = '#1E3A6E';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#90A4AE';
const TEXT3      = '#4A6480';

// ─────────────────────────────────────────────────────────────────────────────
//  Mini QR visual (symbolic — actual QR image would require a library)
// ─────────────────────────────────────────────────────────────────────────────
function QRVisual({ size = 80 }) {
  const cell = size / 7;
  // Simple 7×7 grid pattern representing a QR code finder pattern
  const pattern = [
    [1,1,1,1,1,1,1],
    [1,0,0,0,0,0,1],
    [1,0,1,1,1,0,1],
    [1,0,1,0,1,0,1],
    [1,0,1,1,1,0,1],
    [1,0,0,0,0,0,1],
    [1,1,1,1,1,1,1],
  ];
  return (
    <View style={{ width: size, height: size, backgroundColor: TEXT1, padding: 4, borderRadius: 6 }}>
      {pattern.map((row, ri) => (
        <View key={ri} style={{ flexDirection: 'row' }}>
          {row.map((cell_v, ci) => (
            <View
              key={ci}
              style={{
                width: cell, height: cell,
                backgroundColor: cell_v ? '#000' : TEXT1,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Hospital selector modal row
// ─────────────────────────────────────────────────────────────────────────────
function HospPill({ name, selected, onPress }) {
  return (
    <TouchableOpacity
      style={[hp.pill, selected && hp.pillSel]}
      onPress={onPress}
      activeOpacity={0.8}>
      <Text style={[hp.pillTxt, selected && hp.pillTxtSel]} numberOfLines={1}>{name}</Text>
    </TouchableOpacity>
  );
}
const hp = StyleSheet.create({
  pill:    { backgroundColor: CARD2, borderRadius: 10, borderWidth: 1, borderColor: BORDER, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 8 },
  pillSel: { backgroundColor: 'rgba(33,150,243,0.15)', borderColor: PRIMARY_LT },
  pillTxt: { color: TEXT2, fontSize: 14 },
  pillTxtSel: { color: TEXT1, fontWeight: '700' },
});

// ─────────────────────────────────────────────────────────────────────────────
export default function QRGeneratorScreen({ onBack }) {
  const [polygons,     setPolygons]     = useState([]);
  const [selHospId,    setSelHospId]    = useState(null);
  const [cfg,          setCfg]          = useState(null);
  const [loading,      setLoading]      = useState(true);
  const [addingToken,  setAddingToken]  = useState(false);
  const [tokenLabel,   setTokenLabel]   = useState('');
  const [tokenUrl,     setTokenUrl]     = useState('');
  const [saving,       setSaving]       = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const polys = await loadPolygons();
    setPolygons(polys);
    if (selHospId) {
      const c = await getOrCreateConfig(selHospId);
      setCfg(c);
    }
    setLoading(false);
  }, [selHospId]);

  useEffect(() => { refresh(); }, [refresh]);

  const selectHospital = useCallback(async (hospitalId) => {
    setSelHospId(hospitalId);
    const c = await getOrCreateConfig(hospitalId);
    setCfg(c);
  }, []);

  const handleAddToken = useCallback(async () => {
    if (!tokenLabel.trim())       { Alert.alert('Error', 'Token label is required.'); return; }
    if (!tokenUrl.trim())         { Alert.alert('Error', 'URL is required.'); return; }
    if (!/^https?:\/\//i.test(tokenUrl.trim())) {
      Alert.alert('Error', 'URL must start with http:// or https://');
      return;
    }
    setSaving(true);
    await addQRToken(selHospId, tokenLabel.trim(), tokenUrl.trim());
    setTokenLabel('');
    setTokenUrl('');
    setAddingToken(false);
    await refresh();
    setSaving(false);
  }, [selHospId, tokenLabel, tokenUrl, refresh]);

  const handleToggle = useCallback(async (tokenId) => {
    await toggleQRToken(selHospId, tokenId);
    await refresh();
  }, [selHospId, refresh]);

  const handleDelete = useCallback((tokenId, label) => {
    Alert.alert('Delete QR Token', `Delete "${label}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await deleteQRToken(selHospId, tokenId);
        await refresh();
      }},
    ]);
  }, [selHospId, refresh]);

  const handleShare = useCallback(async (token) => {
    try {
      await Share.share({
        title:   `QR Code: ${token.label}`,
        message: `Hospital QR Code\n\nLabel: ${token.label}\nURL: ${token.url}\nToken ID: ${token.id}`,
      });
    } catch {}
  }, []);

  const handleFlagToggle = useCallback(async (flag, value) => {
    if (!selHospId) { return; }
    const updated = await updateConfig(selHospId, { [flag]: value });
    setCfg(updated);
  }, [selHospId]);

  const tokens = cfg?.qrTokens || [];

  if (loading) {
    return (
      <View style={s.root}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={s.headerBar}>
          <TouchableOpacity style={s.backBtn} onPress={onBack}>
            <Text style={s.backArrow}>‹</Text>
          </TouchableOpacity>
          <Text style={s.headerTitle}>QR Generator</Text>
          <View style={{ width: 36 }} />
        </View>
        <View style={s.loadingWrap}>
          <ActivityIndicator color={PRIMARY_LT} size="large" />
          <Text style={s.loadingTxt}>Loading hospitals…</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={PRIMARY} />

      <View style={s.headerBar}>
        <TouchableOpacity style={s.backBtn} onPress={onBack} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.backArrow}>‹</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>QR Code Generator</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView style={s.flex} contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>

        {/* ── Select hospital ── */}
        <Text style={s.sectionLabel}>SELECT HOSPITAL</Text>
        {polygons.length === 0 ? (
          <View style={s.emptyCard}>
            <Text style={s.emptyIcon}>🏥</Text>
            <Text style={s.emptyTitle}>No Hospitals Configured</Text>
            <Text style={s.emptySub}>Configure at least one hospital boundary first using the Coordinate Configuration flow.</Text>
          </View>
        ) : (
          polygons.map(p => (
            <HospPill
              key={p.hospitalId}
              name={p.properties?.hospitalName || `Hospital ${p.hospitalId}`}
              selected={String(selHospId) === String(p.hospitalId)}
              onPress={() => selectHospital(p.hospitalId)}
            />
          ))
        )}

        {/* ── Hospital config flags ── */}
        {cfg && (
          <>
            <Text style={[s.sectionLabel, { marginTop: 20 }]}>VERIFICATION FLAGS</Text>
            <View style={s.flagCard}>
              <View style={s.flagRow}>
                <View style={s.flagInfo}>
                  <Text style={s.flagName}>QR Code Location Verification</Text>
                  <Text style={s.flagDesc}>Require GPS check when scanning QR codes</Text>
                </View>
                <Switch
                  value={cfg.qr_location_verification_enabled}
                  onValueChange={v => handleFlagToggle('qr_location_verification_enabled', v)}
                  trackColor={{ false: BORDER, true: `${ACCENT}66` }}
                  thumbColor={cfg.qr_location_verification_enabled ? ACCENT : TEXT3}
                />
              </View>
              <View style={s.flagDivider} />
              <View style={s.flagRow}>
                <View style={s.flagInfo}>
                  <Text style={s.flagName}>Mobile App Location Verification</Text>
                  <Text style={s.flagDesc}>Require GPS check after login</Text>
                </View>
                <Switch
                  value={cfg.mobile_app_location_verification_enabled}
                  onValueChange={v => handleFlagToggle('mobile_app_location_verification_enabled', v)}
                  trackColor={{ false: BORDER, true: `${ACCENT}66` }}
                  thumbColor={cfg.mobile_app_location_verification_enabled ? ACCENT : TEXT3}
                />
              </View>
            </View>

            {/* ── QR Tokens ── */}
            <Text style={[s.sectionLabel, { marginTop: 20 }]}>QR CODE TOKENS</Text>

            {tokens.length === 0 && !addingToken && (
              <View style={[s.emptyCard, { paddingVertical: 20 }]}>
                <Text style={s.emptyIcon}>📲</Text>
                <Text style={s.emptyTitle}>No QR Tokens</Text>
                <Text style={s.emptySub}>Add a QR token to generate a scannable code for this hospital.</Text>
              </View>
            )}

            {tokens.map(token => (
              <View key={token.id} style={[s.tokenCard, !token.active && s.tokenCardOff]}>
                <View style={s.tokenTop}>
                  <QRVisual size={72} />
                  <View style={s.tokenInfo}>
                    <Text style={s.tokenLabel}>{token.label}</Text>
                    <Text style={s.tokenUrl} numberOfLines={2}>{token.url}</Text>
                    <Text style={s.tokenId}>{token.id}</Text>
                  </View>
                </View>
                <View style={s.tokenActions}>
                  <Switch
                    value={token.active}
                    onValueChange={() => handleToggle(token.id)}
                    trackColor={{ false: BORDER, true: `${ACCENT}66` }}
                    thumbColor={token.active ? ACCENT : TEXT3}
                  />
                  <TouchableOpacity style={s.shareBtn} onPress={() => handleShare(token)}>
                    <Text style={s.shareTxt}>↗  Share</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.delBtn} onPress={() => handleDelete(token.id, token.label)}>
                    <Text style={s.delTxt}>🗑</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}

            {/* Add token form */}
            {addingToken ? (
              <View style={s.addForm}>
                <Text style={s.addFormTitle}>New QR Token</Text>
                <Text style={s.fieldLbl}>LABEL</Text>
                <TextInput
                  style={s.input}
                  value={tokenLabel}
                  onChangeText={setTokenLabel}
                  placeholder="e.g. Patient Feedback – OPD"
                  placeholderTextColor={TEXT3}
                />
                <Text style={s.fieldLbl}>URL</Text>
                <TextInput
                  style={s.input}
                  value={tokenUrl}
                  onChangeText={setTokenUrl}
                  placeholder="https://www.example.com/feedback"
                  placeholderTextColor={TEXT3}
                  autoCapitalize="none"
                  keyboardType="url"
                />
                <View style={s.addFormBtns}>
                  <TouchableOpacity
                    style={[s.saveTokenBtn, saving && { opacity: 0.5 }]}
                    onPress={handleAddToken}
                    disabled={saving}>
                    {saving
                      ? <ActivityIndicator color={TEXT1} size="small" />
                      : <Text style={s.saveTokenTxt}>Generate QR Token</Text>}
                  </TouchableOpacity>
                  <TouchableOpacity style={s.cancelBtn} onPress={() => { setAddingToken(false); setTokenLabel(''); setTokenUrl(''); }}>
                    <Text style={s.cancelTxt}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity style={s.addTokenBtn} onPress={() => setAddingToken(true)}>
                <Text style={s.addTokenTxt}>＋  Add QR Token</Text>
              </TouchableOpacity>
            )}
          </>
        )}

      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1, backgroundColor: BG },
  flex:   { flex: 1 },
  scroll: { padding: 16, paddingBottom: 48 },

  headerBar: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: PRIMARY,
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 16, paddingHorizontal: 16, gap: 10,
  },
  backBtn:     { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  backArrow:   { color: TEXT1, fontSize: 24, fontWeight: '700', lineHeight: 28, marginTop: -2 },
  headerTitle: { flex: 1, color: TEXT1, fontSize: 17, fontWeight: '800', textAlign: 'center' },

  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  loadingTxt:  { color: TEXT2, fontSize: 13 },

  sectionLabel: { color: TEXT2, fontSize: 11, fontWeight: '800', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 10 },

  emptyCard:  { backgroundColor: CARD, borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 20, alignItems: 'center', marginBottom: 12 },
  emptyIcon:  { fontSize: 36, marginBottom: 10 },
  emptyTitle: { color: TEXT1, fontSize: 15, fontWeight: '700', marginBottom: 6, textAlign: 'center' },
  emptySub:   { color: TEXT2, fontSize: 12, textAlign: 'center', lineHeight: 18 },

  flagCard: { backgroundColor: CARD, borderRadius: 14, borderWidth: 1, borderColor: BORDER, marginBottom: 4, overflow: 'hidden' },
  flagRow:  { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  flagInfo: { flex: 1 },
  flagName: { color: TEXT1, fontSize: 13, fontWeight: '700', marginBottom: 2 },
  flagDesc: { color: TEXT2, fontSize: 11 },
  flagDivider: { height: 1, backgroundColor: BORDER },

  tokenCard:    { backgroundColor: CARD, borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 10 },
  tokenCardOff: { opacity: 0.55 },
  tokenTop:     { flexDirection: 'row', gap: 12, marginBottom: 12 },
  tokenInfo:    { flex: 1 },
  tokenLabel:   { color: TEXT1, fontSize: 14, fontWeight: '800', marginBottom: 4 },
  tokenUrl:     { color: PRIMARY_LT, fontSize: 11, marginBottom: 3, lineHeight: 16 },
  tokenId:      { color: TEXT3, fontSize: 9, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  tokenActions: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: BORDER, paddingTop: 10 },
  shareBtn:     { flex: 1, height: 36, borderRadius: 10, backgroundColor: 'rgba(33,150,243,0.12)', borderWidth: 1, borderColor: 'rgba(33,150,243,0.3)', alignItems: 'center', justifyContent: 'center' },
  shareTxt:     { color: PRIMARY_LT, fontSize: 12, fontWeight: '700' },
  delBtn:       { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(239,83,80,0.1)', borderWidth: 1, borderColor: 'rgba(239,83,80,0.3)', alignItems: 'center', justifyContent: 'center' },
  delTxt:       { fontSize: 16 },

  addForm:       { backgroundColor: CARD, borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 10 },
  addFormTitle:  { color: TEXT1, fontSize: 15, fontWeight: '800', marginBottom: 14 },
  fieldLbl:      { color: TEXT2, fontSize: 10, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 6, marginTop: 10 },
  input:         { backgroundColor: CARD2, borderRadius: 10, borderWidth: 1, borderColor: BORDER, color: TEXT1, fontSize: 14, paddingHorizontal: 12, height: 46 },
  addFormBtns:   { flexDirection: 'row', gap: 10, marginTop: 16 },
  saveTokenBtn:  { flex: 1, height: 46, borderRadius: 12, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  saveTokenTxt:  { color: TEXT1, fontSize: 14, fontWeight: '800' },
  cancelBtn:     { flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: BORDER, backgroundColor: CARD2, alignItems: 'center', justifyContent: 'center' },
  cancelTxt:     { color: TEXT2, fontSize: 14, fontWeight: '600' },

  addTokenBtn: { height: 50, borderRadius: 12, backgroundColor: PRIMARY, alignItems: 'center', justifyContent: 'center', marginBottom: 10, shadowColor: PRIMARY, shadowOpacity: 0.5, shadowRadius: 8, elevation: 5 },
  addTokenTxt: { color: TEXT1, fontSize: 15, fontWeight: '800' },
});
