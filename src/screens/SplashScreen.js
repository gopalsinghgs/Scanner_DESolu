/**
 * SplashScreen.js
 *
 * First screen the user sees when the app opens.
 * Auto-navigates to MapScreen after 3 seconds.
 *
 * Props
 *   onFinish() — called when the splash timer completes
 */

import React, {useEffect, useRef} from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

const {width: SW} = Dimensions.get('window');

const SplashScreen = ({onFinish}) => {
  // ── Animation values ──────────────────────────────────────────────────────
  const logoScale   = useRef(new Animated.Value(0.3)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const tagOpacity  = useRef(new Animated.Value(0)).current;
  const ringScale1  = useRef(new Animated.Value(0.5)).current;
  const ringOpacity1 = useRef(new Animated.Value(0.6)).current;
  const ringScale2  = useRef(new Animated.Value(0.5)).current;
  const ringOpacity2 = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    // ── Pulse rings (loop) ────────────────────────────────────────────────
    const pulsate = (scale, opacity, delay) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.parallel([
            Animated.timing(scale, {
              toValue: 1.6,
              duration: 1600,
              easing: Easing.out(Easing.ease),
              useNativeDriver: true,
            }),
            Animated.timing(opacity, {
              toValue: 0,
              duration: 1600,
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(scale, {toValue: 0.5, duration: 0, useNativeDriver: true}),
            Animated.timing(opacity, {toValue: 0.6, duration: 0, useNativeDriver: true}),
          ]),
        ]),
      );

    pulsate(ringScale1, ringOpacity1, 0).start();
    pulsate(ringScale2, ringOpacity2, 600).start();

    // ── Entrance sequence ─────────────────────────────────────────────────
    Animated.sequence([
      Animated.delay(200),
      // Logo pops in
      Animated.parallel([
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 5,
          tension: 60,
          useNativeDriver: true,
        }),
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(200),
      // App name fades in
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.delay(100),
      // Tagline fades in
      Animated.timing(tagOpacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      // Hold for a moment
      Animated.delay(1500),
    ]).start(() => {
      onFinish();
    });
  }, [
    logoScale, logoOpacity, textOpacity, tagOpacity,
    ringScale1, ringOpacity1, ringScale2, ringOpacity2,
    onFinish,
  ]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#060614" />

      {/* ── Background gradient dots ── */}
      <View style={styles.bgDot1} />
      <View style={styles.bgDot2} />

      {/* ── Pulsing rings behind logo ── */}
      <Animated.View
        style={[
          styles.ring,
          {transform: [{scale: ringScale1}], opacity: ringOpacity1},
        ]}
      />
      <Animated.View
        style={[
          styles.ring,
          {transform: [{scale: ringScale2}], opacity: ringOpacity2},
        ]}
      />

      {/* ── Logo ── */}
      <Animated.View
        style={[
          styles.logoWrap,
          {transform: [{scale: logoScale}], opacity: logoOpacity},
        ]}>
        {/* Outer hexagon-like shape */}
        <View style={styles.logoOuter}>
          <View style={styles.logoInner}>
            {/* QR icon made from boxes */}
            <View style={styles.qrGrid}>
              <View style={styles.qrRow}>
                <View style={[styles.qrCell, styles.qrFilled]} />
                <View style={[styles.qrCell, styles.qrEmpty]} />
                <View style={[styles.qrCell, styles.qrFilled]} />
              </View>
              <View style={styles.qrRow}>
                <View style={[styles.qrCell, styles.qrEmpty]} />
                <View style={[styles.qrCell, styles.qrFilled]} />
                <View style={[styles.qrCell, styles.qrEmpty]} />
              </View>
              <View style={styles.qrRow}>
                <View style={[styles.qrCell, styles.qrFilled]} />
                <View style={[styles.qrCell, styles.qrEmpty]} />
                <View style={[styles.qrCell, styles.qrFilled]} />
              </View>
            </View>
          </View>
        </View>
      </Animated.View>

      {/* ── App name ── */}
      <Animated.Text style={[styles.appName, {opacity: textOpacity}]}>
        QR Scanner
      </Animated.Text>

      {/* ── Tagline ── */}
      <Animated.Text style={[styles.tagline, {opacity: tagOpacity}]}>
        Scan · Verify · Explore
      </Animated.Text>

      {/* ── Bottom brand ── */}
      <Animated.View style={[styles.bottomBar, {opacity: tagOpacity}]}>
        <View style={styles.dotRow}>
          <View style={[styles.dot, styles.dotActive]} />
          <View style={styles.dot} />
          <View style={styles.dot} />
        </View>
        <Text style={styles.versionText}>v1.0.0</Text>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#060614',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // background decorations
  bgDot1: {
    position: 'absolute',
    width: SW * 0.8,
    height: SW * 0.8,
    borderRadius: SW * 0.4,
    backgroundColor: 'rgba(0,200,83,0.04)',
    top: -SW * 0.2,
    right: -SW * 0.3,
  },
  bgDot2: {
    position: 'absolute',
    width: SW * 0.6,
    height: SW * 0.6,
    borderRadius: SW * 0.3,
    backgroundColor: 'rgba(41,121,255,0.04)',
    bottom: -SW * 0.1,
    left: -SW * 0.2,
  },

  // pulsing rings
  ring: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    borderWidth: 1.5,
    borderColor: '#00C853',
  },

  // logo
  logoWrap: {
    marginBottom: 32,
  },
  logoOuter: {
    width: 120,
    height: 120,
    borderRadius: 32,
    backgroundColor: 'rgba(0,200,83,0.15)',
    borderWidth: 2,
    borderColor: 'rgba(0,200,83,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#00C853',
    shadowOpacity: 0.5,
    shadowRadius: 20,
    shadowOffset: {width: 0, height: 0},
    elevation: 12,
  },
  logoInner: {
    width: 80,
    height: 80,
    borderRadius: 20,
    backgroundColor: 'rgba(0,200,83,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // QR grid icon
  qrGrid: {gap: 4},
  qrRow: {flexDirection: 'row', gap: 4},
  qrCell: {width: 16, height: 16, borderRadius: 3},
  qrFilled: {backgroundColor: '#00C853'},
  qrEmpty: {backgroundColor: 'rgba(0,200,83,0.2)'},

  // text
  appName: {
    fontSize: 34,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 1,
    marginBottom: 10,
  },
  tagline: {
    fontSize: 14,
    color: '#00C853',
    letterSpacing: 3,
    textTransform: 'uppercase',
    fontWeight: '500',
  },

  // bottom
  bottomBar: {
    position: 'absolute',
    bottom: 48,
    alignItems: 'center',
  },
  dotRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  dotActive: {
    backgroundColor: '#00C853',
    width: 20,
    borderRadius: 3,
  },
  versionText: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.3)',
    letterSpacing: 1,
  },
});

export default SplashScreen;
