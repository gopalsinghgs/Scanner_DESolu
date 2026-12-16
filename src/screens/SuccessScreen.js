/**
 * SuccessScreen.js  —  Step 6
 *
 * MAX Hospital – Patient Delight & Helpdesk Management  |  DreamSol
 *
 * Premium redesign:
 *  • Animated concentric pulsing rings behind checkmark
 *  • Spring-scale + fade checkmark entrance
 *  • Confetti dots with staggered appearance
 *  • Glassmorphism hospital card
 *  • Collapsible GeoJSON preview (monospace)
 *  • Staggered section fade-ins (150 ms offsets)
 *  • Done (primary) + View Polygon (ghost) buttons
 *
 * ALL EXISTING LOGIC + PROPS PRESERVED.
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

// ─── Design tokens ────────────────────────────────────────────────────────────
const PRIMARY    = '#0A84FF';
const PRIMARY_DK = '#005EC4';
const ACCENT     = '#30D158';
const BG         = '#0C0F1E';
const SURFACE    = '#131729';
const SURFACE2   = '#1C2033';
const BORDER     = '#2A2F4A';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#A0AABF';
const TEXT3      = '#4A5168';

// Confetti dot colours
const DOT_COLORS = [PRIMARY, ACCENT, '#FF9F0A', '#5E5CE6', '#FF453A', '#FF375F', '#64D2FF', '#FFD60A'];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function useFadeIn(delay = 0) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 480,
      delay,
      useNativeDriver: true,
    }).start();
  }, [anim, delay]);
  return anim;
}

// ─── Pulsing ring ─────────────────────────────────────────────────────────────
function PulseRing({ size, delay, color = PRIMARY }) {
  const scale   = useRef(new Animated.Value(0.6)).current;
  const opacity = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.parallel([
          Animated.timing(scale,   { toValue: 1.6, duration: 1800, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0,   duration: 1800, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(scale,   { toValue: 0.6, duration: 0, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0.5, duration: 0, useNativeDriver: true }),
        ]),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [scale, opacity, delay]);

  return (
    <Animated.View
      style={[
        s.pulseRing,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: color,
          transform: [{ scale }],
          opacity,
        },
      ]}
    />
  );
}

// ─── Confetti dot ─────────────────────────────────────────────────────────────
function ConfettiDot({ top, left, right, bottom, color, size, delay }) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.delay(delay),
      Animated.spring(anim, { toValue: 1, friction: 5, tension: 60, useNativeDriver: true }),
    ]).start();
  }, [anim, delay]);

  return (
    <Animated.View
      style={[
        s.confettiDot,
        {
          top,
          left,
          right,
          bottom,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          transform: [{ scale: anim }],
          opacity: anim,
        },
      ]}
    />
  );
}

// ─── Confetti dot layout ─────────────────────────────────────────────────────
const CONFETTI = [
  { top: 30,  left: 30,  color: DOT_COLORS[0], size: 10, delay: 600  },
  { top: 50,  right: 25, color: DOT_COLORS[1], size: 7,  delay: 700  },
  { top: 100, left: 18,  color: DOT_COLORS[2], size: 8,  delay: 750  },
  { top: 80,  right: 40, color: DOT_COLORS[3], size: 6,  delay: 800  },
  { top: 160, left: 10,  color: DOT_COLORS[4], size: 9,  delay: 650  },
  { top: 140, right: 15, color: DOT_COLORS[5], size: 7,  delay: 850  },
  { top: 220, left: 35,  color: DOT_COLORS[6], size: 6,  delay: 900  },
  { top: 200, right: 30, color: DOT_COLORS[7], size: 8,  delay: 820  },
  { top: 270, left: 60,  color: DOT_COLORS[0], size: 5,  delay: 950  },
  { top: 250, right: 55, color: DOT_COLORS[2], size: 7,  delay: 970  },
];

// ─── Screen ───────────────────────────────────────────────────────────────────
export default function SuccessScreen({ hospital, geoJSON, onDone, onViewPolygon }) {
  const [jsonExpanded, setJsonExpanded] = useState(false);

  // Checkmark: spring scale + fade
  const checkScale = useRef(new Animated.Value(0)).current;
  const checkOpacity = useRef(new Animated.Value(0)).current;

  // Staggered section fade-ins
  const fadeTitle  = useFadeIn(500);
  const fadeCard   = useFadeIn(650);
  const fadeJson   = useFadeIn(800);
  const fadeBtns   = useFadeIn(950);

  useEffect(() => {
    Animated.sequence([
      Animated.delay(200),
      Animated.parallel([
        Animated.spring(checkScale, {
          toValue: 1,
          friction: 4,
          tension: 80,
          useNativeDriver: true,
        }),
        Animated.timing(checkOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [checkScale, checkOpacity]);

  const ptCount =
    geoJSON?.geometry?.coordinates?.length ??
    geoJSON?.properties?.coordinateCount ??
    0;

  const jsonPreview = JSON.stringify(
    {
      hospitalId: hospital?.id,
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [`… ${ptCount} pts`] },
    },
    null,
    2,
  );

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* ── Confetti dots (absolute, behind content) ── */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {CONFETTI.map((d, i) => (
          <ConfettiDot key={i} {...d} />
        ))}
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        bounces={false}>

        {/* ── Pulsing rings + checkmark ── */}
        <View style={s.ringZone}>
          <PulseRing size={260} delay={0}   color={PRIMARY} />
          <PulseRing size={200} delay={400} color={ACCENT}  />
          <PulseRing size={150} delay={800} color={PRIMARY} />

          {/* Outer ring (120px) */}
          <Animated.View
            style={[
              s.outerRing,
              { transform: [{ scale: checkScale }], opacity: checkOpacity },
            ]}>
            {/* Inner green circle (90px) */}
            <View style={s.innerCircle}>
              <Text style={s.checkmark}>✓</Text>
            </View>
          </Animated.View>
        </View>

        {/* ── Title ── */}
        <Animated.View style={[s.titleWrap, { opacity: fadeTitle }]}>
          <Text style={s.titleMain}>Configuration Saved!</Text>
          <Text style={s.titleSub}>
            Polygon with <Text style={s.titleHighlight}>{ptCount} coordinates</Text> stored
          </Text>
        </Animated.View>

        {/* ── Hospital glassmorphism card ── */}
        <Animated.View style={[s.hospCard, { opacity: fadeCard }]}>
          <View style={s.hospCardInner}>
            {/* Icon area */}
            <View style={s.hospIconWrap}>
              <Text style={s.hospIcon}>🏥</Text>
            </View>
            {/* Text */}
            <View style={s.hospCardBody}>
              <Text style={s.hospLbl}>CONFIGURED HOSPITAL</Text>
              <Text style={s.hospName}>{hospital?.name}</Text>
              <Text style={s.hospCode}>{hospital?.code}</Text>
            </View>
          </View>
          {/* Success glow strip */}
          <View style={s.hospGlowStrip} />
        </Animated.View>

        {/* ── GeoJSON preview (collapsible) ── */}
        <Animated.View style={[s.jsonSection, { opacity: fadeJson }]}>
          <TouchableOpacity
            style={s.jsonToggleRow}
            onPress={() => setJsonExpanded(v => !v)}
            activeOpacity={0.7}>
            <View style={s.jsonToggleLeft}>
              <Text style={s.jsonDot}>{}</Text>
              <Text style={s.jsonLbl}>GeoJSON Preview</Text>
            </View>
            <View style={[s.jsonChevWrap, jsonExpanded && s.jsonChevOpen]}>
              <Text style={s.jsonChev}>›</Text>
            </View>
          </TouchableOpacity>

          {jsonExpanded && (
            <View style={s.jsonBody}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={s.jsonScroll}>
                <Text style={s.jsonTxt} selectable>{jsonPreview}</Text>
              </ScrollView>
            </View>
          )}
        </Animated.View>

        {/* ── Action buttons ── */}
        <Animated.View style={[s.btnGroup, { opacity: fadeBtns }]}>
          {/* Done — primary */}
          <TouchableOpacity style={s.doneBtn} onPress={onDone} activeOpacity={0.85}>
            <Text style={s.doneTxt}>Done</Text>
          </TouchableOpacity>

          {/* View Polygon — ghost/outlined */}
          {!!onViewPolygon && (
            <TouchableOpacity
              style={s.ghostBtn}
              onPress={onViewPolygon}
              activeOpacity={0.8}>
              <Text style={s.ghostTxt}>View Polygon  →</Text>
            </TouchableOpacity>
          )}
        </Animated.View>

      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root:   { flex: 1, backgroundColor: BG },
  scroll: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 20, paddingTop: 50, paddingBottom: 48 },

  // Confetti
  confettiDot: { position: 'absolute' },

  // Pulse rings + checkmark area
  ringZone: {
    width: 280,
    height: 280,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  pulseRing: {
    position: 'absolute',
    borderWidth: 1.5,
  },

  // Double-ring checkmark
  outerRing: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 2,
    borderColor: 'rgba(48,209,88,0.4)',
    backgroundColor: 'rgba(48,209,88,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: ACCENT,
    shadowOpacity: 0.6,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 4 },
    elevation: 14,
  },
  checkmark: { color: TEXT1, fontSize: 46, fontWeight: '900', lineHeight: 56 },

  // Title
  titleWrap: { alignItems: 'center', marginBottom: 24 },
  titleMain: {
    color: TEXT1,
    fontSize: 28,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  titleSub:       { color: TEXT2, fontSize: 14, textAlign: 'center', marginTop: 6 },
  titleHighlight: { color: ACCENT, fontWeight: '700' },

  // Hospital card (glassmorphism)
  hospCard: {
    width: '100%',
    backgroundColor: SURFACE,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
    marginBottom: 14,
  },
  hospCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 14,
  },
  hospIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(10,132,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(10,132,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  hospIcon:     { fontSize: 24 },
  hospCardBody: { flex: 1 },
  hospLbl: {
    color: TEXT3,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  hospName: { color: TEXT1, fontSize: 16, fontWeight: '800', marginBottom: 3 },
  hospCode: { color: TEXT3, fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  hospGlowStrip: {
    height: 3,
    backgroundColor: ACCENT,
    opacity: 0.6,
  },

  // GeoJSON collapsible
  jsonSection: {
    width: '100%',
    backgroundColor: SURFACE2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
    marginBottom: 24,
  },
  jsonToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  jsonToggleLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  jsonDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#64D2FF',
    // Note: fontSize 0 to hide text, visual dot from width/height
    fontSize: 0,
  },
  jsonLbl: { color: '#64D2FF', fontSize: 13, fontWeight: '700' },
  jsonChevWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: BORDER,
  },
  jsonChev:     { color: TEXT2, fontSize: 18, fontWeight: '700' },
  jsonChevOpen: { transform: [{ rotate: '90deg' }] },
  jsonBody: {
    backgroundColor: '#060810',
    borderTopWidth: 1,
    borderTopColor: BORDER,
    padding: 14,
  },
  jsonScroll: { maxHeight: 180 },
  jsonTxt: {
    color: '#80DEEA',
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    lineHeight: 18,
  },

  // Buttons
  btnGroup: { width: '100%', gap: 12 },

  doneBtn: {
    height: 56,
    borderRadius: 16,
    backgroundColor: PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: PRIMARY,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  doneTxt: { color: TEXT1, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },

  ghostBtn: {
    height: 56,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,132,255,0.07)',
  },
  ghostTxt: { color: PRIMARY, fontSize: 15, fontWeight: '800', letterSpacing: 0.3 },
});
