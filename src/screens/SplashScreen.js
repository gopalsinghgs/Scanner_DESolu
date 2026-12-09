/**
 * SplashScreen.js
 *
 * Animated splash screen shown at app launch.
 * Automatically transitions to MapScreen after the animation completes (~3.5 s).
 *
 * Props
 *   onFinish()  — called once to trigger navigation to MapScreen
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

const {width: SW, height: SH} = Dimensions.get('window');

// ─────────────────────────────────────────────────────────────────────────────
// Pulsing ring helper — renders one animated ring behind the logo
// ─────────────────────────────────────────────────────────────────────────────
const PulseRing = ({delay, size, color}) => {
  const scale   = useRef(new Animated.Value(0.4)).current;
  const opacity = useRef(new Animated.Value(0.7)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.parallel([
          Animated.timing(scale, {
            toValue: 1.8,
            duration: 1800,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0,
            duration: 1800,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(scale,   {toValue: 0.4, duration: 0, useNativeDriver: true}),
          Animated.timing(opacity, {toValue: 0.7, duration: 0, useNativeDriver: true}),
        ]),
      ]),
    ).start();
  }, [delay, opacity, scale]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1.5,
        borderColor: color,
        transform: [{scale}],
        opacity,
      }}
    />
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// SplashScreen
// ─────────────────────────────────────────────────────────────────────────────
const SplashScreen = ({onFinish}) => {
  // Animation values
  const logoScale   = useRef(new Animated.Value(0.2)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const tagOpacity  = useRef(new Animated.Value(0)).current;
  const lineWidth   = useRef(new Animated.Value(0)).current;
  const bottomOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      // 1. Logo pops in with spring bounce
      Animated.delay(300),
      Animated.parallel([
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 4,
          tension: 50,
          useNativeDriver: true,
        }),
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
      ]),

      // 2. App name fades in
      Animated.delay(150),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 450,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),

      // 3. Accent line expands
      Animated.timing(lineWidth, {
        toValue: 1,
        duration: 400,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),

      // 4. Tagline + bottom bar fade in
      Animated.delay(100),
      Animated.parallel([
        Animated.timing(tagOpacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
        Animated.timing(bottomOpacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
      ]),

      // 5. Hold
      Animated.delay(1400),
    ]).start(({finished}) => {
      if (finished) {
        onFinish();
      }
    });
  }, [
    logoScale, logoOpacity, textOpacity,
    tagOpacity, lineWidth, bottomOpacity, onFinish,
  ]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#060614" />

      {/* Background radial glow blobs */}
      <View style={styles.bgBlob1} />
      <View style={styles.bgBlob2} />
      <View style={styles.bgBlob3} />

      {/* Pulsing rings */}
      <PulseRing delay={0}    size={180} color="rgba(0,200,83,0.6)"  />
      <PulseRing delay={700}  size={180} color="rgba(0,200,83,0.4)"  />
      <PulseRing delay={1400} size={180} color="rgba(41,121,255,0.3)" />

      {/* ── Logo ── */}
      <Animated.View
        style={[
          styles.logoWrap,
          {
            opacity: logoOpacity,
            transform: [{scale: logoScale}],
          },
        ]}>
        {/* Outer glow ring */}
        <View style={styles.logoGlow} />
        {/* Main logo circle */}
        <View style={styles.logoCircle}>
          {/* Location pin icon — simple SVG-like boxes */}
          <View style={styles.pinTop} />
          <View style={styles.pinBottom} />
          {/* Inner dot */}
          <View style={styles.pinDot} />
        </View>
      </Animated.View>

      {/* ── App Name ── */}
      <Animated.Text style={[styles.appName, {opacity: textOpacity}]}>
        Scanner
      </Animated.Text>

      {/* ── Accent line ── */}
      <Animated.View
        style={[
          styles.accentLine,
          {transform: [{scaleX: lineWidth}]},
        ]}
      />

      {/* ── Tagline ── */}
      <Animated.Text style={[styles.tagline, {opacity: tagOpacity}]}>
        Scan · Locate · Verify
      </Animated.Text>

      {/* ── Bottom section ── */}
      <Animated.View style={[styles.bottomSection, {opacity: bottomOpacity}]}>
        {/* Loading dots */}
        <View style={styles.dotsRow}>
          <LoadingDots />
        </View>
        <Text style={styles.versionLabel}>v 1.0.0</Text>
      </Animated.View>
    </View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Three animated loading dots
// ─────────────────────────────────────────────────────────────────────────────
const LoadingDots = () => {
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const bounce = (val, delay) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {toValue: 1,   duration: 400, useNativeDriver: true}),
          Animated.timing(val, {toValue: 0.3, duration: 400, useNativeDriver: true}),
          Animated.delay(600),
        ]),
      );

    bounce(dot1, 0).start();
    bounce(dot2, 200).start();
    bounce(dot3, 400).start();
  }, [dot1, dot2, dot3]);

  return (
    <View style={styles.dotsRow}>
      {[dot1, dot2, dot3].map((d, i) => (
        <Animated.View
          key={i}
          style={[styles.dot, {opacity: d, transform: [{scale: d}]}]}
        />
      ))}
    </View>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#060614',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Background glow blobs */
  bgBlob1: {
    position: 'absolute',
    width: SW * 0.9,
    height: SW * 0.9,
    borderRadius: SW * 0.45,
    backgroundColor: 'rgba(0,200,83,0.045)',
    top: -SW * 0.3,
    right: -SW * 0.3,
  },
  bgBlob2: {
    position: 'absolute',
    width: SW * 0.7,
    height: SW * 0.7,
    borderRadius: SW * 0.35,
    backgroundColor: 'rgba(41,121,255,0.04)',
    bottom: -SW * 0.15,
    left: -SW * 0.25,
  },
  bgBlob3: {
    position: 'absolute',
    width: SW * 0.4,
    height: SW * 0.4,
    borderRadius: SW * 0.2,
    backgroundColor: 'rgba(0,200,83,0.03)',
    bottom: SH * 0.25,
    right: SW * 0.1,
  },

  /* Logo */
  logoWrap: {
    marginBottom: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlow: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(0,200,83,0.12)',
  },
  logoCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(0,200,83,0.18)',
    borderWidth: 2.5,
    borderColor: '#00C853',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 16,
    shadowColor: '#00C853',
    shadowOpacity: 0.6,
    shadowRadius: 24,
    shadowOffset: {width: 0, height: 0},
  },

  /* Location pin shapes */
  pinTop: {
    position: 'absolute',
    top: 18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'transparent',
    borderWidth: 4,
    borderColor: '#00C853',
  },
  pinBottom: {
    position: 'absolute',
    top: 42,
    width: 4,
    height: 24,
    backgroundColor: '#00C853',
    borderRadius: 2,
  },
  pinDot: {
    position: 'absolute',
    top: 29,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#00C853',
  },

  /* Text */
  appName: {
    fontSize: 38,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: 2,
    marginBottom: 10,
    textShadowColor: 'rgba(0,200,83,0.3)',
    textShadowOffset: {width: 0, height: 0},
    textShadowRadius: 10,
  },
  accentLine: {
    width: 60,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#00C853',
    marginBottom: 14,
  },
  tagline: {
    fontSize: 13,
    color: 'rgba(0,200,83,0.85)',
    letterSpacing: 3.5,
    textTransform: 'uppercase',
    fontWeight: '600',
  },

  /* Bottom */
  bottomSection: {
    position: 'absolute',
    bottom: 50,
    alignItems: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#00C853',
  },
  versionLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.25)',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
});

export default SplashScreen;
