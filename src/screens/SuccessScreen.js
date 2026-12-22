/**
 * SuccessScreen.js — Step 8
 * "Success Message"
 *
 * Blueprint image shows:
 *  • White/green checkmark in a circle
 *  • Bold "Configuration Saved Successfully!"
 *  • Subtitle: "Polygon with 10 coordinates saved for ABC Multispeciality Hospital"
 *  • Blue "OK" button (not "Done")
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const PRIMARY    = '#1565C0';
const PRIMARY_LT = '#2196F3';
const ACCENT     = '#4CAF50';
const BG         = '#0A1628';
const CARD       = '#102B52';
const BORDER     = '#1E3A6E';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#90A4AE';
const TEXT3      = '#4A6480';

export default function SuccessScreen({ hospital, geoJSON, onDone, onViewPolygon, onViewList, onBack }) {
  const [jsonExpanded, setJsonExpanded] = useState(false);

  const checkScale  = useRef(new Animated.Value(0)).current;
  const checkOpacity = useRef(new Animated.Value(0)).current;
  const contentOp   = useRef(new Animated.Value(0)).current;
  const contentY    = useRef(new Animated.Value(24)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.delay(150),
      Animated.parallel([
        Animated.spring(checkScale,  { toValue: 1, friction: 4, tension: 80, useNativeDriver: true }),
        Animated.timing(checkOpacity,{ toValue: 1, duration: 300, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(contentOp, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(contentY,  { toValue: 0, duration: 400, useNativeDriver: true }),
      ]),
    ]).start();
  }, [checkScale, checkOpacity, contentOp, contentY]);

  const ptCount =
    geoJSON?.geometry?.coordinates?.length ??
    geoJSON?.properties?.coordinateCount ??
    0;

  const hospName = hospital?.name || 'Hospital';

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      {/* Background blobs */}
      <View style={s.blob1} />
      <View style={s.blob2} />

      {/* Back button — fixed top-left overlay */}
      {onBack && (
        <TouchableOpacity
          style={s.backBtn}
          onPress={onBack}
          activeOpacity={0.75}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.backBtnTxt}>‹  Back</Text>
        </TouchableOpacity>
      )}

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>

        {/* Checkmark circle */}
        <Animated.View style={[s.checkWrap, { transform: [{ scale: checkScale }], opacity: checkOpacity }]}>
          <View style={s.checkOuter}>
            <View style={s.checkInner}>
              <Text style={s.checkmark}>✓</Text>
            </View>
          </View>
        </Animated.View>

        {/* Text content */}
        <Animated.View style={[s.textBlock, { opacity: contentOp, transform: [{ translateY: contentY }] }]}>
          <Text style={s.heading}>Configuration Saved{'\n'}Successfully!</Text>
          <Text style={s.sub}>
            Polygon with {ptCount} coordinates saved for{'\n'}{hospName}
          </Text>
        </Animated.View>

        {/* Info card */}
        <Animated.View style={[s.infoCard, { opacity: contentOp }]}>
          <View style={s.infoRow}>
            <Text style={s.infoLbl}>HOSPITAL</Text>
            <Text style={s.infoVal}>{hospName}</Text>
          </View>
          <View style={s.infoDivider} />
          <View style={s.infoRow}>
            <Text style={s.infoLbl}>COORDINATES</Text>
            <Text style={[s.infoVal, { color: ACCENT }]}>{ptCount} points</Text>
          </View>
          {!!hospital?.code && (
            <>
              <View style={s.infoDivider} />
              <View style={s.infoRow}>
                <Text style={s.infoLbl}>HOSPITAL ID</Text>
                <Text style={s.infoVal}>{hospital.code}</Text>
              </View>
            </>
          )}
        </Animated.View>

        {/* GeoJSON preview (collapsible) */}
        <Animated.View style={[s.jsonSection, { opacity: contentOp }]}>
          <TouchableOpacity
            style={s.jsonToggle}
            onPress={() => setJsonExpanded(v => !v)}
            activeOpacity={0.8}>
            <Text style={s.jsonLbl}>📄  GeoJSON Preview</Text>
            <Text style={s.jsonChev}>{jsonExpanded ? '▴' : '▾'}</Text>
          </TouchableOpacity>
          {jsonExpanded && (
            <View style={s.jsonBody}>
              <Text style={s.jsonTxt} selectable numberOfLines={8}>
                {`{\n  "hospitalId": ${hospital?.id},\n  "type": "Feature",\n  "geometry": {\n    "type": "Polygon",\n    "coordinates": [ ... ${ptCount} pts ]\n  }\n}`}
              </Text>
            </View>
          )}
        </Animated.View>

        {/* Buttons */}
        <Animated.View style={[s.btnGroup, { opacity: contentOp }]}>
          {/* OK button — matches blueprint */}
          <TouchableOpacity style={s.okBtn} onPress={onDone} activeOpacity={0.84}>
            <Text style={s.okTxt}>OK</Text>
          </TouchableOpacity>

          {/* View Configured Hospital List */}
          <TouchableOpacity style={s.listBtn} onPress={onViewList} activeOpacity={0.8}>
            <Text style={s.listBtnTxt}>🏥  View Configured Hospital List</Text>
          </TouchableOpacity>

          {/* View Polygon */}
          {!!onViewPolygon && (
            <TouchableOpacity style={s.ghostBtn} onPress={onViewPolygon} activeOpacity={0.8}>
              <Text style={s.ghostTxt}>View Polygon  →</Text>
            </TouchableOpacity>
          )}
        </Animated.View>

      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1, backgroundColor: BG },
  scroll: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 24, paddingTop: 100, paddingBottom: 48 },

  // Back button — fixed top-left
  backBtn: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 54 : 44,
    left: 16,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16,43,82,0.90)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: BORDER,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  backBtnTxt: {
    color: TEXT1,
    fontSize: 15,
    fontWeight: '700',
  },

  blob1: { position: 'absolute', width: 320, height: 320, borderRadius: 160, backgroundColor: '#0D47A1', opacity: 0.2, top: -80, right: -80 },
  blob2: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: '#1565C0', opacity: 0.15, bottom: -40, left: -60 },

  checkWrap:  { marginBottom: 28 },
  checkOuter: {
    width: 120, height: 120, borderRadius: 60,
    backgroundColor: 'rgba(76,175,80,0.15)',
    borderWidth: 2.5, borderColor: 'rgba(76,175,80,0.4)',
    alignItems: 'center', justifyContent: 'center',
  },
  checkInner: {
    width: 88, height: 88, borderRadius: 44,
    backgroundColor: ACCENT,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: ACCENT, shadowOpacity: 0.6, shadowRadius: 20, elevation: 12,
  },
  checkmark: { color: TEXT1, fontSize: 48, fontWeight: '900', lineHeight: 56 },

  textBlock: { alignItems: 'center', marginBottom: 24, width: '100%' },
  heading:   { color: TEXT1, fontSize: 24, fontWeight: '900', textAlign: 'center', lineHeight: 32, marginBottom: 10 },
  sub:       { color: TEXT2, fontSize: 14, textAlign: 'center', lineHeight: 22 },

  infoCard: {
    width: '100%', backgroundColor: CARD, borderRadius: 16,
    borderWidth: 1, borderColor: BORDER, marginBottom: 14, overflow: 'hidden',
  },
  infoRow:     { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  infoLbl:     { color: TEXT3, fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  infoVal:     { color: TEXT1, fontSize: 14, fontWeight: '700' },
  infoDivider: { height: 1, backgroundColor: BORDER },

  jsonSection: { width: '100%', backgroundColor: CARD, borderRadius: 14, borderWidth: 1, borderColor: BORDER, overflow: 'hidden', marginBottom: 20 },
  jsonToggle:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 13 },
  jsonLbl:     { color: PRIMARY_LT, fontSize: 13, fontWeight: '800' },
  jsonChev:    { color: TEXT2, fontSize: 14 },
  jsonBody:    { backgroundColor: '#060C1A', padding: 12, borderTopWidth: 1, borderTopColor: BORDER },
  jsonTxt:     { color: '#80DEEA', fontSize: 10, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', lineHeight: 17 },

  btnGroup: { width: '100%', gap: 12 },
  okBtn: {
    height: 52, borderRadius: 12,
    backgroundColor: PRIMARY_LT,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: PRIMARY_LT, shadowOpacity: 0.45, shadowRadius: 12, elevation: 7,
  },
  okTxt: { color: TEXT1, fontSize: 18, fontWeight: '900', letterSpacing: 1 },

  listBtn:    { height: 50, borderRadius: 12, borderWidth: 1.5, borderColor: BORDER, backgroundColor: CARD, alignItems: 'center', justifyContent: 'center' },
  listBtnTxt: { color: TEXT2, fontSize: 13, fontWeight: '700' },

  ghostBtn:  { height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: PRIMARY_LT, backgroundColor: 'rgba(33,150,243,0.07)', alignItems: 'center', justifyContent: 'center' },
  ghostTxt:  { color: PRIMARY_LT, fontSize: 14, fontWeight: '700' },
});
