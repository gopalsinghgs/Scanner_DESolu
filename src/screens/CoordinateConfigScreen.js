/**
 * CoordinateConfigScreen.js — Step 3
 * "Click Co-ordinates Configure"
 *
 * Blueprint image shows:
 *  • Blue header "Coordinate Configuration"
 *  • Large map illustration with red location pin
 *  • Bold title "Coordinate Configuration"
 *  • Subtitle "Configure hospital polygon coordinates on Google Maps"
 *  • Full-width blue "Proceed" button
 */

import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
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

export default function CoordinateConfigScreen({ onProceed, onBack, configuredCount = 0 }) {
  const iconScale = useRef(new Animated.Value(0.6)).current;
  const iconOpac  = useRef(new Animated.Value(0)).current;
  const contentOp = useRef(new Animated.Value(0)).current;
  const contentY  = useRef(new Animated.Value(20)).current;
  const btnOp     = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.spring(iconScale, { toValue: 1, friction: 5, tension: 70, useNativeDriver: true }),
        Animated.timing(iconOpac,  { toValue: 1, duration: 350, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(contentOp, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.timing(contentY,  { toValue: 0, duration: 300, useNativeDriver: true }),
      ]),
      Animated.timing(btnOp, { toValue: 1, duration: 250, useNativeDriver: true }),
    ]).start();
  }, []);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={PRIMARY} />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={onBack} style={s.backBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.backArrow}>‹</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>Coordinate Configuration</Text>
        <View style={{ width: 36 }} />
      </View>

      {/* Body */}
      <View style={s.body}>

        {/* Map illustration */}
        <Animated.View style={[s.illustrationWrap, { transform: [{ scale: iconScale }], opacity: iconOpac }]}>
          <View style={s.mapCard}>
            {/* Map background grid */}
            <View style={s.mapBg}>
              <View style={[s.gridH, { top: '30%' }]} />
              <View style={[s.gridH, { top: '60%' }]} />
              <View style={[s.gridV, { left: '30%' }]} />
              <View style={[s.gridV, { left: '65%' }]} />
            </View>
            {/* Map location areas (simulated land masses) */}
            <View style={[s.landPatch, { top: '15%', left: '10%', width: '35%', height: '30%', borderRadius: 20 }]} />
            <View style={[s.landPatch, { top: '50%', left: '50%', width: '40%', height: '35%', borderRadius: 15 }]} />
            {/* Red location pin */}
            <View style={s.pinWrap}>
              <View style={s.pinHead} />
              <View style={s.pinTail} />
              <View style={s.pinShadow} />
            </View>
          </View>
        </Animated.View>

        {/* Text + buttons */}
        <Animated.View style={[s.textBlock, { opacity: contentOp, transform: [{ translateY: contentY }] }]}>
          <Text style={s.mainTitle}>Coordinate Configuration</Text>
          <Text style={s.mainSub}>Configure hospital polygon coordinates on Google Maps</Text>
        </Animated.View>

        {/* Spacer */}
        <View style={{ flex: 1 }} />

        {/* Proceed button */}
        <Animated.View style={[s.btnWrap, { opacity: btnOp }]}>
          <TouchableOpacity style={s.proceedBtn} onPress={() => onProceed && onProceed()} activeOpacity={0.84}>
            <Text style={s.proceedTxt}>Proceed</Text>
          </TouchableOpacity>

          {configuredCount > 0 && (
            <TouchableOpacity style={s.listBtn} onPress={() => onProceed && onProceed('viewList')} activeOpacity={0.8}>
              <Text style={s.listBtnTxt}>🏥  View Configured Hospital List  ({configuredCount})</Text>
            </TouchableOpacity>
          )}
        </Animated.View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },

  header: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: PRIMARY,
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 16, paddingHorizontal: 16, gap: 10,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },
  backArrow:   { color: TEXT1, fontSize: 24, fontWeight: '700', lineHeight: 28, marginTop: -2 },
  headerTitle: { flex: 1, color: TEXT1, fontSize: 18, fontWeight: '800', textAlign: 'center' },

  body: { flex: 1, paddingHorizontal: 24, paddingTop: 32, paddingBottom: Platform.OS === 'ios' ? 36 : 24, alignItems: 'center' },

  illustrationWrap: { marginBottom: 28, alignItems: 'center' },
  mapCard: {
    width: 200, height: 160, borderRadius: 16,
    backgroundColor: '#B3D9F5', overflow: 'hidden',
    borderWidth: 2, borderColor: '#1E3A6E',
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, elevation: 8,
  },
  mapBg:    { ...StyleSheet.absoluteFillObject, backgroundColor: '#C8E6FA' },
  gridH:    { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(0,0,0,0.08)' },
  gridV:    { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(0,0,0,0.08)' },
  landPatch:{ position: 'absolute', backgroundColor: '#8BC34A', opacity: 0.6 },
  pinWrap:  { position: 'absolute', top: '20%', left: '42%', alignItems: 'center' },
  pinHead: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: '#E53935',
    borderWidth: 2.5, borderColor: TEXT1,
    shadowColor: '#E53935', shadowOpacity: 0.6, shadowRadius: 8, elevation: 6,
  },
  pinTail: { width: 3, height: 14, backgroundColor: '#E53935', borderRadius: 1.5, marginTop: -1 },
  pinShadow: { width: 10, height: 4, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.25)', marginTop: 1 },

  textBlock: { alignItems: 'center', paddingHorizontal: 8, marginBottom: 16 },
  mainTitle: { color: TEXT1, fontSize: 22, fontWeight: '900', textAlign: 'center', marginBottom: 10 },
  mainSub:   { color: TEXT2, fontSize: 14, textAlign: 'center', lineHeight: 20 },

  btnWrap: { width: '100%', gap: 12 },
  proceedBtn: {
    height: 52, borderRadius: 10,
    backgroundColor: PRIMARY_LT,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: PRIMARY_LT, shadowOpacity: 0.5, shadowRadius: 10, elevation: 6,
  },
  proceedTxt: { color: TEXT1, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },
  listBtn:    { height: 48, borderRadius: 10, borderWidth: 1.5, borderColor: BORDER, backgroundColor: CARD, alignItems: 'center', justifyContent: 'center' },
  listBtnTxt: { color: TEXT2, fontSize: 13, fontWeight: '700' },
});
