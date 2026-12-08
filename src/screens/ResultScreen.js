/**
 * ResultScreen.js
 *
 * Shown when the QR code doesn't contain a URL.
 * Displays the raw scanned text AND the location where it was scanned.
 *
 * Props
 *   value        — decoded QR string
 *   location     — { latitude, longitude, accuracy, address } | null
 *   onOpenAsLink — open the value as a URL in the browser
 *   onScanAgain  — go back to the plain scanner
 *   onBack       — go back to the HomeScreen
 */

import React, {useCallback} from 'react';
import {
  Platform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  ToastAndroid,
  TouchableOpacity,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';

const ResultScreen = ({value, location, onOpenAsLink, onScanAgain, onBack}) => {
  const copyToClipboard = useCallback(() => {
    Clipboard.setString(value);
    if (Platform.OS === 'android') {
      ToastAndroid.show('Copied to clipboard', ToastAndroid.SHORT);
    }
  }, [value]);

  const couldBeLink =
    /^https?:\/\//i.test((value || '').trim()) ||
    /^[\w-]+(\.[\w-]+)+/.test((value || '').trim());

  // Build a location summary string
  const locationSummary = location
    ? location.address
      ? location.address
      : `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`
    : null;

  const coordinatesLine =
    location
      ? `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}  (±${Math.round(location.accuracy)}m)`
      : null;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#121212" />

      <View style={styles.container}>
        <Text style={styles.icon}>✅</Text>
        <Text style={styles.title}>QR Code Scanned</Text>
        <Text style={styles.subtitle}>Here's what we found:</Text>

        {/* Scanned value */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Content</Text>
          <Text style={styles.cardValue} selectable>
            {value}
          </Text>
        </View>

        {/* Location card — shown when location was captured */}
        {locationSummary ? (
          <View style={[styles.card, styles.locationCard]}>
            <Text style={styles.cardLabel}>📍 Scanned at</Text>
            <Text style={styles.locationCity}>{locationSummary}</Text>
            {coordinatesLine ? (
              <Text style={styles.locationCoords}>{coordinatesLine}</Text>
            ) : null}
          </View>
        ) : (
          <View style={[styles.card, styles.locationCard]}>
            <Text style={styles.cardLabel}>📍 Location</Text>
            <Text style={styles.locationUnavailable}>Not available</Text>
          </View>
        )}

        {/* Copy */}
        <TouchableOpacity style={styles.copyBtn} onPress={copyToClipboard}>
          <Text style={styles.copyBtnText}>📋  Copy to Clipboard</Text>
        </TouchableOpacity>

        {/* Open as link */}
        {couldBeLink && (
          <TouchableOpacity style={styles.linkBtn} onPress={onOpenAsLink}>
            <Text style={styles.linkBtnText}>🌐  Open as Link</Text>
          </TouchableOpacity>
        )}

        {/* Scan again */}
        <TouchableOpacity style={styles.scanAgainBtn} onPress={onScanAgain}>
          <Text style={styles.scanAgainBtnText}>📷  Scan Another</Text>
        </TouchableOpacity>

        {/* Home */}
        {onBack && (
          <TouchableOpacity style={styles.homeBtn} onPress={onBack}>
            <Text style={styles.homeBtnText}>⌂  Go to Home</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: '#121212'},
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  icon: {fontSize: 56, marginBottom: 10},
  title: {fontSize: 24, fontWeight: '700', color: '#fff', marginBottom: 4},
  subtitle: {fontSize: 14, color: '#888', marginBottom: 16},

  card: {
    width: '100%',
    backgroundColor: '#1e1e2e',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  locationCard: {
    borderColor: 'rgba(0,200,83,0.25)',
  },
  cardLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#00C853',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  cardValue: {
    color: '#e0e0e0',
    fontSize: 15,
    lineHeight: 22,
  },
  locationCity: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  locationCoords: {
    color: '#888',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  locationUnavailable: {
    color: '#666',
    fontSize: 14,
    fontStyle: 'italic',
  },

  copyBtn: {
    backgroundColor: '#1e1e2e',
    borderWidth: 1,
    borderColor: '#00C853',
    paddingVertical: 13,
    paddingHorizontal: 32,
    borderRadius: 10,
    marginBottom: 10,
    width: '100%',
    alignItems: 'center',
  },
  copyBtnText: {color: '#00C853', fontSize: 15, fontWeight: '600'},

  linkBtn: {
    backgroundColor: '#00C853',
    paddingVertical: 13,
    paddingHorizontal: 32,
    borderRadius: 10,
    marginBottom: 10,
    width: '100%',
    alignItems: 'center',
  },
  linkBtnText: {color: '#fff', fontSize: 15, fontWeight: '600'},

  scanAgainBtn: {
    paddingVertical: 13,
    paddingHorizontal: 32,
    borderRadius: 10,
    width: '100%',
    alignItems: 'center',
  },
  scanAgainBtnText: {color: '#aaa', fontSize: 15, fontWeight: '500'},

  homeBtn: {
    paddingVertical: 10,
    paddingHorizontal: 32,
    width: '100%',
    alignItems: 'center',
  },
  homeBtnText: {color: '#555577', fontSize: 14},
});

export default ResultScreen;
